// OWNOVA - API + website server.
const path = require('path');
const express = require('express');
const { db } = require('./db');
const crypto = require('crypto');
const { hashPassword, verifyPassword, signToken, readToken, SESSION_MINUTES, useSecret } = require('./auth');
const { sendMail, resetEmail, signupEmail, codeEmail, template: mailTemplate, TEMPLATE_DEFAULTS, useTemplates, verifyMail, useSettings: useMailSettings, mailStatus, mailConfigured } = require('./mailer');
const { resumePdf, textPdf, certificatePdf, templates } = require('./pdf');
const upi = require('./upigateway');
const pages = require('./pages');
const sec = require('./security');
const career = require('./career');   // career tools, credits and membership

const PORT = Number(process.env.PORT || 4000);
// Prices, pass length, UPIGateway key and business details: set by the super admin in Admin > Settings (stored in the settings table).
// The .env values are only the starting defaults.
const SETTING_DEFAULTS = {
  price_single: String(process.env.PRICE_SINGLE || 50),          // lowest template level (Simple)
  price_step: String(process.env.PRICE_STEP || 0),               // added for each template level above the lowest
  price_pass: String(process.env.PRICE_PASS || 199),
  pass_days: String(process.env.PASS_DAYS || 15),
  pass_daily_limit: String(process.env.PASS_DAILY_LIMIT ?? 2),     // downloads per day on the pass (0 = no limit)
  // UPIGateway API key (portal.ekqr.in > API / Developer section)
  upigateway_key: process.env.UPIGATEWAY_KEY || '',
  // Business details shown on the Contact / Terms / Privacy pages (Google needs these to be real)
  biz_name: process.env.BUSINESS_NAME || 'OWNOVA',
  support_email: process.env.SUPPORT_EMAIL || '',
  support_phone: process.env.SUPPORT_PHONE || '',
  biz_address: process.env.BUSINESS_ADDRESS || '',
  // Website ON / OFF switch (super admin, Admin > Settings). OFF: only admins can log in and use the site.
  // Which plans are on sale (super admin, Admin > Settings). A plan that is OFF cannot be bought; passes already running stay valid.
  plan_single_on: '1',
  plan_pass_on: '1',
  site_open: '1',
  closed_message: '',
  // In-house UPI (server/houseupi.js): ON / OFF, UPI ID and payee name (super admin, Admin > Settings). .env gives the starting values.
  house_upi_on: process.env.HOUSE_UPI === '1' && (process.env.HOUSE_UPI_VPA || '').trim() ? '1' : '0',
  house_upi_vpa: (process.env.HOUSE_UPI_VPA || '').trim(),
  house_upi_name: (process.env.HOUSE_UPI_NAME || '').trim() || 'OWNOVA',
};
const CLOSED_DEFAULT = 'The website is closed right now. Please come back later.';
// Login signing key: kept in the database (unless TOKEN_SECRET is set), so a deploy or restart does not log everyone out.
if (!process.env.TOKEN_SECRET) {
  let row = db.prepare("SELECT value FROM settings WHERE key = 'token_secret'").get();
  if (!row) {
    db.prepare("INSERT INTO settings (key, value) VALUES ('token_secret', ?) ON CONFLICT(key) DO NOTHING").run(crypto.randomBytes(32).toString('hex'));
    row = db.prepare("SELECT value FROM settings WHERE key = 'token_secret'").get();
  }
  useSecret(row && row.value);
}
// ---------- template price levels ----------
// Level 0 (Simple) costs the lowest price; each level up adds price_step. Levels come from public/templates.js.
function priceTiers(base, step) {
  const T = templates(), names = Object.fromEntries(T.CATEGORIES);
  return T.PRICE_LEVELS.map((cat, i) => ({ cat, label: names[cat] || cat, price: base + i * step }));
}
function tplLevel(id) {
  const T = templates(), t = T.TEMPLATES.find((x) => x.id === id);
  return Math.max(0, t ? T.PRICE_LEVELS.indexOf(t.cat) : 0);
}
const levelPrice = (lvl, st) => st.priceSingle + lvl * st.priceStep;
function settings() {
  const out = { ...SETTING_DEFAULTS };
  for (const r of db.prepare('SELECT key, value FROM settings').all()) if (r.key in out) out[r.key] = r.value;
  const priceSingle = +out.price_single, priceStep = +out.price_step;
  return { priceSingle, priceStep, priceTiers: priceTiers(priceSingle, priceStep), pricePass: +out.price_pass, passDays: +out.pass_days, passDailyLimit: +out.pass_daily_limit,
    bizName: out.biz_name, supportEmail: out.support_email, supportPhone: out.support_phone, bizAddress: out.biz_address,
    singleOn: out.plan_single_on !== '0', passOn: out.plan_pass_on !== '0',
    siteOpen: out.site_open !== '0', closedMessage: out.closed_message };
}
// The UPIGateway API key, or null when payments are not set up. Mock mode works without a key.
function upiKey() {
  const row = db.prepare("SELECT value FROM settings WHERE key = 'upigateway_key'").get();
  const key = row ? row.value : SETTING_DEFAULTS.upigateway_key;
  return key || (upi.MOCK ? 'mock-key' : null);
}
// In-house UPI settings. Kept out of settings(), which goes to every visitor: the UPI ID is never sent to customers.
function houseCfg() {
  const v = (k) => { const r = db.prepare('SELECT value FROM settings WHERE key = ?').get(k); return r ? r.value : SETTING_DEFAULTS[k]; };
  return { on: v('house_upi_on') === '1', vpa: v('house_upi_vpa'), payee: v('house_upi_name') };
}
// The public address of the site (for payment return links, canonical URLs and the sitemap).
const siteUrl = (req) => (process.env.SITE_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
const PLAN_IDS = ['single', 'pass15', ...career.PLAN_IDS];     // + credits, pro_month, pro_year
// The amount to pay now. Per-resume plan: the price of the resume's template level, or only the difference when
// a paid (not yet downloaded) resume was switched to a higher-level template.
const planAmount = (plan, st = settings(), r = null, user = null) => (plan === 'single' ? (r ? resumeDue(r, user, st).due : st.priceSingle) : plan === 'pass15' ? st.pricePass : career.planPrice(plan));
const RESET_MINUTES = 15;
// Sign-up email verification: the code is valid this long; a new code can be asked for after RESEND_SECONDS.
const SIGNUP_CODE_MINUTES = Math.max(1, Number(process.env.SIGNUP_CODE_MINUTES) || 10);
const RESEND_SECONDS = 60;
// What a plan is called on payment pages and in emails.
const planLabel = (plan, st = settings()) => (plan === 'single' ? 'One resume' : plan === 'pass15' ? `${st.passDays}-day download pass` : career.planLabel(plan));

const app = express();
// Behind a hosting proxy (Render, Railway, Nginx...) the client IP and https come from X-Forwarded-* headers. Only trust
// them from proxies on the same machine or private network (TRUST_PROXY in .env overrides), so nobody can fake an IP
// to get around the rate limits.
app.set('trust proxy', process.env.TRUST_PROXY || 'loopback, linklocal, uniquelocal');
app.disable('x-powered-by');

// Security headers expected of a public site (and checked by Google / payment gateways).
app.use((req, res, next) => {
  if (process.env.FORCE_HTTPS === '1' && !req.secure && req.method === 'GET' && !req.path.startsWith('/api/')) {
    return res.redirect(301, 'https://' + req.get('host') + req.originalUrl);
  }
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-Frame-Options': 'SAMEORIGIN',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(self)',
  });
  if (req.secure) res.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  next();
});
// Content-Security-Policy on every response: only this site's scripts run (see server/security.js).
app.use(sec.csp);

// Mock UPIGateway (UPIGATEWAY_MOCK=1 in .env): fake API and payment page for testing.
if (upi.MOCK) app.use('/mock-upigateway', require('./upigateway-mock')());

// UPIGateway webhook (form-encoded or JSON, not signed). Nothing in it is trusted: it only tells us which order
// to check, and the order is marked paid only if UPIGateway's status API says so.
app.post('/api/upigateway/webhook', express.urlencoded({ extended: false, limit: '64kb' }), express.json({ limit: '64kb' }), async (req, res) => {
  const code = String(req.body?.client_txn_id || '').toUpperCase();
  const order = code ? db.prepare('SELECT * FROM payment_orders WHERE code = ?').get(code) : null;
  if (order && !order.paid_at && order.upi_txn_date) {
    lastUpiCheck.delete(order.code);
    try { await syncUpi(order); } catch (e) { console.error('[upigateway] webhook:', e.message); return res.status(500).json({ error: 'retry' }); }
  }
  res.json({ ok: true });
});

