/**
 * server.js — Main HTTP server (zero external dependencies)
 *
 * Architecture overview:
 *   ┌──────────────┐     HTTP      ┌──────────────────────────┐
 *   │   Browser    │ ←──────────→  │  Node.js HTTP Server     │
 *   │  (Frontend)  │               │  • Static file serving   │
 *   └──────────────┘               │  • REST API /api/*       │
 *                                  │  • JWT authentication    │
 *                                  └──────────┬───────────────┘
 *                                             │ read/write
 *                                        ┌────▼────┐
 *                                        │  JSON   │
 *                                        │  Files  │
 *                                        └─────────┘
 *
 * To run:  node backend/server.js
 * To test: open http://localhost:3000 in your browser
 */

const http = require('http');
const fs   = require('fs');
const path = require('path');
const url  = require('url');

const db   = require('./database');
const auth = require('./auth');

const PORT        = process.env.PORT || 3000;
const FRONTEND_DIR = path.join(__dirname, '..', 'frontend');

// ─── MIME type map for static file serving ────────────────────────────────────
const MIME = {
  '.html': 'text/html',
  '.css':  'text/css',
  '.js':   'application/javascript',
  '.json': 'application/json',
  '.png':  'image/png',
  '.jpg':  'image/jpeg',
  '.svg':  'image/svg+xml',
  '.ico':  'image/x-icon',
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function json(res, statusCode, data) {
  res.writeHead(statusCode, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end',  () => {
      try { resolve(JSON.parse(body || '{}')); }
      catch { resolve({}); }
    });
    req.on('error', reject);
  });
}

function serveStatic(res, filePath) {
  const ext  = path.extname(filePath);
  const mime = MIME[ext] || 'text/plain';
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404); res.end('Not found');
    } else {
      res.writeHead(200, { 'Content-Type': mime });
      res.end(data);
    }
  });
}

// ─── Router ───────────────────────────────────────────────────────────────────
// Maps { METHOD, pathPattern } → handler(req, res, params)
// pathPattern can use :id style segments.

function matchRoute(routes, method, pathname) {
  for (const route of routes) {
    if (route.method !== method) continue;
    const routeParts = route.path.split('/');
    const reqParts   = pathname.split('/');
    if (routeParts.length !== reqParts.length) continue;
    const params = {};
    let ok = true;
    for (let i = 0; i < routeParts.length; i++) {
      if (routeParts[i].startsWith(':')) {
        params[routeParts[i].slice(1)] = reqParts[i];
      } else if (routeParts[i] !== reqParts[i]) {
        ok = false; break;
      }
    }
    if (ok) return { handler: route.handler, params };
  }
  return null;
}

// ─── API Route Handlers ───────────────────────────────────────────────────────

/** POST /api/auth/register */
async function register(req, res) {
  const body = await readBody(req);
  const { name, email, password, age, gender, interestedIn, bio, interests, photoUrl } = body;

  if (!name || !email || !password || !age || !gender || !interestedIn) {
    return json(res, 400, { error: 'name, email, password, age, gender, interestedIn are required' });
  }
  if (db.findUserByEmail(email)) {
    return json(res, 409, { error: 'Email already registered' });
  }

  const user = db.createUser({
    name, email,
    passwordHash: auth.hashPassword(password),
    age: Number(age),
    gender, interestedIn,
    bio, interests, photoUrl,
  });

  const token = auth.signToken({ userId: user.id });
  json(res, 201, { token, user: db.safeProfile(user) });
}

/** POST /api/auth/login */
async function login(req, res) {
  const { email, password } = await readBody(req);
  if (!email || !password) return json(res, 400, { error: 'email and password required' });

  const user = db.findUserByEmail(email);
  if (!user || !auth.verifyPassword(password, user.passwordHash)) {
    return json(res, 401, { error: 'Invalid email or password' });
  }

  const token = auth.signToken({ userId: user.id });
  json(res, 200, { token, user: db.safeProfile(user) });
}

/** GET /api/profile/me */
function getMe(req, res) {
  if (!auth.requireAuth(req, res)) return;
  const user = db.findUserById(req.user.userId);
  if (!user) return json(res, 404, { error: 'User not found' });
  json(res, 200, db.safeProfile(user));
}

/** PUT /api/profile/me */
async function updateMe(req, res) {
  if (!auth.requireAuth(req, res)) return;
  const body = await readBody(req);
  const updated = db.updateUser(req.user.userId, body);
  if (!updated) return json(res, 404, { error: 'User not found' });
  json(res, 200, db.safeProfile(updated));
}

/** GET /api/profiles — discover profiles to swipe */
function getProfiles(req, res) {
  if (!auth.requireAuth(req, res)) return;
  const me = db.findUserById(req.user.userId);
  if (!me) return json(res, 404, { error: 'User not found' });
  json(res, 200, db.getDiscoverProfiles(me));
}

/** POST /api/swipe */
async function swipe(req, res) {
  if (!auth.requireAuth(req, res)) return;
  const { swipedId, direction } = await readBody(req);

  if (!swipedId || !['like', 'pass'].includes(direction)) {
    return json(res, 400, { error: 'swipedId and direction (like|pass) required' });
  }
  if (db.hasAlreadySwiped(req.user.userId, swipedId)) {
    return json(res, 409, { error: 'Already swiped this profile' });
  }

  const match = db.createSwipe(req.user.userId, swipedId, direction);
  json(res, 200, { match: match || null }); // match is non-null when mutual like
}

