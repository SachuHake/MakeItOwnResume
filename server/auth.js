// Password hashing (scrypt) and signed session tokens (HMAC), using only node:crypto.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt, hash] = String(stored).split(':');
  if (!salt || !hash) return false;
  const test = crypto.scryptSync(password, salt, 64);
  const ref = Buffer.from(hash, 'hex');
  return ref.length === test.length && crypto.timingSafeEqual(ref, test);
}

// Token secret: env, else a random one persisted in data/ so sessions survive restarts.
function loadSecret() {
  if (process.env.TOKEN_SECRET) return process.env.TOKEN_SECRET;
  const dir = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, '.token_secret');
  if (!fs.existsSync(file)) fs.writeFileSync(file, crypto.randomBytes(32).toString('hex'), { mode: 0o600 });
  return fs.readFileSync(file, 'utf8').trim();
}
let SECRET = loadSecret();
// index.js replaces the key with one kept in the database (when TOKEN_SECRET is not set), so logins survive
// deploys and restarts on hosts whose disk is wiped (Render).
function useSecret(s) { if (s && !process.env.TOKEN_SECRET) SECRET = s; }
// By default a login never times out: the user stays logged in until they press Log out (or change their password).
// The token is renewed while they use the site (see auth() in index.js), so it lasts LOGIN_DAYS (365) after the last visit.
// SESSION_MINUTES > 0 brings back an automatic logout after that many minutes without activity.
const SESSION_MINUTES = Math.max(0, Number(process.env.SESSION_MINUTES ?? 0) || 0);
// With an idle logout, GRACE keeps the token valid a little longer than the page's timer, so a click after a pause
// never meets an expired token while the page still shows the user as logged in.
const GRACE_MS = 2 * 60 * 1000;
const LOGIN_DAYS = 365;
const TTL_MS = SESSION_MINUTES ? SESSION_MINUTES * 60 * 1000 + GRACE_MS : LOGIN_DAYS * 24 * 3600 * 1000;

function b64url(buf) { return Buffer.from(buf).toString('base64url'); }

function signToken(user) {
  // iat (issued at) lets the server refuse tokens made before the user's last password change.
  const now = Date.now();
  const payload = b64url(JSON.stringify({ uid: user.id, role: user.role, iat: now, exp: now + TTL_MS }));
  const sig = crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function readToken(token) {
  if (!token || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
    return data.exp > Date.now() ? data : null;
  } catch { return null; }
}

module.exports = { hashPassword, verifyPassword, signToken, readToken, SESSION_MINUTES, useSecret };