app.use(express.json({ limit: '1mb' }));

// The API answers other websites only for the Android app (Capacitor WebView) and CORS_ORIGINS (see server/security.js).
app.use('/api', sec.cors);

// Sessions end when the password changes: tokens made before then stop working.
if (!db.prepare('PRAGMA table_info(users)').all().some((c) => c.name === 'pw_changed_at')) db.exec('ALTER TABLE users ADD COLUMN pw_changed_at INTEGER');
// last_active_at: when the user last used the site (logged in, or used it while logged in). Kept to the hour.
if (!db.prepare('PRAGMA table_info(users)').all().some((c) => c.name === 'last_active_at')) db.exec('ALTER TABLE users ADD COLUMN last_active_at TEXT');
const touchActive = (user) => {
  const hourAgo = db.prepare("SELECT datetime('now', '-1 hour') AS t").get().t;
  if (!user.last_active_at || user.last_active_at < hourAgo) db.prepare("UPDATE users SET last_active_at = datetime('now') WHERE id = ?").run(user.id);
};
// Normal users who have not used the site for INACTIVE_DAYS (30) are deleted, with their resumes and payment records.
// Never deleted: admins and super admins, anyone with a running pass, anyone with a payment waiting for an admin.
const INACTIVE_DAYS = Math.max(0, Number(process.env.INACTIVE_DAYS ?? 30) || 0);     // 0 = never delete
function deleteInactiveUsers() {
  if (!INACTIVE_DAYS) return 0;
  const waiting = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'house_upi_orders'").get()
    ? `AND NOT EXISTS (SELECT 1 FROM payment_orders o JOIN house_upi_orders h ON h.code = o.code
         WHERE o.user_id = users.id AND o.paid_at IS NULL AND h.claimed_at IS NOT NULL AND h.rejected_at IS NULL)` : '';
  const gone = db.prepare(`DELETE FROM users WHERE role = 'user'
    AND COALESCE(last_active_at, created_at) < datetime('now', ?)
    AND (pass_until IS NULL OR pass_until < datetime('now'))
    AND (member_until IS NULL OR member_until < datetime('now')) ${waiting}`).run(`-${INACTIVE_DAYS} days`).changes;
  if (gone) console.log(`[cleanup] deleted ${gone} user(s) not active for ${INACTIVE_DAYS} days`);
  return gone;
}
function setPassword(userId, password) {
  db.prepare('UPDATE users SET password_hash = ?, pw_changed_at = ? WHERE id = ?').run(hashPassword(password), Date.now(), userId);
  return db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
}

// Rate limits (per client IP; login also per account).
const loginFails = sec.limiter({ windowMs: 15 * 60000, max: 8 });      // wrong passwords per account+IP
const loginIp = sec.limiter({ windowMs: 15 * 60000, max: 40 });        // login attempts per IP, any account
const limitRegister = sec.rateLimit({ windowMs: 60 * 60000, max: 10, message: 'Too many sign-ups from here. Please try again later.' });
const limitForgot = sec.rateLimit({ windowMs: 15 * 60000, max: 5, message: 'Too many reset requests. Please wait 15 minutes.' });
const limitReset = sec.rateLimit({ windowMs: 15 * 60000, max: 15, message: 'Too many attempts. Please wait 15 minutes.' });
const limitVerify = sec.rateLimit({ windowMs: 15 * 60000, max: 30, message: 'Too many attempts. Please wait 15 minutes.' });
const pdfHourly = sec.limiter({ windowMs: 60 * 60000, max: 30 });     // PDFs per user per hour
const pdfBusy = new Set();                                             // users with a PDF being made now
let pdfRunning = 0; const PDF_MAX_AT_ONCE = 3;

// ---------- helpers ----------
// Admins and super admins never expire: they always have full access, whatever pass date is stored.
// A membership (server/career.js) includes everything the pass gives, so a member counts as a pass holder.
const sqlNow = () => db.prepare("SELECT datetime('now') AS n").get().n;
const passActive = (u) => !!(u && (isAdminRole(u.role) || (u.pass_until && u.pass_until > sqlNow()) || career.memberActive(u)));
// The date downloads are covered until: the later of the pass and the membership.
const accessUntil = (u) => [u.pass_until, u.member_until].filter((t) => t && t > sqlNow()).sort().pop() || null;
const publicUser = (u) => u && ({ id: u.id, name: u.name, email: u.email, role: u.role, phone: u.phone || '', passUntil: passActive(u) ? (isAdminRole(u.role) ? '9999-12-31 00:00:00' : accessUntil(u)) : null, createdAt: u.created_at,
  member: career.memberActive(u), memberUntil: !isAdminRole(u.role) && career.memberActive(u) ? u.member_until : null, credits: career.memberActive(u) ? null : career.balance(u) });

function auth(req, res, next) {
  const token = (req.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const data = readToken(token);
  if (!data) return res.status(401).json({ error: 'Please log in again.' });
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(data.uid);
  if (!user) return res.status(401).json({ error: 'Account not found.' });
  if (user.pw_changed_at && !(data.iat >= user.pw_changed_at)) return res.status(401).json({ error: 'Your password was changed. Please log in again.' });
  if (closedFor(user)) return siteClosed(res);
  touchActive(user);
  // Sliding session: a token older than 30 seconds is renewed, so the login runs out only after
  // SESSION_MINUTES without any activity. The page stores the new token from this header.
  if (Date.now() - data.iat > 30 * 1000) res.set('X-Session-Token', signToken(user));
  req.user = user;
  next();
}
const isAdminRole = (role) => role === 'admin' || role === 'superadmin';
const MAX_RESUMES = Math.max(1, Number(process.env.MAX_RESUMES ?? 3) || 3);     // saved resumes per normal user
// Website switched OFF by the super admin: everyone except admins is kept out (503 with closed: true).
const closedFor = (user) => !settings().siteOpen && !(user && isAdminRole(user.role));
const siteClosed = (res) => res.status(503).json({ error: settings().closedMessage || CLOSED_DEFAULT, closed: true });
const adminOnly = (req, res, next) => (isAdminRole(req.user.role) ? next() : res.status(403).json({ error: 'Admin only.' }));
const superOnly = (req, res, next) => (req.user.role === 'superadmin' ? next() : res.status(403).json({ error: 'Only a super admin can do this.' }));
const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s || '');

// ---------- public config ----------
app.get('/api/config', (req, res) => {
  const { siteOpen, closedMessage, ...st } = settings();
  res.json({ appName: 'OWNOVA', ...st, career: career.publicCfg(), maxResumes: MAX_RESUMES, sessionMinutes: SESSION_MINUTES, ...(!siteOpen && { closed: true, closedMessage: closedMessage || CLOSED_DEFAULT }), upi: { enabled: house.cfg().on || !!upiKey(), ...(house.cfg().on && { house: true }), ...(upi.MOCK && { mock: true }) } });
});

// Unambiguous characters for codes people read out or type (no 0/O, 1/I/L).
const randCode = (n) => Array.from(crypto.randomBytes(n), (b) => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[b % 31]).join('');

// ---------- In-house UPI (HOUSE_UPI=1): QR to the owner's UPI ID, approved by an admin. See server/houseupi.js ----------
// When on, its POST /api/pay/upi is registered first and takes the place of the UPIGateway one below.
const house = require('./houseupi');
// A plan the super admin switched OFF in Settings cannot be bought.
const PLAN_OFF = 'This plan is not available right now. Please choose the other one.';
function planOnSale(plan) { const st = settings(); return plan === 'single' ? st.singleOn : plan === 'pass15' ? st.passOn : career.planOnSale(plan); }
// Premium templates (chosen in Control panel > Career tools) can only be downloaded by members, not bought one by one.
const PREMIUM_ONLY = 'This is a premium template. Become a member to download it, or switch to another template.';
const premiumLocked = (r, user) => career.isPremium(r.template) && !career.memberActive(user);
house.configure(houseCfg);
house.mount(app, { db, auth, adminOnly, settings, siteUrl, planAmount, tplLevel, PLAN_IDS, resumeAccess, randCode, confirmOrder, planOnSale, PLAN_OFF, premiumLocked, PREMIUM_ONLY, planLabel });
career.mount(app, { auth, adminOnly, superOnly, templates, resumePdfText: textPdf });
require('./learn').mount(app, { auth, certificatePdf, siteUrl });   // Education: English and certification courses

