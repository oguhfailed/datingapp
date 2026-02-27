/**
 * database.js — JSON file-based data store
 *
 * Why JSON files? No install needed. In production you'd use PostgreSQL, MySQL,
 * or MongoDB. The same CRUD logic applies, just swap readDB/writeDB for SQL queries.
 *
 * Collections (files in /data/):
 *   users.json    – accounts + profiles
 *   swipes.json   – like / pass actions
 *   matches.json  – confirmed mutual likes
 *   messages.json – chat messages per match
 */

const fs   = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = path.join(__dirname, '..', 'data');

// Ensure the data directory exists on first run
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

function dbPath(name) {
  return path.join(DATA_DIR, `${name}.json`);
}

function readDB(name) {
  const file = dbPath(name);
  if (!fs.existsSync(file)) return [];
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return [];
  }
}

function writeDB(name, data) {
  fs.writeFileSync(dbPath(name), JSON.stringify(data, null, 2));
}

function generateId() {
  return crypto.randomBytes(12).toString('hex');
}

// ─── Users ───────────────────────────────────────────────────────────────────

function getUsers()           { return readDB('users'); }
function findUserById(id)     { return readDB('users').find(u => u.id === id) || null; }
function findUserByEmail(e)   { return readDB('users').find(u => u.email === e) || null; }

function createUser({ name, email, passwordHash, age, gender, interestedIn, bio, interests, photoUrl }) {
  const users = readDB('users');
  const user = {
    id: generateId(),
    name,
    email,
    passwordHash,
    age,
    gender,
    interestedIn,
    bio: bio || '',
    interests: interests || [],
    photoUrl: photoUrl || '',
    createdAt: new Date().toISOString(),
  };
  users.push(user);
  writeDB('users', users);
  return user;
}

function updateUser(id, fields) {
  const users = readDB('users');
  const idx = users.findIndex(u => u.id === id);
  if (idx === -1) return null;
  // Whitelist updatable fields
  const allowed = ['name', 'age', 'bio', 'interests', 'photoUrl', 'gender', 'interestedIn'];
  allowed.forEach(k => { if (fields[k] !== undefined) users[idx][k] = fields[k]; });
  writeDB('users', users);
  return users[idx];
}

// ─── Swipes ──────────────────────────────────────────────────────────────────

function createSwipe(swiperId, swipedId, direction) {
  const swipes = readDB('swipes');
  const swipe = { id: generateId(), swiperId, swipedId, direction, createdAt: new Date().toISOString() };
  swipes.push(swipe);
  writeDB('swipes', swipes);

  // If direction is 'like', check for a mutual like → create a match
  if (direction === 'like') {
    const mutual = swipes.find(s => s.swiperId === swipedId && s.swipedId === swiperId && s.direction === 'like');
    if (mutual) return createMatch(swiperId, swipedId);
  }
  return null; // no match yet
}

function hasAlreadySwiped(swiperId, swipedId) {
  return readDB('swipes').some(s => s.swiperId === swiperId && s.swipedId === swipedId);
}

// ─── Matches ─────────────────────────────────────────────────────────────────

function createMatch(user1Id, user2Id) {
  const matches = readDB('matches');
  // Avoid duplicate matches
  const exists = matches.find(
    m => (m.user1Id === user1Id && m.user2Id === user2Id) ||
         (m.user1Id === user2Id && m.user2Id === user1Id)
  );
  if (exists) return exists;
  const match = { id: generateId(), user1Id, user2Id, createdAt: new Date().toISOString() };
  matches.push(match);
  writeDB('matches', matches);
  return match;
}

function getMatchesForUser(userId) {
  return readDB('matches').filter(m => m.user1Id === userId || m.user2Id === userId);
}

function findMatch(matchId) {
  return readDB('matches').find(m => m.id === matchId) || null;
}

// ─── Messages ────────────────────────────────────────────────────────────────

function getMessages(matchId) {
  return readDB('messages').filter(m => m.matchId === matchId);
}

function createMessage(matchId, senderId, content) {
  const messages = readDB('messages');
  const msg = { id: generateId(), matchId, senderId, content, createdAt: new Date().toISOString() };
  messages.push(msg);
  writeDB('messages', messages);
  return msg;
}

// ─── Profile discovery ───────────────────────────────────────────────────────

/**
 * Returns users the current user has NOT yet swiped,
 * filtered by gender preference (basic matching logic).
 */
function getDiscoverProfiles(currentUser) {
  const swipes = readDB('swipes');
  const swipedIds = new Set(swipes.filter(s => s.swiperId === currentUser.id).map(s => s.swipedId));

  return readDB('users').filter(u => {
    if (u.id === currentUser.id) return false;         // skip self
    if (swipedIds.has(u.id)) return false;             // already swiped
    // Simple preference filter: show users of the gender I'm interested in
    if (currentUser.interestedIn !== 'both' && u.gender !== currentUser.interestedIn) return false;
    return true;
  }).map(safeProfile);
}

/** Strip password hash before sending to client */
function safeProfile(u) {
  const { passwordHash, ...safe } = u;
  return safe;
}

module.exports = {
  generateId,
  getUsers, findUserById, findUserByEmail, createUser, updateUser,
  createSwipe, hasAlreadySwiped,
  getMatchesForUser, findMatch,
  getMessages, createMessage,
  getDiscoverProfiles, safeProfile,
};
