/**
 * auth.js — Password hashing and JWT (JSON Web Tokens)
 *
 * Why these choices?
 *   • SHA-256 + random salt:  "salting" means two users with the same password
 *     get different hashes, thwarting rainbow-table attacks.
 *   • HMAC-SHA256 JWT: standard stateless auth token. The server signs a payload
 *     with a secret; any tampering breaks the signature.
 *
 * In production use: bcrypt (much slower → brute-force resistant) and a library
 * like jsonwebtoken for full JWT spec compliance.
 */

const crypto = require('crypto');

const JWT_SECRET = process.env.JWT_SECRET || 'super-secret-key-change-in-production';
const JWT_EXPIRY_SECONDS = 7 * 24 * 60 * 60; // 7 days

// ─── Password helpers ─────────────────────────────────────────────────────────

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.createHmac('sha256', salt).update(password).digest('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt, expected] = stored.split(':');
  const actual = crypto.createHmac('sha256', salt).update(password).digest('hex');
  // Constant-time comparison prevents timing attacks
  return crypto.timingSafeEqual(Buffer.from(actual, 'hex'), Buffer.from(expected, 'hex'));
}

// ─── JWT helpers ──────────────────────────────────────────────────────────────

function base64url(str) {
  return Buffer.from(str).toString('base64url');
}

function signToken(payload) {
  const header  = base64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body    = base64url(JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + JWT_EXPIRY_SECONDS }));
  const sig     = crypto.createHmac('sha256', JWT_SECRET).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${sig}`;
}

function verifyToken(token) {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const expectedSig = crypto.createHmac('sha256', JWT_SECRET).update(`${parts[0]}.${parts[1]}`).digest('base64url');
  if (expectedSig !== parts[2]) return null;
  const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString());
  if (payload.exp < Math.floor(Date.now() / 1000)) return null; // expired
  return payload;
}

// ─── Express middleware ───────────────────────────────────────────────────────

/**
 * Attach req.user if a valid Bearer token is in the Authorization header.
 * Routes that require login call requireAuth after this.
 */
function authenticate(req, res, next) {
  const authHeader = req.headers['authorization'] || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  req.user = verifyToken(token);
  next();
}

function requireAuth(req, res) {
  if (!req.user) {
    res.writeHead(401, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Unauthorized – please log in' }));
    return false;
  }
  return true;
}

module.exports = { hashPassword, verifyPassword, signToken, verifyToken, authenticate, requireAuth };
