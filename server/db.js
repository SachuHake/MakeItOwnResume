// SQLite storage.
// - TURSO_DATABASE_URL + TURSO_AUTH_TOKEN set: a free Turso cloud database (server/turso.js), so the data survives deploys and
//   restarts on hosts whose disk is wiped (Render free plan).
// - Not set: a local file, DATA_DIR/app.db, with Node's built-in node:sqlite.
const path = require('path');
const fs = require('fs');
const { hashPassword } = require('./auth');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

const TURSO_URL = (process.env.TURSO_DATABASE_URL || '').trim();
let db;
if (TURSO_URL) {
  db = require('./turso').openTurso(TURSO_URL, (process.env.TURSO_AUTH_TOKEN || '').trim());
  console.log(`[db] Turso cloud database: ${TURSO_URL.replace(/^libsql:\/\//, '').split('.')[0]}`);
} else {
  const { DatabaseSync } = require('node:sqlite');
  db = new DatabaseSync(path.join(DATA_DIR, 'app.db'));
  db.exec('PRAGMA journal_mode = WAL;');
}
db.exec(`
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    name          TEXT NOT NULL,
    email         TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role          TEXT NOT NULL DEFAULT 'user',      -- 'user' | 'admin' | 'superadmin'
    pass_until    TEXT,                              -- 15-day plan: downloads allowed until this UTC time
    created_at    TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS resumes (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title      TEXT NOT NULL DEFAULT 'My Resume',
    template   TEXT NOT NULL DEFAULT 'classic',
    data       TEXT NOT NULL DEFAULT '{}',
    unlocked   INTEGER NOT NULL DEFAULT 0,          -- 1 = this resume was paid for (per-resume plan)
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS payments (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    plan        TEXT NOT NULL,                       -- 'single' (one resume) | 'pass15' (15 days)
    resume_id   INTEGER REFERENCES resumes(id) ON DELETE SET NULL,
    amount      INTEGER NOT NULL,
    utr         TEXT NOT NULL,
    status      TEXT NOT NULL DEFAULT 'pending',     -- pending | approved | rejected
    note        TEXT,
    created_at  TEXT NOT NULL DEFAULT (datetime('now')),
    reviewed_at TEXT
  );
  CREATE UNIQUE INDEX IF NOT EXISTS payments_utr ON payments(utr);
`);