// ---------- UPIGateway ----------
// Creates an order on UPIGateway and returns its payment page (QR code on a computer, UPI app buttons on a phone).
// The website opens it in a new tab; the Android app opens it in the phone's browser. The pay page polls the status.
app.post('/api/pay/upi', auth, async (req, res) => {
  const key = upiKey();
  if (!key) return res.status(400).json({ error: 'Online payment is not set up yet. Please try again later.' });
  const plan = PLAN_IDS.includes(req.body.plan) ? req.body.plan : null;
  if (!plan) return res.status(400).json({ error: 'Choose a plan.' });
  if (!planOnSale(plan)) return res.status(400).json({ error: PLAN_OFF });
  const mobile = String(req.body.mobile || '').replace(/\D/g, '').replace(/^(?:91|0)(?=\d{10}$)/, '');
  if (!/^[6-9]\d{9}$/.test(mobile)) return res.status(400).json({ error: 'Enter your 10-digit mobile number.' });
  const st = settings();
  let resumeId = null, title = '', r = null, tplLvl = null;
  if (plan === 'single') {
    r = db.prepare('SELECT * FROM resumes WHERE id = ? AND user_id = ?').get(req.body.resumeId, req.user.id);
    if (!r) return res.status(400).json({ error: 'Resume not found.' });
    if (resumeAccess(r, req.user).paidVersion) return res.status(400).json({ error: 'This resume is already unlocked.' });
    if (premiumLocked(r, req.user)) return res.status(400).json({ error: PREMIUM_ONLY });
    resumeId = r.id; title = r.title; tplLvl = tplLevel(r.template);
  }
  db.prepare('UPDATE users SET phone = ? WHERE id = ?').run(mobile, req.user.id);
  const amountRupees = planAmount(plan, st, r, req.user);
  let code;
  do { code = 'MIOR-' + randCode(6); } while (db.prepare('SELECT 1 FROM payment_orders WHERE code = ?').get(code));
  const info = plan === 'single' ? `Resume download: ${title}`.slice(0, 80) : planLabel(plan, st);
  // UPIGateway wants a name of 3-95 characters.
  let name = req.user.name.replace(/[^\p{L}\p{N} .'-]/gu, '').trim().slice(0, 95);
  if (name.length < 3) name = 'Customer';
  const date = upi.txnDate();
  try {
    const o = await upi.createOrder(key, {
      code, amountRupees, info, name, email: req.user.email, mobile, udf1: plan,
      redirectUrl: `${siteUrl(req)}/pay/done`,
    });
    if (!o.payment_url) throw new Error('No payment_url in the UPIGateway reply');
    db.prepare(`INSERT INTO payment_orders (code, user_id, plan, resume_id, amount_paise, expires_at, upi_order_id, upi_payment_url, upi_txn_date, tpl_level)
      VALUES (?, ?, ?, ?, ?, datetime('now', '+60 minutes'), ?, ?, ?, ?)`).run(code, req.user.id, plan, resumeId, amountRupees * 100, String(o.order_id || ''), o.payment_url, date, tplLvl);
    res.json({ code, amount: String(amountRupees), paymentUrl: o.payment_url });
  } catch (e) {
    console.error('[upigateway] create:', e.message);
    res.status(502).json({ error: e.badKey ? 'The UPI payment key is wrong. Ask the admin to check it in Settings.' : 'Could not start the UPI payment. Please try again.' });
  }
});

// Ask UPIGateway whether an open order has been paid (used by the status poll, the webhook and the return page).
const lastUpiCheck = new Map();
async function syncUpi(order) {
  const key = upiKey();
  if (!key || order.paid_at || !order.upi_txn_date) return;
  const now = Date.now();
  if (now - (lastUpiCheck.get(order.code) || 0) < 4000) return;
  lastUpiCheck.set(order.code, now);
  let d;
  try { d = await upi.checkOrder(key, order.code, order.upi_txn_date); }
  catch (e) { if (/not found/i.test(e.message)) return; throw e; }       // not created on their side yet / unknown
  if (d.status !== 'success') return;
  // The exact amount must have been paid, for this order.
  if (String(d.client_txn_id || '').toUpperCase() !== order.code || Math.round(Number(d.amount) * 100) !== order.amount_paise) {
    console.error(`[upigateway] ${order.code}: paid amount ${d.amount} does not match ₹${order.amount_paise / 100}; not unlocked.`);
    return;
  }
  // Use the bank UTR when there is one; if that UTR is already on another payment, use the order code.
  let ref = String(d.upi_txn_id || '').trim() || order.code;
  if (ref !== order.code && db.prepare('SELECT 1 FROM payments WHERE utr = ? AND order_code IS NOT ?').get(ref, order.code)) ref = order.code;
  confirmOrder(order, ref, `Paid by UPI via UPIGateway${d.customer_vpa ? ` from ${String(d.customer_vpa).slice(0, 60)}` : ''}`);
}

// The customer's browser comes back here after paying on UPIGateway's page (client_txn_id is added by UPIGateway).
app.get('/pay/done', async (req, res) => {
  const code = String(req.query.client_txn_id || '').toUpperCase();
  let order = code ? db.prepare('SELECT * FROM payment_orders WHERE code = ?').get(code) : null;
  if (order && !order.paid_at) {
    lastUpiCheck.delete(order.code);
    try { await syncUpi(order); } catch (e) { console.error('[upigateway] return:', e.message); }
    order = db.prepare('SELECT * FROM payment_orders WHERE code = ?').get(code);
  }
  res.set('X-Robots-Tag', 'noindex').send(pages.payDone(settings(), !!(order && order.paid_at), order && order.code, order && order.resume_id));
});

// ---------- auth ----------
// Sign-up, step 1: check the details and email a 6-digit code. No account exists until the code is entered (step 2),
// so a sign-up with someone else's or a made-up email never becomes an account. Logging in later needs no code.
async function sendSignupCode(email, name, passwordHash) {
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  db.prepare("INSERT INTO signup_codes (email, name, password_hash, code_hash, attempts, expires_at, sent_at) VALUES (?, ?, ?, ?, 0, datetime('now', '+' || ? || ' minutes'), datetime('now')) "
    + 'ON CONFLICT(email) DO UPDATE SET name = excluded.name, password_hash = excluded.password_hash, code_hash = excluded.code_hash, attempts = 0, expires_at = excluded.expires_at, sent_at = excluded.sent_at')
    .run(email, name, passwordHash, hashPassword(code), SIGNUP_CODE_MINUTES);
  try { await sendMail({ to: email, ...signupEmail({ name, code, minutes: SIGNUP_CODE_MINUTES }) }); }
  catch (e) { db.prepare('DELETE FROM signup_codes WHERE email = ?').run(email); throw e; }
}
// Seconds until a new code may be sent to this email (0 = now).
function resendWait(email) {
  const r = db.prepare("SELECT CAST(strftime('%s', sent_at) AS INTEGER) + ? - CAST(strftime('%s', 'now') AS INTEGER) AS wait FROM signup_codes WHERE email = ?").get(RESEND_SECONDS, email);
  return r ? Math.max(0, Number(r.wait) || 0) : 0;
}
const mailFailed = (res, e) => { console.error('[mail] sign-up email failed:', e.message); res.status(503).json({ error: 'We could not send the verification email right now. Please try again in a few minutes.' }); };

app.post('/api/auth/register', limitRegister, async (req, res) => {
  if (closedFor(null)) return siteClosed(res);
  const name = String(req.body.name || '').trim().slice(0, 100);
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  if (!name) return res.status(400).json({ error: 'Name is required.' });
  if (!isEmail(email)) return res.status(400).json({ error: 'Enter a valid email.' });
  if (sec.passwordProblem(password)) return res.status(400).json({ error: sec.passwordProblem(password) });
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) return res.status(409).json({ error: 'Email already registered. Please log in.' });
  // Safety: while no email is set up (no SMTP in Control panel > Settings or the environment), a code could never arrive,
  // so the account is created straight away as before. Once email is set up, every new sign-up needs the code.
  if (!mailConfigured()) {
    console.warn('[signup] Email is not set up, so this sign-up was NOT verified by email. Set it up in Control panel > Settings > Email.');
    const info = db.prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)').run(name, email, hashPassword(password));
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
    return res.json({ token: signToken(user), user: publicUser(user) });
  }
  db.prepare("DELETE FROM signup_codes WHERE expires_at < datetime('now', '-1 day')").run();
  const wait = resendWait(email);
  if (wait > 0) {
    // A code was sent less than a minute ago: keep that code, but use the details just entered.
    db.prepare('UPDATE signup_codes SET name = ?, password_hash = ? WHERE email = ?').run(name, hashPassword(password), email);
    return res.json({ verify: true, email, minutes: SIGNUP_CODE_MINUTES, resendIn: wait });
  }
  try { await sendSignupCode(email, name, hashPassword(password)); } catch (e) { return mailFailed(res, e); }
  res.json({ verify: true, email, minutes: SIGNUP_CODE_MINUTES, resendIn: RESEND_SECONDS });
});