/** GET /api/matches */
function getMatches(req, res) {
  if (!auth.requireAuth(req, res)) return;
  const matches = db.getMatchesForUser(req.user.userId).map(m => {
    const otherId = m.user1Id === req.user.userId ? m.user2Id : m.user1Id;
    const other   = db.findUserById(otherId);
    return { ...m, otherUser: other ? db.safeProfile(other) : null };
  });
  json(res, 200, matches);
}

/** GET /api/messages/:matchId */
function getMessages(req, res, params) {
  if (!auth.requireAuth(req, res)) return;
  const match = db.findMatch(params.matchId);
  if (!match) return json(res, 404, { error: 'Match not found' });
  if (match.user1Id !== req.user.userId && match.user2Id !== req.user.userId) {
    return json(res, 403, { error: 'Forbidden' });
  }
  json(res, 200, db.getMessages(params.matchId));
}

/** POST /api/messages/:matchId */
async function sendMessage(req, res, params) {
  if (!auth.requireAuth(req, res)) return;
  const match = db.findMatch(params.matchId);
  if (!match) return json(res, 404, { error: 'Match not found' });
  if (match.user1Id !== req.user.userId && match.user2Id !== req.user.userId) {
    return json(res, 403, { error: 'Forbidden' });
  }
  const { content } = await readBody(req);
  if (!content || !content.trim()) return json(res, 400, { error: 'Message content required' });
  const msg = db.createMessage(params.matchId, req.user.userId, content.trim());
  json(res, 201, msg);
}

/** GET /api/users/:id — public profile of any user */
function getUserById(req, res, params) {
  if (!auth.requireAuth(req, res)) return;
  const user = db.findUserById(params.id);
  if (!user) return json(res, 404, { error: 'User not found' });
  json(res, 200, db.safeProfile(user));
}

// ─── Route table ─────────────────────────────────────────────────────────────

const routes = [
  { method: 'POST', path: '/api/auth/register',          handler: register       },
  { method: 'POST', path: '/api/auth/login',             handler: login          },
  { method: 'GET',  path: '/api/profile/me',             handler: getMe          },
  { method: 'PUT',  path: '/api/profile/me',             handler: updateMe       },
  { method: 'GET',  path: '/api/profiles',               handler: getProfiles    },
  { method: 'POST', path: '/api/swipe',                  handler: swipe          },
  { method: 'GET',  path: '/api/matches',                handler: getMatches     },
  { method: 'GET',  path: '/api/messages/:matchId',      handler: getMessages    },
  { method: 'POST', path: '/api/messages/:matchId',      handler: sendMessage    },
  { method: 'GET',  path: '/api/users/:id',              handler: getUserById    },
];

// ─── Frontend page routes (serve HTML files) ──────────────────────────────────

const PAGE_ROUTES = {
  '/':          'index.html',
  '/register':  'register.html',
  '/dashboard': 'dashboard.html',
  '/matches':   'matches.html',
  '/chat':      'chat.html',
  '/profile':   'profile.html',
};

// ─── HTTP Server ──────────────────────────────────────────────────────────────

const server = http.createServer((req, res) => {
  const parsed   = url.parse(req.url, true);
  const pathname = parsed.pathname;

  // CORS preflight
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin':  '*',
      'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type,Authorization',
    });
    return res.end();
  }

  // Apply auth middleware (sets req.user if token is valid)
  auth.authenticate(req, res, () => {});

  // ── API routes ──────────────────────────────────────────────────────────────
  if (pathname.startsWith('/api/')) {
    const match = matchRoute(routes, req.method, pathname);
    if (match) {
      match.handler(req, res, match.params);
    } else {
      json(res, 404, { error: `No route: ${req.method} ${pathname}` });
    }
    return;
  }

  // ── Frontend page routes ────────────────────────────────────────────────────
  if (PAGE_ROUTES[pathname]) {
    return serveStatic(res, path.join(FRONTEND_DIR, PAGE_ROUTES[pathname]));
  }

  // ── Static assets (CSS, JS, images) ────────────────────────────────────────
  const assetPath = path.join(FRONTEND_DIR, pathname);
  if (fs.existsSync(assetPath) && fs.statSync(assetPath).isFile()) {
    return serveStatic(res, assetPath);
  }

  res.writeHead(404); res.end('Not found');
});

server.listen(PORT, () => {
  console.log(`\n  Dating App running at http://localhost:${PORT}\n`);
  console.log('  Pages:');
  console.log(`    Login      →  http://localhost:${PORT}/`);
  console.log(`    Register   →  http://localhost:${PORT}/register`);
  console.log(`    Dashboard  →  http://localhost:${PORT}/dashboard`);
  console.log(`    Matches    →  http://localhost:${PORT}/matches`);
  console.log(`    Chat       →  http://localhost:${PORT}/chat`);
  console.log(`    Profile    →  http://localhost:${PORT}/profile\n`);
});
