// Security helpers: rate limits, Content-Security-Policy, CORS, input clean-up. No extra packages.
const crypto = require('crypto');

// ---------- rate limits (in memory, per server process) ----------
// limiter({ windowMs, max }) -> hit(key) returns { ok, retryAfter } and counts one attempt for that key.
function limiter({ windowMs, max }) {
  const hits = new Map();   // key -> { n, reset }
  setInterval(() => { const now = Date.now(); for (const [k, v] of hits) if (v.reset <= now) hits.delete(k); }, 60000).unref();
  const get = (key) => {
    const now = Date.now();
    let h = hits.get(key);
    if (!h || h.reset <= now) { h = { n: 0, reset: now + windowMs }; hits.set(key, h); }
    return h;
  };
  return {
    hit(key) { const h = get(key); h.n += 1; return { ok: h.n <= max, retryAfter: Math.ceil((h.reset - Date.now()) / 1000) }; },
    peek(key) { const h = get(key); return { ok: h.n < max, retryAfter: Math.ceil((h.reset - Date.now()) / 1000) }; },
    clear(key) { hits.delete(key); },
  };
}
// Express middleware: max requests per window per client IP (and optional extra key).
function rateLimit({ windowMs, max, key = () => '', message = 'Too many requests. Please wait a few minutes and try again.' }) {
  const l = limiter({ windowMs, max });
  return (req, res, next) => {
    const r = l.hit(`${req.ip}|${key(req)}`);
    if (r.ok) return next();
    res.set('Retry-After', String(r.retryAfter)).status(429).json({ error: message });
  };
}
const tooMany = (res, retryAfter, message) => res.set('Retry-After', String(retryAfter)).status(429).json({ error: message });

// ---------- Content-Security-Policy ----------
// Pages may only run this site's own scripts (plus inline ones carrying this response's nonce), load fonts from
// Google Fonts, and talk to this site. Stops injected scripts from running or sending data elsewhere.
function csp(req, res, next) {
  const nonce = crypto.randomBytes(16).toString('base64');
  res.locals.nonce = nonce;
  res.set('Content-Security-Policy', [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}'`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self'",
    // on https, anything the page still asks for over http is fetched over https instead (never mixed content)
    ...(req.secure ? ['upgrade-insecure-requests'] : []),
  ].join('; '));
  next();
}

// ---------- CORS ----------
// The API answers other origins only for the Android app (Capacitor) and any extra origins in CORS_ORIGINS.
// Logins use a bearer token (not cookies), so this is defence in depth.
const APP_ORIGINS = ['capacitor://localhost', 'http://localhost', 'https://localhost'];
function cors(req, res, next) {
  const origin = req.get('Origin');
  const extra = String(process.env.CORS_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (origin && (APP_ORIGINS.includes(origin) || extra.includes(origin))) {
    res.set({ 'Access-Control-Allow-Origin': origin, Vary: 'Origin', 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Expose-Headers': 'X-Session-Token', 'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS' });
  }
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
}

// ---------- input clean-up ----------
// The resume photo must be a real base64 image data URL (no quotes or HTML), and not too large.
const PHOTO_RE = /^data:image\/(png|jpe?g|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
const PHOTO_MAX = 700 * 1024;   // characters of the data URL (~500 KB image)
function cleanResumeData(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return {};
  const d = { ...data };
  if (d.photo !== undefined && !(typeof d.photo === 'string' && d.photo.length <= PHOTO_MAX && PHOTO_RE.test(d.photo))) delete d.photo;
  return d;
}

const PASSWORD_MIN = 8;
const passwordProblem = (pw) => (String(pw || '').length < PASSWORD_MIN ? `Password must be at least ${PASSWORD_MIN} characters.` : null);

module.exports = { limiter, rateLimit, tooMany, csp, cors, cleanResumeData, PHOTO_RE, passwordProblem, PASSWORD_MIN };