// Sign-up, step 2: the right code creates the account and logs the user in.
app.post('/api/auth/register/verify', limitVerify, (req, res) => {
  if (closedFor(null)) return siteClosed(res);
  const email = String(req.body.email || '').trim().toLowerCase();
  const code = String(req.body.code || '').replace(/\D/g, '');
  const row = db.prepare("SELECT * FROM signup_codes WHERE email = ? AND expires_at > datetime('now')").get(email);
  if (!row) return res.status(400).json({ error: 'This code has expired. Press "Resend code" to get a new one.' });
  if (row.attempts >= 5) return res.status(429).json({ error: 'Too many wrong attempts. Press "Resend code" to get a new code.' });
  if (!verifyPassword(code, row.code_hash)) {
    db.prepare('UPDATE signup_codes SET attempts = attempts + 1 WHERE email = ?').run(email);
    const left = 4 - row.attempts;
    return res.status(400).json({ error: left > 0 ? `Wrong code. ${left} attempt${left === 1 ? '' : 's'} left.` : 'Wrong code. Press "Resend code" to get a new code.' });
  }
  db.prepare('DELETE FROM signup_codes WHERE email = ?').run(email);
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) return res.status(409).json({ error: 'Email already registered. Please log in.' });
  const info = db.prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)').run(row.name, email, row.password_hash);
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
  res.json({ token: signToken(user), user: publicUser(user) });
});

app.post('/api/auth/register/resend', limitForgot, async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const row = db.prepare('SELECT * FROM signup_codes WHERE email = ?').get(email);
  if (!row) return res.status(400).json({ error: 'Please fill in the sign-up form again.' });
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) return res.status(409).json({ error: 'Email already registered. Please log in.' });
  const wait = resendWait(email);
  if (wait > 0) return res.status(429).json({ error: `Please wait ${wait} seconds before asking for a new code.`, resendIn: wait });
  try { await sendSignupCode(email, row.name, row.password_hash); } catch (e) { return mailFailed(res, e); }
  res.json({ ok: true, minutes: SIGNUP_CODE_MINUTES, resendIn: RESEND_SECONDS });
});

app.post('/api/auth/login', (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const ip = loginIp.hit(req.ip), acct = `${email}|${req.ip}`, fails = loginFails.peek(acct);
  if (!ip.ok || !fails.ok) return sec.tooMany(res, Math.max(ip.ok ? 0 : ip.retryAfter, fails.ok ? 0 : fails.retryAfter), 'Too many login attempts. Please wait 15 minutes, or reset your password.');
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user || !verifyPassword(String(req.body.password || ''), user.password_hash)) {
    loginFails.hit(acct);
    return res.status(401).json({ error: 'Wrong email or password.' });
  }
  loginFails.clear(acct);
  if (closedFor(user)) return siteClosed(res);
  touchActive(user);
  res.json({ token: signToken(user), user: publicUser(user) });
});

app.get('/api/me', auth, (req, res) => {
  res.json({ user: publicUser(req.user) });
});

app.post('/api/me/password', auth, (req, res) => {
  const { current, next } = req.body || {};
  if (!verifyPassword(String(current || ''), req.user.password_hash)) return res.status(400).json({ error: 'Current password is wrong.' });
  if (sec.passwordProblem(next)) return res.status(400).json({ error: 'New p' + sec.passwordProblem(next).slice(1) });
  if (String(next) === String(current)) return res.status(400).json({ error: 'Choose a new password different from the current one.' });
  // Other sessions are logged out; this one gets a fresh token.
  res.json({ ok: true, token: signToken(setPassword(req.user.id, String(next))) });
});

// ---------- password reset by email ----------
// Creates a 6-digit code (stored hashed, valid RESET_MINUTES) and emails it to the user's registered address.
// kind: false (user asked), true (admin started it) or 'invite' (new admin account: set your password).
async function sendResetCode(user, byAdmin = false) {
  db.prepare('UPDATE password_resets SET used = 1 WHERE user_id = ? AND used = 0').run(user.id);
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  db.prepare("INSERT INTO password_resets (user_id, code_hash, expires_at) VALUES (?, ?, datetime('now', '+' || ? || ' minutes'))")
    .run(user.id, hashPassword(code), RESET_MINUTES);
  return sendMail({ to: user.email, ...resetEmail({ name: user.name, code, minutes: RESET_MINUTES, byAdmin }) });
}

// Always answers the same way, so nobody can find out which emails are registered.
app.post('/api/auth/forgot', limitForgot, async (req, res, next) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    if (!isEmail(email)) return res.status(400).json({ error: 'Enter a valid email.' });
    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    if (user) {
      const recent = db.prepare("SELECT 1 FROM password_resets WHERE user_id = ? AND created_at > datetime('now','-60 seconds')").get(user.id);
      if (!recent) await sendResetCode(user);
    }
    res.json({ ok: true, minutes: RESET_MINUTES });
  } catch (e) { console.error('[mail] reset email failed:', e.message); res.status(503).json({ error: 'The email could not be sent right now. Please try again in a few minutes.' }); }
});

app.post('/api/auth/reset', limitReset, (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const code = String(req.body.code || '').replace(/\D/g, '');
  const password = String(req.body.password || '');
  if (sec.passwordProblem(password)) return res.status(400).json({ error: 'New p' + sec.passwordProblem(password).slice(1) });
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  const row = user && db.prepare("SELECT * FROM password_resets WHERE user_id = ? AND used = 0 AND expires_at > datetime('now') ORDER BY id DESC LIMIT 1").get(user.id);
  if (!row) return res.status(400).json({ error: 'This code has expired or is not valid. Request a new code.' });
  if (row.attempts >= 5) return res.status(429).json({ error: 'Too many wrong attempts. Request a new code.' });
  if (!verifyPassword(code, row.code_hash)) {
    db.prepare('UPDATE password_resets SET attempts = attempts + 1 WHERE id = ?').run(row.id);
    return res.status(400).json({ error: `Wrong code. ${4 - row.attempts} attempt(s) left.` });
  }
  db.prepare('UPDATE password_resets SET used = 1 WHERE id = ?').run(row.id);
  const fresh = setPassword(user.id, password);           // also logs out every other session
  res.json({ token: signToken(fresh), user: publicUser(fresh) });
});

// ---------- resumes ----------
// Valid template ids come straight from public/templates.js, so adding a template needs no server change.
const isTemplate = (id) => templates().TEMPLATES.some((t) => t.id === id);
// The ₹ per-resume plan pays for ONE version: free edits until the first download, then that exact version can be
// downloaded again, but any change to the content, template or colour locks it until it is paid for again.
// (The title is only the name in "My resumes" and is not part of the PDF.) The pass is unlimited while it runs.
const stable = (v) => (Array.isArray(v) ? `[${v.map(stable).join(',')}]`
  : v && typeof v === 'object' ? `{${Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + stable(v[k])).join(',')}}` : JSON.stringify(v ?? null));