db.exec(`
  -- Email reset codes (6 digits, stored hashed, short-lived)
  CREATE TABLE IF NOT EXISTS password_resets (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    code_hash  TEXT NOT NULL,
    attempts   INTEGER NOT NULL DEFAULT 0,
    used       INTEGER NOT NULL DEFAULT 0,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  -- One per QR shown: unique order code + unique amount, so each payment can be matched in the bank statement
  CREATE TABLE IF NOT EXISTS payment_orders (
    code         TEXT PRIMARY KEY,
    user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    plan         TEXT NOT NULL,
    resume_id    INTEGER REFERENCES resumes(id) ON DELETE SET NULL,
    amount_paise INTEGER NOT NULL,
    used         INTEGER NOT NULL DEFAULT 0,
    expires_at   TEXT NOT NULL,
    created_at   TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);
const payCols = db.prepare('PRAGMA table_info(payments)').all().map((c) => c.name);
if (!payCols.includes('order_code')) db.exec('ALTER TABLE payments ADD COLUMN order_code TEXT');
if (!payCols.includes('amount_paise')) db.exec('ALTER TABLE payments ADD COLUMN amount_paise INTEGER');
if (!payCols.includes('reviewed_by')) db.exec('ALTER TABLE payments ADD COLUMN reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL');

// Settings the super admin can change in the admin panel (prices, pass length, UPI details).
db.exec('CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)');

const orderCols = db.prepare('PRAGMA table_info(payment_orders)').all().map((c) => c.name);
if (!orderCols.includes('paid_utr')) db.exec('ALTER TABLE payment_orders ADD COLUMN paid_utr TEXT');
if (!orderCols.includes('paid_at')) db.exec('ALTER TABLE payment_orders ADD COLUMN paid_at TEXT');
// Old Razorpay columns (rzp_*) are kept so older orders still read; nothing writes them any more.
// Pass: which resume versions were downloaded on which day (Indian date), for the daily download limit.
db.exec(`
  CREATE TABLE IF NOT EXISTS pass_downloads (
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    day        TEXT NOT NULL,                 -- YYYY-MM-DD in India time
    resume_id  INTEGER,
    hash       TEXT NOT NULL,                 -- the exact version downloaded (same version again = no extra count)
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (user_id, day, hash)
  );
`);
// Per-resume plan: fingerprint of the version that was downloaded. Changing the resume after that needs a new payment.
const resumeCols = db.prepare('PRAGMA table_info(resumes)').all().map((c) => c.name);
if (!resumeCols.includes('paid_hash')) db.exec('ALTER TABLE resumes ADD COLUMN paid_hash TEXT');
// Template price levels: the highest level paid for on this resume (NULL = paid before levels existed: any template).
if (!resumeCols.includes('paid_level')) db.exec('ALTER TABLE resumes ADD COLUMN paid_level INTEGER');
// The template level a per-resume order pays for (NULL on older orders).
if (!orderCols.includes('tpl_level')) db.exec('ALTER TABLE payment_orders ADD COLUMN tpl_level INTEGER');
if (!orderCols.includes('rzp_order_id')) db.exec('ALTER TABLE payment_orders ADD COLUMN rzp_order_id TEXT');
if (!orderCols.includes('rzp_link_id')) db.exec('ALTER TABLE payment_orders ADD COLUMN rzp_link_id TEXT');
if (!orderCols.includes('rzp_link_url')) db.exec('ALTER TABLE payment_orders ADD COLUMN rzp_link_url TEXT');
// UPIGateway: its order id, payment page and the order date (DD-MM-YYYY, India time) needed to check the status.
if (!orderCols.includes('upi_order_id')) db.exec('ALTER TABLE payment_orders ADD COLUMN upi_order_id TEXT');
if (!orderCols.includes('upi_payment_url')) db.exec('ALTER TABLE payment_orders ADD COLUMN upi_payment_url TEXT');
if (!orderCols.includes('upi_txn_date')) db.exec('ALTER TABLE payment_orders ADD COLUMN upi_txn_date TEXT');
// The customer's mobile number (UPIGateway needs one for every payment), remembered for next time.
if (!db.prepare('PRAGMA table_info(users)').all().some((c) => c.name === 'phone')) db.exec('ALTER TABLE users ADD COLUMN phone TEXT');
// Razorpay was removed: drop its saved keys.
db.exec("DELETE FROM settings WHERE key LIKE 'razorpay_%'");
// Rebrand: saved business / UPI payee names that still carry an old product name become Ownix O (a custom name is kept).
db.exec("UPDATE settings SET value = 'Ownix O' WHERE key IN ('biz_name', 'house_upi_name') AND value IN ('Make It Own Resume', 'Resume Maker', 'OWNOVA')");
// Rename the old name OWNOVA to Ownix O in saved settings (sender name, email templates); upper-case only, so file names stay.
db.exec("UPDATE settings SET value = REPLACE(value, 'OWNOVA', 'Ownix O') WHERE value LIKE '%OWNOVA%'");

// First start: create the super admin from env. Older databases: the original admin becomes the super admin.
function seedAdmin() {
  if (db.prepare("SELECT 1 FROM users WHERE role = 'superadmin'").get()) return;
  const oldAdmin = db.prepare("SELECT id, email FROM users WHERE role = 'admin' ORDER BY id LIMIT 1").get();
  if (oldAdmin) {
    db.prepare("UPDATE users SET role = 'superadmin' WHERE id = ?").run(oldAdmin.id);
    console.log(`[seed] ${oldAdmin.email} is now the super admin`);
    return;
  }
  const email = (process.env.ADMIN_EMAIL || 'admin@makeitownresume.com').toLowerCase();
  const fromEnv = process.env.ADMIN_PASSWORD || '';
  if (fromEnv && fromEnv.length < 8) {
    console.error('[seed] ADMIN_PASSWORD must be 8+ characters. Super admin NOT created.');
    return;
  }
  // A password is never written to the log: hosting logs are kept and readable by anyone with access to them.
  // Live site (NODE_ENV=production or on Render) without ADMIN_PASSWORD: no admin is created until it is set.
  if (!fromEnv && (process.env.NODE_ENV === 'production' || process.env.RENDER)) {
    console.error('[seed] ADMIN_PASSWORD is not set. Super admin NOT created. Set ADMIN_EMAIL and ADMIN_PASSWORD in the host\'s environment settings and restart.');
    return;
  }
  // Local run without ADMIN_PASSWORD: a random one, saved to a private file in the data folder (not printed).
  let password = fromEnv;
  let file = null;
  if (!password) {
    password = require('crypto').randomBytes(12).toString('base64url');
    file = path.join(DATA_DIR, 'initial-admin-password.txt');
    fs.writeFileSync(file, `${email}\n${password}\n`, { mode: 0o600 });
  }
  db.prepare("INSERT INTO users (name, email, password_hash, role, pass_until) VALUES (?, ?, ?, 'superadmin', '9999-12-31 00:00:00')")
    .run('Super Admin', email, hashPassword(password));
  console.log(`[seed] super admin created: ${email} ${file ? `(random password saved in ${file}: log in, change it, then delete the file)` : '(password from ADMIN_PASSWORD)'}`);
}
seedAdmin();

// Locked out of the admin account: set ADMIN_RESET=1 with ADMIN_EMAIL and ADMIN_PASSWORD in the host's environment
// settings and restart. At start the server then sets that account's password to ADMIN_PASSWORD and makes it the
// super admin (creating it if it does not exist). Remove ADMIN_RESET afterwards. While it stays set, a restart changes
// nothing as long as the password already matches; the password itself is never written to the log.
function resetAdmin() {
  if (!/^(1|true|yes)$/i.test(String(process.env.ADMIN_RESET || '').trim())) return;
  const email = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase(), password = process.env.ADMIN_PASSWORD || '';
  if (!email || password.length < 8) { console.error('[admin-reset] needs ADMIN_EMAIL and an ADMIN_PASSWORD of 8+ characters. Nothing changed.'); return; }
  const { verifyPassword } = require('./auth');
  const u = db.prepare('SELECT id, role, password_hash FROM users WHERE lower(email) = ?').get(email);
  const hasPwCol = db.prepare('PRAGMA table_info(users)').all().some((c) => c.name === 'pw_changed_at');
  if (!u) {
    db.prepare("INSERT INTO users (name, email, password_hash, role, pass_until) VALUES (?, ?, ?, 'superadmin', '9999-12-31 00:00:00')").run('Super Admin', email, hashPassword(password));
    console.log(`[admin-reset] super admin created: ${email}. Remove ADMIN_RESET from the environment settings now.`);
    return;
  }
  if (u.role !== 'superadmin') db.prepare("UPDATE users SET role = 'superadmin' WHERE id = ?").run(u.id);
  if (verifyPassword(password, u.password_hash)) { console.log(`[admin-reset] ${email}: password already matches, nothing to change. Remove ADMIN_RESET.`); return; }
  if (hasPwCol) db.prepare('UPDATE users SET password_hash = ?, pw_changed_at = ? WHERE id = ?').run(hashPassword(password), Date.now(), u.id);
  else db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(password), u.id);
  console.log(`[admin-reset] ${email}: password set from ADMIN_PASSWORD${u.role !== 'superadmin' ? ' and made super admin' : ''}. Remove ADMIN_RESET from the environment settings now.`);
}
resetAdmin();

// Warn loudly while any admin still has the old built-in password.
{
  const { verifyPassword } = require('./auth');
  for (const u of db.prepare("SELECT email, password_hash FROM users WHERE role IN ('admin', 'superadmin')").all()) {
    if (verifyPassword('Admin@123', u.password_hash)) console.warn(`\n[security] WARNING: admin ${u.email} still uses the default password Admin@123. Log in and change it now (My account > Password).\n`);
  }
}

// Render: the app's own disk is wiped on every deploy and restart. Without a persistent disk mounted at DATA_DIR,
// every user, resume and payment is lost each time, and logins break (the token secret lives there too).
if (process.env.RENDER && !TURSO_URL) {
  if (!process.env.DATA_DIR) console.warn('\n[storage] WARNING: DATA_DIR is not set. On Render the database is on a temporary disk and is DELETED on every deploy/restart. Set TURSO_DATABASE_URL + TURSO_AUTH_TOKEN (free Turso database), or add a persistent disk and set DATA_DIR.\n');
  if (!process.env.TOKEN_SECRET) console.warn('[security] TOKEN_SECRET is not set: everyone is logged out whenever the data folder is lost. Set a long random TOKEN_SECRET in Render > Environment.');
}

module.exports = { db, DATA_DIR };
