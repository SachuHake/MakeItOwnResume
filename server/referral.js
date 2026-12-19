// Refer a friend.
// - Every customer has a link: https://<site>/?ref=CODE. A friend who signs up with it gets FRIEND_CREDITS career credits.
// - When that friend's FIRST payment is accepted (any plan, any way: UPI QR accepted by an admin, UPIGateway, manual
//   approval), the referrer gets 1 free resume download + REFERRER_CREDITS credits. Rewarding on a real payment, not on
//   sign-up, means fake accounts earn nothing.
// - At most `referral_limit` rewarded friends per person (Control panel > Settings, default 10). ON / OFF there too.
// - A free download pays the Simple (lowest) template level for one resume. On a higher-level template the customer
//   pays only the difference, like an upgrade.
const crypto = require('crypto');

const FRIEND_CREDITS = 5;
const REFERRER_CREDITS = 5;
const REFERRER_DOWNLOADS = 1;

function mount(app, d) {
  const { db, auth, career } = d;

  // ---- tables ----
  const cols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
  if (!cols.includes('ref_code')) db.exec('ALTER TABLE users ADD COLUMN ref_code TEXT');
  if (!cols.includes('free_downloads')) db.exec('ALTER TABLE users ADD COLUMN free_downloads INTEGER NOT NULL DEFAULT 0');
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS users_ref_code ON users(ref_code)');
  db.exec(`
    CREATE TABLE IF NOT EXISTS referrals (
      friend_id   INTEGER PRIMARY KEY,                 -- the user who signed up with the link (one referrer each)
      referrer_id INTEGER NOT NULL,
      created_at  TEXT NOT NULL DEFAULT (datetime('now')),
      rewarded_at TEXT,                                -- when the referrer got the reward (friend's first accepted payment)
      skipped     INTEGER NOT NULL DEFAULT 0           -- 1 = friend paid, but the referrer had reached the limit
    )
  `);
  db.exec('CREATE INDEX IF NOT EXISTS referrals_referrer ON referrals(referrer_id)');

  const cfg = () => { const s = d.settings(); return { on: s.referralOn, limit: s.referralLimit }; };

  // The user's code, made on first use. 8 letters/digits without look-alikes (0/O, 1/I).
  const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  function codeFor(user) {
    if (user.ref_code) return user.ref_code;
    let code;
    do code = Array.from(crypto.randomBytes(8), (b) => ABC[b % ABC.length]).join('');
    while (db.prepare('SELECT 1 FROM users WHERE ref_code = ?').get(code));
    db.prepare('UPDATE users SET ref_code = ? WHERE id = ? AND ref_code IS NULL').run(code, user.id);
    return db.prepare('SELECT ref_code FROM users WHERE id = ?').get(user.id).ref_code;
  }

  // Sign-up with a link: remember who referred the friend, and give the friend their credits.
  function onRegister(friend, ref) {
    const code = String(ref || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
    if (!code || !cfg().on) return;
    const referrer = db.prepare("SELECT id FROM users WHERE ref_code = ? AND role = 'user'").get(code);
    if (!referrer || referrer.id === friend.id) return;
    db.prepare('INSERT OR IGNORE INTO referrals (friend_id, referrer_id) VALUES (?, ?)').run(friend.id, referrer.id);
    career.addCredits(friend.id, FRIEND_CREDITS, 'Joined with a friend\'s link');
  }

  // A payment was accepted for this user: if it is their first and they were referred, reward the referrer.
  function onPaid(userId) {
    const r = db.prepare('SELECT * FROM referrals WHERE friend_id = ? AND rewarded_at IS NULL AND skipped = 0').get(userId);
    if (!r) return;
    const referrer = db.prepare("SELECT id FROM users WHERE id = ? AND role = 'user'").get(r.referrer_id);
    if (!referrer) return;
    const done = db.prepare('SELECT COUNT(*) AS c FROM referrals WHERE referrer_id = ? AND rewarded_at IS NOT NULL').get(r.referrer_id).c;
    if (!cfg().on || done >= cfg().limit) { db.prepare('UPDATE referrals SET skipped = 1 WHERE friend_id = ?').run(userId); return; }
    const ok = db.prepare("UPDATE referrals SET rewarded_at = datetime('now') WHERE friend_id = ? AND rewarded_at IS NULL").run(userId);
    if (!ok.changes) return;                                     // already rewarded (two confirmations at once)
    db.prepare('UPDATE users SET free_downloads = free_downloads + ? WHERE id = ?').run(REFERRER_DOWNLOADS, r.referrer_id);
    career.addCredits(r.referrer_id, REFERRER_CREDITS, 'Reward: a friend you referred made their first payment');
  }

  function stats(user) {
    const row = db.prepare(`SELECT COUNT(*) AS joined, SUM(rewarded_at IS NOT NULL) AS rewarded FROM referrals WHERE referrer_id = ?`).get(user.id);
    const fresh = db.prepare('SELECT free_downloads FROM users WHERE id = ?').get(user.id);
    return { joined: row.joined || 0, rewarded: row.rewarded || 0, freeDownloads: (fresh && fresh.free_downloads) || 0 };
  }

  // ---- routes ----
  app.get('/api/referral', auth, (req, res) => {
    const c = cfg();
    if (d.isAdminRole(req.user.role)) return res.json({ on: false, admin: true });
    res.json({ on: c.on, limit: c.limit, friendCredits: FRIEND_CREDITS, referrerCredits: REFERRER_CREDITS, referrerDownloads: REFERRER_DOWNLOADS,
      code: c.on ? codeFor(req.user) : null, link: c.on ? `${d.siteUrl(req)}/?ref=${codeFor(req.user)}` : null, ...stats(req.user) });
  });

  // Use one free download on this resume: it pays the Simple template level (on a higher level, the difference is due).
  app.post('/api/resumes/:id/use-free', auth, (req, res) => {
    const r = db.prepare('SELECT * FROM resumes WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
    if (!r) return res.status(404).json({ error: 'Resume not found.' });
    const a = d.resumeAccess(r, req.user);
    if (a.premium) return res.status(400).json({ error: 'A free download cannot be used on a premium template.' });
    if (a.allowed) return res.status(400).json({ error: 'This resume can already be downloaded.' });
    if (a.upgrade) return res.status(400).json({ error: 'This resume is already paid for; only the difference for the higher template is due.' });
    const took = db.prepare('UPDATE users SET free_downloads = free_downloads - 1 WHERE id = ? AND free_downloads > 0').run(req.user.id);
    if (!took.changes) return res.status(400).json({ error: 'You have no free downloads left.' });
    db.prepare('UPDATE resumes SET unlocked = 1, paid_hash = NULL, paid_level = 0 WHERE id = ?').run(r.id);
    const fresh = db.prepare('SELECT * FROM resumes WHERE id = ?').get(r.id);
    res.json({ ok: true, resume: d.rowToResume(fresh, req.user), freeDownloads: stats(req.user).freeDownloads });
  });

  // Admin: who referred whom (Control panel > Users shows "Referred by").
  const referredBy = (userId) => {
    const r = db.prepare('SELECT u.name, u.email, x.rewarded_at FROM referrals x JOIN users u ON u.id = x.referrer_id WHERE x.friend_id = ?').get(userId);
    return r ? { name: r.name, email: r.email, rewarded: !!r.rewarded_at } : null;
  };

  return { onRegister, onPaid, stats, referredBy, FRIEND_CREDITS, REFERRER_CREDITS, REFERRER_DOWNLOADS };
}

module.exports = { mount };