const resumeHash = (r) => crypto.createHash('sha256').update(r.template + '\n' + stable(JSON.parse(r.data || '{}'))).digest('hex');
function resumeAccess(r, user) {
  const pass = passActive(user);
  // Paid for a lower template level than the one it uses now (switched up before downloading): pay the difference.
  const levelOk = r.paid_level == null || tplLevel(r.template) <= r.paid_level;
  const paidVersion = !!r.unlocked && levelOk && (!r.paid_hash || r.paid_hash === resumeHash(r));
  const changed = !!r.unlocked && !!r.paid_hash && r.paid_hash !== resumeHash(r);
  const upgrade = !!r.unlocked && !r.paid_hash && !levelOk;
  // Premium template: members only. Only a version that was already downloaded (paid_hash covers its template) stays
  // downloadable: paying for a normal template and then switching to a premium one before downloading does not unlock it.
  const premium = premiumLocked(r, user) && !(paidVersion && !!r.paid_hash);
  return { allowed: (paidVersion || pass) && !premium, pass, paidVersion, downloaded: !!r.unlocked && !!r.paid_hash, changed, upgrade, premium };
}
// What this resume costs on the per-resume plan: its template's full price, and what is due now.
function resumeDue(r, user, st = settings()) {
  const level = tplLevel(r.template), price = levelPrice(level, st);
  const a = user ? resumeAccess(r, user) : { allowed: false, upgrade: false };
  if (a.allowed && !a.pass) return { level, price, due: 0, upgrade: false };
  if (a.upgrade) return { level, price, due: Math.max(0, price - levelPrice(r.paid_level, st)), upgrade: true, paidPrice: levelPrice(r.paid_level, st) };
  return { level, price, due: price, upgrade: false };
}
// Pass daily limit: each different resume version downloaded today (India time) counts once; admins are not limited.
const indiaDay = () => db.prepare("SELECT date('now', '+5 hours', '+30 minutes') AS d").get().d;
function passQuota(user, hash) {
  const limit = settings().passDailyLimit;
  if (!limit || isAdminRole(user.role) || career.memberActive(user)) return { limit: 0, used: 0, left: Infinity, again: false };   // members: no daily limit
  const day = indiaDay();
  const used = db.prepare('SELECT COUNT(*) AS c FROM pass_downloads WHERE user_id = ? AND day = ?').get(user.id, day).c;
  const again = !!(hash && db.prepare('SELECT 1 FROM pass_downloads WHERE user_id = ? AND day = ? AND hash = ?').get(user.id, day, hash));
  return { limit, used, left: Math.max(0, limit - used), again, day };
}
const rowToResume = (r, user) => {
  const a = resumeAccess(r, user);
  const p = resumeDue(r, user);
  return { id: r.id, title: r.title, template: r.template, data: JSON.parse(r.data || '{}'), updatedAt: r.updated_at,
    unlocked: a.paidVersion, canDownload: a.allowed, downloadedVersion: a.downloaded && a.paidVersion, changedSinceDownload: a.changed, pass: a.pass,
    price: p.price, due: p.due, upgrade: p.upgrade, paidPrice: p.paidPrice, premium: career.isPremium(r.template), premiumLocked: a.premium };
};

app.get('/api/resumes', auth, (req, res) => {
  res.json(db.prepare('SELECT * FROM resumes WHERE user_id = ? ORDER BY updated_at DESC').all(req.user.id).map((r) => rowToResume(r, req.user)));
});

app.get('/api/resumes/:id', auth, (req, res) => {
  const r = db.prepare('SELECT * FROM resumes WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
  if (!r) return res.status(404).json({ error: 'Resume not found.' });
  res.json(rowToResume(r, req.user));
});

app.post('/api/resumes', auth, (req, res) => {
  const count = db.prepare('SELECT COUNT(*) AS c FROM resumes WHERE user_id = ?').get(req.user.id).c;
  // A normal user keeps at most MAX_RESUMES (3): delete one to add another. Admins: 20.
  const max = isAdminRole(req.user.role) ? 20 : MAX_RESUMES;
  if (count >= max) return res.status(400).json({ error: `You can keep up to ${max} resumes. Delete one from My resumes to add a new one.`, limit: max });
  const template = isTemplate(req.body.template) ? req.body.template : 'aurora';
  const info = db.prepare('INSERT INTO resumes (user_id, title, template, data) VALUES (?, ?, ?, ?)')
    .run(req.user.id, String(req.body.title || 'My Resume').slice(0, 80), template, JSON.stringify(sec.cleanResumeData(req.body.data)));
  res.json(rowToResume(db.prepare('SELECT * FROM resumes WHERE id = ?').get(info.lastInsertRowid), req.user));
});

app.put('/api/resumes/:id', auth, (req, res) => {
  const r = db.prepare('SELECT * FROM resumes WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
  if (!r) return res.status(404).json({ error: 'Resume not found.' });
  const template = isTemplate(req.body.template) ? req.body.template : r.template;
  db.prepare("UPDATE resumes SET title = ?, template = ?, data = ?, updated_at = datetime('now') WHERE id = ?")
    .run(String(req.body.title ?? r.title).slice(0, 80), template, JSON.stringify(sec.cleanResumeData(req.body.data ?? JSON.parse(r.data))), r.id);
  res.json(rowToResume(db.prepare('SELECT * FROM resumes WHERE id = ?').get(r.id), req.user));
});

app.delete('/api/resumes/:id', auth, (req, res) => {
  db.prepare('DELETE FROM resumes WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id);
  res.json({ ok: true });
});

// Download permission check - the client asks before generating the PDF.
app.get('/api/resumes/:id/can-download', auth, (req, res) => {
  const r = db.prepare('SELECT * FROM resumes WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
  if (!r) return res.status(404).json({ error: 'Resume not found.' });
  const a = resumeAccess(r, req.user);
  if (a.premium) return res.json({ allowed: false, premium: true });
  // On the pass (and not separately bought for this version), today's download limit applies.
  if (a.pass && !a.paidVersion) {
    const q = passQuota(req.user, resumeHash(r));
    const blocked = q.limit && !q.again && q.left <= 0;
    return res.json({ allowed: !blocked, limitReached: !!blocked, dailyLimit: q.limit, dailyLeft: q.limit ? q.left : null, again: q.again });
  }
  res.json({ allowed: a.allowed, changed: a.changed && !a.pass });
});

// The PDF itself: made on the server and only for resumes the user has paid for (no client-side bypass).
app.get('/api/resumes/:id/pdf', auth, async (req, res, next) => {
  try {
    const r = db.prepare('SELECT * FROM resumes WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
    if (!r) return res.status(404).json({ error: 'Resume not found.' });
    const a = resumeAccess(r, req.user);
    if (!a.allowed) return res.status(402).json({ error: a.premium ? PREMIUM_ONLY : a.changed ? 'You changed this resume after downloading it. Pay again to download the new version.' : a.upgrade ? `You switched to a higher-priced template. Pay ₹${resumeDue(r, req.user).due} more to download.` : 'Pay to download this resume.' });
    let passCount = null;
    if (a.pass && !a.paidVersion) {
      const h = resumeHash(r), q = passQuota(req.user, h);
      if (q.limit && !q.again && q.left <= 0) return res.status(429).json({ error: `Daily limit reached: the pass allows ${q.limit} downloads a day. It resets at midnight (India time).`, limitReached: true });
      if (q.limit && !q.again) passCount = { day: q.day, hash: h };
    }
    const data = sec.cleanResumeData(JSON.parse(r.data || '{}'));   // cleaned again: older rows were saved before the check
    // Making a PDF is heavy (headless Chrome): one at a time per user, a few at a time in all, 30 an hour per user.
    if (pdfBusy.has(req.user.id)) return res.status(429).json({ error: 'Your PDF is still being made. Please wait a moment.' });
    if (pdfRunning >= PDF_MAX_AT_ONCE) return res.set('Retry-After', '5').status(503).json({ error: 'Many PDFs are being made right now. Please try again in a few seconds.' });
    const hourly = pdfHourly.hit(String(req.user.id));
    if (!hourly.ok) return sec.tooMany(res, hourly.retryAfter, 'Too many downloads this hour. Please try again later.');
    pdfBusy.add(req.user.id); pdfRunning++;
    let pdf;
    try { pdf = await resumePdf(data, r.template); } finally { pdfBusy.delete(req.user.id); pdfRunning--; }
    const file = ((data.fullName || 'resume').trim().replace(/[^\w]+/g, '_') || 'resume') + '_Resume.pdf';
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${file}"`, 'Access-Control-Expose-Headers': 'Content-Disposition' });
    if (passCount) db.prepare('INSERT OR IGNORE INTO pass_downloads (user_id, day, resume_id, hash) VALUES (?, ?, ?, ?)').run(req.user.id, passCount.day, r.id, passCount.hash);
    // First download on the per-resume plan fixes the paid version (pass downloads don't use it up).
    if (!a.pass && r.unlocked && !r.paid_hash) db.prepare('UPDATE resumes SET paid_hash = ? WHERE id = ?').run(resumeHash(r), r.id);
    res.send(Buffer.from(pdf));
  } catch (e) { next(e); }
});

// ---------- payments (user side) ----------
// The pay page asks this every few seconds; it turns "paid" as soon as UPIGateway confirms the payment.
app.get('/api/pay/order/:code/status', auth, async (req, res) => {
  const code = String(req.params.code).toUpperCase();
  let o = db.prepare('SELECT * FROM payment_orders WHERE code = ? AND user_id = ?').get(code, req.user.id);
  if (!o) return res.status(404).json({ error: 'Order not found.' });
  if (!o.paid_at && o.upi_txn_date) {
    try { await syncUpi(o); } catch (e) { console.error('[upigateway] status:', e.message); }
    o = db.prepare('SELECT * FROM payment_orders WHERE code = ?').get(code);
  }
  if (o.paid_at) return res.json({ status: 'paid', utr: o.paid_utr, paidAt: o.paid_at, plan: o.plan, resumeId: o.resume_id });
  const p = db.prepare('SELECT status FROM payments WHERE order_code = ?').get(o.code);
  res.json({ status: p ? (p.status === 'approved' ? 'paid' : p.status === 'rejected' ? 'rejected' : 'submitted') : 'waiting' });
});

app.get('/api/payments/mine', auth, (req, res) => {
  res.json(db.prepare(`SELECT p.id, p.plan, p.resume_id, r.title AS resume_title, p.amount, p.amount_paise, p.order_code, p.utr, p.status, p.note, p.created_at, p.reviewed_at
    FROM payments p LEFT JOIN resumes r ON r.id = p.resume_id WHERE p.user_id = ? ORDER BY p.id DESC`).all(req.user.id));
});

// ---------- admin ----------
app.get('/api/admin/stats', auth, adminOnly, (req, res) => {
  const one = (sql) => db.prepare(sql).get().c;
  res.json({
    users: one("SELECT COUNT(*) AS c FROM users WHERE role = 'user'"),
    activePasses: one("SELECT COUNT(*) AS c FROM users WHERE role = 'user' AND pass_until > datetime('now')"),
    payments: one("SELECT COUNT(*) AS c FROM payments WHERE status = 'approved'"),
    revenue: one("SELECT ROUND(COALESCE(SUM(COALESCE(amount_paise, amount * 100)), 0) / 100.0, 2) AS c FROM payments WHERE status = 'approved'"),
    resumes: one('SELECT COUNT(*) AS c FROM resumes'),
    members: one("SELECT COUNT(*) AS c FROM users WHERE role = 'user' AND member_until > datetime('now')"),
  });
});

app.get('/api/admin/payments', auth, adminOnly, (req, res) => {
  const status = ['pending', 'approved', 'rejected'].includes(req.query.status) ? req.query.status : null;
  const rows = db.prepare(`
    SELECT p.*, u.name, u.email, r.title AS resume_title, a.name AS reviewer FROM payments p JOIN users u ON u.id = p.user_id
    LEFT JOIN resumes r ON r.id = p.resume_id LEFT JOIN users a ON a.id = p.reviewed_by
    ${status ? 'WHERE p.status = ?' : ''} ORDER BY p.id DESC LIMIT 500`).all(...(status ? [status] : []));
  res.json(rows);
});

// A confirmed payment: 'single' unlocks that resume; 'pass15' adds the pass days (from Settings) from now (or from the end of a running pass).
function grant(p) {
  if (p.plan === 'single' && p.resume_id) {
    // The template level paid for (from the order). Older orders without a level unlock every template.
    const o = 'tpl_level' in p ? p : db.prepare('SELECT tpl_level FROM payment_orders WHERE code = ?').get(p.order_code) || {};
    const lvl = o.tpl_level == null ? 99 : o.tpl_level;
    db.prepare('UPDATE resumes SET unlocked = 1, paid_hash = NULL, paid_level = MAX(COALESCE(paid_level, -1), ?) WHERE id = ?').run(lvl, p.resume_id);
  }
  if (p.plan === 'pass15') extendPass(p.user_id, settings().passDays);
  if (career.PLAN_IDS.includes(p.plan)) career.grant(p);
}
function extendPass(userId, days) {
  db.prepare(`UPDATE users SET pass_until = datetime(
      CASE WHEN pass_until > datetime('now') THEN pass_until ELSE datetime('now') END, '+' || ? || ' days') WHERE id = ?`).run(days, userId);
}

app.get('/api/admin/users', auth, adminOnly, (req, res) => {
  const q = `%${String(req.query.q || '').trim().toLowerCase()}%`;
  const rows = db.prepare(`
    SELECT u.*, (SELECT COUNT(*) FROM resumes r WHERE r.user_id = u.id) AS resume_count
    FROM users u WHERE u.role = 'user' AND (lower(u.name) LIKE ? OR lower(u.email) LIKE ?)
    ORDER BY u.id DESC LIMIT 500`).all(q, q);
  res.json(rows.map((u) => ({ ...publicUser(u), resumeCount: u.resume_count, lastActive: u.last_active_at || u.created_at, inactiveDays: INACTIVE_DAYS })));
});

// Customers get only two emails: the sign-up code and "payment accepted" (plus a reset code when THEY press
// Forgot password). So admins cannot email a customer a reset code.

// ---------- super admin: settings ----------
function adminSettings(req) {
  const row = db.prepare("SELECT value FROM settings WHERE key = 'upigateway_key'").get();
  return { ...settings(), upiKeySet: !!(row ? row.value : SETTING_DEFAULTS.upigateway_key), upiMock: upi.MOCK,
    webhookUrl: `${siteUrl(req)}/api/upigateway/webhook`, redirectUrl: `${siteUrl(req)}/pay/done`, siteUrl: siteUrl(req),
    // In-house UPI (server/houseupi.js): ON / OFF and payee for every admin; the UPI ID itself only for super admins.
    houseUpi: house.cfg().on, housePayee: house.cfg().payee, ...(req.user.role === 'superadmin' && { houseVpa: house.cfg().vpa }), mailReady: mailConfigured(),
    ...(req.user.role === 'superadmin' && { mail: mailPublic(), mailTemplates: mailTemplatesPublic() }) };
}
// Email (SMTP) settings saved in Control panel > Settings. They win over SMTP_* in .env / Render; the secret never leaves the server.
const MAIL_KEYS = { host: 'smtp_host', port: 'smtp_port', user: 'smtp_user', pass: 'smtp_pass', from: 'mail_from' };
function savedMail() {
  const out = {};
  for (const [k, key] of Object.entries(MAIL_KEYS)) { const r = db.prepare('SELECT value FROM settings WHERE key = ?').get(key); out[k] = r ? r.value : ''; }
  return out.host ? out : null;
}
useMailSettings(savedMail);
// Email templates edited in Control panel > Settings (subject, text above and below the code), stored as JSON per kind.
useTemplates((kind) => { const r = db.prepare('SELECT value FROM settings WHERE key = ?').get('mail_tpl_' + kind); try { return r ? JSON.parse(r.value) : null; } catch { return null; } });
const mailTemplatesPublic = () => Object.fromEntries(Object.entries(TEMPLATE_DEFAULTS).map(([k, d]) => [k, { label: d.label, vars: d.vars, ...mailTemplate(k), defaults: { subject: d.subject, intro: d.intro, note: d.note } }]));
const tplBody = (b) => ({ subject: String(b.subject || '').trim().slice(0, 150), intro: String(b.intro || '').trim().slice(0, 1500), note: String(b.note || '').trim().slice(0, 1500) });
function mailPublic() {
  const c = mailStatus();
  return { source: c.source, host: c.host || '', port: c.port, user: c.user || '', from: c.source === 'none' ? '' : c.from, passSet: !!c.pass, ready: !!c.host };
}
app.get('/api/admin/settings', auth, adminOnly, (req, res) => res.json(adminSettings(req)));

// Save the email settings. The login to the SMTP server is checked first, so a wrong key never stops sign-up codes.
app.put('/api/admin/mail', auth, superOnly, async (req, res) => {
  const b = req.body || {};
  const put = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  if (b.clear) {
    for (const key of Object.values(MAIL_KEYS)) db.prepare('DELETE FROM settings WHERE key = ?').run(key);
    return res.json({ ok: true, mail: mailPublic() });
  }
  const host = String(b.host || '').trim().toLowerCase(), port = Number(b.port || 587), user = String(b.user || '').trim();
  const from = String(b.from || '').trim().slice(0, 200);
  const saved = savedMail();
  // The secret key is only replaced when a new one is typed (it is never sent to the browser).
  const pass = String(b.pass || '') || (saved && saved.host === host && saved.user === user ? saved.pass : '') || (mailStatus().source === 'env' && mailStatus().host === host && mailStatus().user === user ? mailStatus().pass : '');
  if (!/^[a-z0-9.-]{3,253}$/.test(host)) return res.status(400).json({ error: 'Enter the SMTP server, e.g. in-v3.mailjet.com' });
  if (!Number.isInteger(port) || port < 1 || port > 65535) return res.status(400).json({ error: 'The port is a number, usually 587 or 465.' });
  if (!user) return res.status(400).json({ error: 'Enter the SMTP username (for Mailjet: the API key).' });
  if (!pass) return res.status(400).json({ error: 'Enter the SMTP password (for Mailjet: the Secret key).' });
  const fromEmail = (from.match(/<([^>]+)>/) || [, from])[1].trim();
  if (!isEmail(fromEmail)) return res.status(400).json({ error: 'Enter the sender email, e.g. resumemaker.noreply@gmail.com (it must be verified with your email provider).' });
  const fromFull = /</.test(from) ? from : `"${settings().bizName || 'OWNOVA'}" <${fromEmail}>`;
  try { await verifyMail({ host, port, user, pass, secure: port === 465 }); }
  catch (e) { return res.status(400).json({ error: `Could not log in to ${host}: ${String(e.message).slice(0, 160)}. Check the username and password (secret key).` }); }
  for (const [k, v] of [['host', host], ['port', String(port)], ['user', user], ['pass', pass], ['from', fromFull]]) put.run(MAIL_KEYS[k], v);
  res.json({ ok: true, mail: mailPublic() });
});
app.put('/api/admin/mail/template', auth, superOnly, (req, res) => {
  const b = req.body || {}, kind = String(b.kind || '');
  if (!TEMPLATE_DEFAULTS[kind]) return res.status(400).json({ error: 'Unknown email template.' });
  if (b.reset) { db.prepare('DELETE FROM settings WHERE key = ?').run('mail_tpl_' + kind); return res.json({ ok: true, templates: mailTemplatesPublic() }); }
  const t = tplBody(b);
  if (!t.subject || !t.intro) return res.status(400).json({ error: 'The subject and the text above the code cannot be empty.' });
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run('mail_tpl_' + kind, JSON.stringify(t));
  res.json({ ok: true, templates: mailTemplatesPublic() });
});
// Preview (what the customer will see) and test send of a template, with the text as typed (not saved yet).
const sample = (req) => (req.body.kind === 'paid'
  ? { name: req.user.name || 'Priya', amount: String(settings().priceSingle), order: 'MIOR-AB12CD', plan: 'One resume download', details: 'Your resume "My Resume" is unlocked. You can download it now. Any changes you made while waiting are included.', link: `${siteUrl(req)}/#/dashboard`, button: 'Download my resume' }
  : { name: req.user.name || 'Priya', code: '482913', minutes: req.body.kind === 'signup' ? SIGNUP_CODE_MINUTES : RESET_MINUTES });
app.post('/api/admin/mail/template/preview', auth, superOnly, (req, res) => {
  const kind = String(req.body.kind || ''); if (!TEMPLATE_DEFAULTS[kind]) return res.status(400).json({ error: 'Unknown email template.' });
  const t = tplBody(req.body), e = codeEmail(kind, sample(req), Object.fromEntries(Object.entries(t).filter(([, v]) => v)));
  res.json({ subject: e.subject, html: e.html });
});
app.post('/api/admin/mail/template/test', auth, superOnly, async (req, res) => {
  const kind = String(req.body.kind || ''); if (!TEMPLATE_DEFAULTS[kind]) return res.status(400).json({ error: 'Unknown email template.' });
  if (!mailConfigured()) return res.status(400).json({ error: 'Save the email settings first.' });
  const t = tplBody(req.body), e = codeEmail(kind, sample(req), Object.fromEntries(Object.entries(t).filter(([, v]) => v)));
  try { await sendMail({ to: req.user.email, subject: '[TEST] ' + e.subject, text: e.text, html: e.html }); res.json({ ok: true, to: req.user.email }); }
  catch (ex) { res.status(502).json({ error: `The email could not be sent: ${String(ex.message).slice(0, 200)}` }); }
});

// Send a test email with the current settings (to the admin's own email, or the address given).
app.post('/api/admin/mail/test', auth, superOnly, async (req, res) => {
  const to = String((req.body || {}).to || req.user.email).trim().toLowerCase();
  if (!isEmail(to)) return res.status(400).json({ error: 'Enter a valid email to send the test to.' });
  if (!mailConfigured()) return res.status(400).json({ error: 'Save the email settings first.' });
  try {
    await sendMail({ to, subject: 'OWNOVA test email', text: `This is a test email from OWNOVA.\nIf you can read this, sign-up codes and password reset emails will be delivered.\n\nSent by ${req.user.name} from Control panel > Settings.`,
      html: `<p style="font-family:Arial,sans-serif;font-size:15px">This is a test email from <b>OWNOVA</b>.</p><p style="font-family:Arial,sans-serif;font-size:15px">If you can read this, sign-up codes and password reset emails will be delivered.</p><p style="font-family:Arial,sans-serif;font-size:13px;color:#64748b">Sent by ${String(req.user.name).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)} from Control panel &gt; Settings.</p>` });
    res.json({ ok: true, to });
  } catch (e) { res.status(502).json({ error: `The email could not be sent: ${String(e.message).slice(0, 200)}` }); }
});
app.put('/api/admin/settings', auth, superOnly, (req, res) => {
  const b = req.body || {};
  const int = (v, min, max) => { const n = Number(v); return Number.isInteger(n) && n >= min && n <= max ? n : null; };
  const priceSingle = int(b.priceSingle, 1, 100000), pricePass = int(b.pricePass, 1, 100000), passDays = int(b.passDays, 1, 365);
  const priceStep = b.priceStep === undefined ? settings().priceStep : int(b.priceStep, 0, 100000);
  if (priceStep === null) return res.status(400).json({ error: 'The difference per template level must be whole rupees from 0 to 1,00,000.' });
  if (priceSingle === null || pricePass === null) return res.status(400).json({ error: 'Prices must be whole rupees between 1 and 1,00,000.' });
  if (passDays === null) return res.status(400).json({ error: 'Pass length must be between 1 and 365 days.' });
  const passDailyLimit = b.passDailyLimit === undefined ? settings().passDailyLimit : int(b.passDailyLimit, 0, 100);
  if (passDailyLimit === null) return res.status(400).json({ error: 'Downloads per day must be between 0 (no limit) and 100.' });
  const put = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  // UPIGateway key: secret, so it is only replaced when a new value is typed.
  const upiKeyNew = String(b.upiKey || '').trim();
  if (upiKeyNew && !/^[A-Za-z0-9-]{8,100}$/.test(upiKeyNew)) return res.status(400).json({ error: 'The UPIGateway API key looks wrong. Copy it again from the UPIGateway portal.' });
  const supportEmail = String(b.supportEmail || '').trim();
  if (supportEmail && !isEmail(supportEmail)) return res.status(400).json({ error: 'Enter a valid support email.' });
  const pairs = [['price_single', priceSingle], ['price_step', priceStep], ['price_pass', pricePass], ['pass_days', passDays], ['pass_daily_limit', passDailyLimit],
    ['biz_name', String(b.bizName || '').trim().slice(0, 100) || 'OWNOVA'], ['support_email', supportEmail],
    ['support_phone', String(b.supportPhone || '').replace(/[^\d+ -]/g, '').trim().slice(0, 20)], ['biz_address', String(b.bizAddress || '').trim().slice(0, 300)]];
  if (upiKeyNew) pairs.push(['upigateway_key', upiKeyNew]);
  if (b.singleOn !== undefined || b.passOn !== undefined) {
    const cur = settings(), singleOn = b.singleOn === undefined ? cur.singleOn : !!b.singleOn, passOn = b.passOn === undefined ? cur.passOn : !!b.passOn;
    if (!singleOn && !passOn) return res.status(400).json({ error: 'Keep at least one plan ON. To stop everything, switch the website OFF instead.' });
    pairs.push(['plan_single_on', singleOn ? '1' : '0'], ['plan_pass_on', passOn ? '1' : '0']);
  }
  if (b.siteOpen !== undefined) pairs.push(['site_open', b.siteOpen ? '1' : '0']);
  if (b.closedMessage !== undefined) pairs.push(['closed_message', String(b.closedMessage || '').trim().slice(0, 200)]);
  if (b.upiClear) pairs.push(['upigateway_key', '']);
  // In-house UPI: the QR pays this UPI ID. Turning it ON needs a valid UPI ID.
  if (b.houseUpiOn !== undefined || b.houseVpa !== undefined || b.housePayee !== undefined) {
    const cur = houseCfg();
    const vpa = b.houseVpa === undefined ? cur.vpa : String(b.houseVpa || '').trim();
    const payee = b.housePayee === undefined ? cur.payee : String(b.housePayee || '').trim().replace(/[^\p{L}\p{N} .&'-]/gu, '').slice(0, 50);
    const on = b.houseUpiOn === undefined ? cur.on : !!b.houseUpiOn;
    if (vpa && !house.isVpa(vpa)) return res.status(400).json({ error: 'The UPI ID looks wrong. It is like name@okhdfcbank (or a 10-digit UPI number).' });
    if (on && !vpa) return res.status(400).json({ error: 'Enter your UPI ID to switch UPI payments ON.' });
    pairs.push(['house_upi_on', on ? '1' : '0'], ['house_upi_vpa', vpa], ['house_upi_name', payee || 'OWNOVA']);
  }
  for (const [k, v] of pairs) put.run(k, String(v));
  res.json(adminSettings(req));
});

// ---------- super admin: admin accounts ----------
const adminRow = (u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, createdAt: u.created_at });
app.get('/api/admin/admins', auth, superOnly, (req, res) => {
  res.json(db.prepare("SELECT * FROM users WHERE role IN ('admin', 'superadmin') ORDER BY role DESC, id").all().map(adminRow));
});
app.post('/api/admin/admins', auth, superOnly, async (req, res) => {
  const name = String(req.body.name || '').trim();
  const email = String(req.body.email || '').trim().toLowerCase();
  const role = req.body.role === 'superadmin' ? 'superadmin' : 'admin';
  const password = String(req.body.password || '');
  if (!name) return res.status(400).json({ error: 'Name is required.' });
  if (!isEmail(email)) return res.status(400).json({ error: 'Enter a valid email.' });
  if (password && sec.passwordProblem(password)) return res.status(400).json({ error: `${sec.passwordProblem(password)} Or leave it empty to email a set-up code.` });
  const existing = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (existing && isAdminRole(existing.role)) return res.status(409).json({ error: 'This email already has admin access.' });
  if (existing) return res.status(409).json({ error: 'This email belongs to a user account. Use a different email for the admin login.' });
  // No password given: create a random one and email a set-up code, so the new admin chooses their own password.
  const info = db.prepare("INSERT INTO users (name, email, password_hash, role, pass_until) VALUES (?, ?, ?, ?, '9999-12-31 00:00:00')")
    .run(name, email, hashPassword(password || crypto.randomBytes(24).toString('hex')), role);
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
  let emailed = null;
  if (!password) {
    try { emailed = (await sendResetCode(u, 'invite')).sent; }
    catch (e) { console.error('[mail] invite email failed:', e.message); emailed = false; }
  }
  res.json({ ok: true, admin: adminRow(u), emailed });
});
// The app always keeps at least one super admin, and nobody can change or remove their own access.
function guardAdminChange(req, res) {
  const u = db.prepare("SELECT * FROM users WHERE id = ? AND role IN ('admin', 'superadmin')").get(req.params.id);
  if (!u) { res.status(404).json({ error: 'Admin not found.' }); return null; }
  if (u.id === req.user.id) { res.status(400).json({ error: 'You cannot change your own access.' }); return null; }
  return u;
}
const otherSupers = (id) => db.prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'superadmin' AND id != ?").get(id).c;
app.post('/api/admin/admins/:id/role', auth, superOnly, (req, res) => {
  const u = guardAdminChange(req, res); if (!u) return;
  const role = req.body.role === 'superadmin' ? 'superadmin' : 'admin';
  if (u.role === 'superadmin' && role === 'admin' && !otherSupers(u.id)) return res.status(400).json({ error: 'There must be at least one super admin.' });
  db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, u.id);
  res.json({ ok: true });
});
// Removing admin access deletes the admin login (payments they approved keep their record).
app.delete('/api/admin/admins/:id', auth, superOnly, (req, res) => {
  const u = guardAdminChange(req, res); if (!u) return;
  if (u.role === 'superadmin' && !otherSupers(u.id)) return res.status(400).json({ error: 'There must be at least one super admin.' });
  db.prepare('DELETE FROM users WHERE id = ?').run(u.id);
  res.json({ ok: true });
});

// Give / end a pass manually (e.g. cash payment).
app.post('/api/admin/users/:id/access', auth, adminOnly, (req, res) => {
  const u = db.prepare("SELECT id FROM users WHERE id = ? AND role = 'user'").get(req.params.id);
  if (!u) return res.status(404).json({ error: 'User not found.' });
  if (req.body.grant) extendPass(u.id, settings().passDays);
  else db.prepare('UPDATE users SET pass_until = NULL WHERE id = ?').run(u.id);
  res.json({ ok: true });
});

// ---------- Android app download (public, for everyone) ----------
const APK_PATH = path.join(__dirname, '..', 'dist', 'MakeItOwnResume.apk');
app.get('/api/app-info', (req, res) => res.json({ apk: require('fs').existsSync(APK_PATH) }));
app.get('/download/app', (req, res) => {
  if (!require('fs').existsSync(APK_PATH)) return res.status(404).send('The Android app is not available yet.');
  res.download(APK_PATH, 'OWNOVA.apk');
});

// ---------- static website ----------
// Google needs: one canonical home page with real text, robots.txt, sitemap.xml, real 404s and the policy pages.
app.get(['/', '/index.html'], (req, res) => {
  if (req.path === '/index.html') return res.redirect(301, '/');
  res.set('Cache-Control', 'no-cache').type('html').send(pages.home(settings(), siteUrl(req)));
});
// Admins have their own link: /admin opens the Admin login (customers never see a Log in button).
app.get(['/admin', '/admin/'], (req, res) => res.set('X-Robots-Tag', 'noindex').redirect(302, '/#/admin'));
app.get('/robots.txt', (req, res) => res.type('text/plain').send(pages.robots(siteUrl(req))));
app.get('/sitemap.xml', (req, res) => res.type('application/xml').send(pages.sitemap(siteUrl(req))));
for (const slug of pages.LEGAL) app.get('/' + slug, (req, res) => res.type('html').send(pages.legal(slug, { ...settings(), inactiveDays: INACTIVE_DAYS }, siteUrl(req))));
// Code and styles are re-checked on every load (ETag, so unchanged files aren't re-downloaded) so an update reaches
// browsers at once; images and icons may be cached for an hour.
app.use(express.static(path.join(__dirname, '..', 'public'), {
  index: false, maxAge: '1h',
  setHeaders: (res, file) => { if (/\.(js|css|html|webmanifest)$/.test(file)) res.set('Cache-Control', 'no-cache'); },
}));
app.get(/^\/(?!api\/).*/, (req, res) => res.status(404).set('X-Robots-Tag', 'noindex').type('html').send(pages.notFound(settings())));

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
});

// ---------- confirming a paid order (used by UPIGateway) ----------
// Marks an order as paid: approves the customer's payment (creating it if they never typed a UTR) and unlocks the download.
function confirmOrder(order, utr, how) {
  const existing = db.prepare('SELECT * FROM payments WHERE order_code = ?').get(order.code);
  if (existing && existing.status === 'approved') return 'duplicate';
  if (existing) {
    db.prepare("UPDATE payments SET status = 'approved', note = ?, reviewed_at = datetime('now'), reviewed_by = NULL WHERE id = ?")
      .run(how + (utr && utr !== existing.utr ? ` (UTR ${utr})` : ''), existing.id);
    grant(existing);
  } else {
    if (utr && db.prepare('SELECT 1 FROM payments WHERE utr = ?').get(utr)) return 'utr-used';
    db.prepare(`INSERT INTO payments (user_id, plan, resume_id, amount, amount_paise, order_code, utr, status, note, reviewed_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'approved', ?, datetime('now'))`)
      .run(order.user_id, order.plan, order.resume_id, Math.round(order.amount_paise / 100), order.amount_paise, order.code, utr || order.code, how);
    grant(order);
  }
  db.prepare("UPDATE payment_orders SET used = 1, paid_utr = ?, paid_at = datetime('now') WHERE code = ?").run(utr || existing?.utr || null, order.code);
  return 'matched';
}

// Inactive-user cleanup: once at start (after the tables exist), then every 6 hours.
try { deleteInactiveUsers(); } catch (e) { console.error('[cleanup]', e.message); }
setInterval(() => { try { deleteInactiveUsers(); } catch (e) { console.error('[cleanup]', e.message); } }, 6 * 3600 * 1000).unref();

app.listen(PORT, '0.0.0.0', () => console.log(`OWNOVA running on http://localhost:${PORT}`));
