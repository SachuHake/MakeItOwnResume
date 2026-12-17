// In-house UPI: payments go straight to the owner's own UPI ID, with no payment gateway in between.
//
// How a payment works:
//   1. The customer scans a upi://pay QR code (or taps "Open UPI app" on a phone) and pays the plan's price, as set in Settings.
//   2. The bank sends the owner a credit SMS. An SMS forwarder app on the owner's phone POSTs it to /api/upi/alert.
//   3. The server reads the amount and UTR from the SMS and unlocks the order it belongs to:
//        - the order whose customer typed that UTR on the payment page, or
//        - the only order waiting for that amount.
//      When several customers are paying the same price at once, the payment page asks for the UTR (the 12-digit
//      UPI reference in the customer's UPI app) and the SMS with that UTR confirms it.
//   Alerts that still match no order (wrong amount, late, unreadable) wait for an admin: the "Bank SMS" admin tab.
//
// Turn on with HOUSE_UPI=1 plus HOUSE_UPI_VPA, HOUSE_UPI_NAME and HOUSE_UPI_ALERT_SECRET in .env.
// HOUSE_UPI_MOCK=1 turns it on with a mock bank and phone for testing (server/houseupi-mock.js). No money moves.
//
// Trust: anyone who knows HOUSE_UPI_ALERT_SECRET can unlock orders, so keep it long and private, and use https.
const QRCode = require('qrcode');

// Mock payments let anyone mark an order paid, so they are refused on a live site (NODE_ENV=production or FORCE_HTTPS=1).
const LIVE = process.env.NODE_ENV === 'production' || process.env.FORCE_HTTPS === '1';
const MOCK = process.env.HOUSE_UPI_MOCK === '1' && !LIVE;
if (process.env.HOUSE_UPI_MOCK === '1' && LIVE) console.error('[houseupi] HOUSE_UPI_MOCK=1 is IGNORED on a live site (NODE_ENV=production / FORCE_HTTPS=1).');
const VPA = (process.env.HOUSE_UPI_VPA || (MOCK ? 'makeitown@mockbank' : '')).trim();
const PAYEE = (process.env.HOUSE_UPI_NAME || 'Make It Own Resume').trim();
const SECRET = process.env.HOUSE_UPI_ALERT_SECRET || (MOCK ? 'mock-secret' : '');
const ON = MOCK || (process.env.HOUSE_UPI === '1' && !!VPA && SECRET.length >= 16);
if (process.env.HOUSE_UPI === '1' && !ON) {
  console.error('[houseupi] HOUSE_UPI=1 is ignored: set HOUSE_UPI_VPA and HOUSE_UPI_ALERT_SECRET (16+ characters) in .env.');
}

const PAY_MINUTES = 30;        // the customer is asked to pay within this time
const MATCH_MINUTES = 120;     // a bank alert can still match an order this long after it was made (SMS can be late)
const MAX_UTR_TRIES = 10;      // UTR guesses allowed per order

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rupees = (paise) => (paise % 100 ? (paise / 100).toFixed(2) : String(paise / 100));   // 5000 -> "50", 5050 -> "50.50"

// ---------- pure helpers (tested in houseupi.test.js) ----------

// The upi:// link every UPI app understands (NPCI deep-link format).
function upiLink({ vpa = VPA, name = PAYEE, amountPaise, code, note }) {
  const q = new URLSearchParams({ pa: vpa, pn: name, am: (amountPaise / 100).toFixed(2), cu: 'INR', tr: code, tn: (note || code).slice(0, 50) });
  return 'upi://pay?' + q.toString().replace(/\+/g, '%20');
}

// Which waiting order a bank credit belongs to, when the SMS names no order. open: unpaid orders (with claimed_utr).
// Returns { order } or { many: n } or {}. An order whose customer typed a UTR only takes the SMS with that UTR.
function pickOrder(open, amountPaise, utr, now) {
  const byUtr = utr && open.find((o) => o.claimed_utr === utr);
  if (byUtr) return { order: byUtr };
  const same = open.filter((o) => o.amount_paise === amountPaise && !o.claimed_utr);
  const fresh = same.filter((o) => o.expires_at > now);          // still inside the time given to pay
  const pool = fresh.length ? fresh : same;
  return pool.length === 1 ? { order: pool[0] } : pool.length > 1 ? { many: pool.length } : {};
}

// Reads a bank SMS / email alert. Returns { credit, amountPaise, utr, vpa, code } (fields null when not found).
function parseAlert(raw, ownVpa = VPA) {
  const t = String(raw || '').replace(/\s+/g, ' ').trim();
  const creditAt = t.search(/\b(credited|credit of|received|deposited)\b/i);
  const debitAt = t.search(/\b(debited|debit of|sent|paid to|withdrawn|transferred to)\b/i);
  const credit = creditAt >= 0 && (debitAt < 0 || creditAt < debitAt);
  const amt = t.match(/(?:rs\.?|inr|₹)\s*:?\s*([\d,]+(?:\.\d{1,2})?)/i);
  const amountPaise = amt ? Math.round(parseFloat(amt[1].replace(/,/g, '')) * 100) : null;
  const utr = (t.match(/(?:utr|ref(?:erence)?|rrn|upi)[\s.:#-]*(?:no\.?|number|id)?[\s.:#-]*(\d{12})(?!\d)/i)
    || t.match(/(?<!\d)(\d{12})(?!\d)/) || [])[1] || null;
  const vpas = (t.match(/[a-z0-9][a-z0-9._-]{1,}@[a-z][a-z0-9]{1,}/gi) || []).filter((v) => v.toLowerCase() !== ownVpa.toLowerCase());
  const code = (t.match(/MIOR-[A-Z0-9]{6}/i) || [])[0];
  return { credit, amountPaise: Number.isFinite(amountPaise) && amountPaise > 0 ? amountPaise : null, utr, vpa: vpas[0] || null, code: code ? code.toUpperCase() : null };
}

// ---------- server part ----------
function mount(app, d) {
  const { db } = d;
  db.exec(`
    CREATE TABLE IF NOT EXISTS house_upi_orders (
      code       TEXT PRIMARY KEY REFERENCES payment_orders(code) ON DELETE CASCADE,
      vpa        TEXT NOT NULL,
      link       TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS house_upi_alerts (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      received_at  TEXT NOT NULL DEFAULT (datetime('now')),
      source       TEXT,
      text         TEXT NOT NULL,
      amount_paise INTEGER,
      utr          TEXT,
      vpa          TEXT,
      status       TEXT NOT NULL,        -- matched | unmatched | duplicate | ignored | unreadable
      order_code   TEXT,
      note         TEXT
    );
  `);
  // The UTR a customer typed on the payment page (when several people pay the same price at once), and how many tries.
  const hCols = db.prepare('PRAGMA table_info(house_upi_orders)').all().map((c) => c.name);
  if (!hCols.includes('claimed_utr')) db.exec('ALTER TABLE house_upi_orders ADD COLUMN claimed_utr TEXT');
  if (!hCols.includes('utr_tries')) db.exec('ALTER TABLE house_upi_orders ADD COLUMN utr_tries INTEGER NOT NULL DEFAULT 0');

  const now = () => db.prepare("SELECT datetime('now') AS n").get().n;
  const openOrders = () => db.prepare(`SELECT o.*, h.claimed_utr FROM payment_orders o JOIN house_upi_orders h ON h.code = o.code
    WHERE o.paid_at IS NULL AND o.created_at > datetime('now', ?)`).all(`-${MATCH_MINUTES} minutes`);
  const getOrder = (code) => db.prepare(`SELECT o.*, h.link, h.vpa, h.claimed_utr, h.utr_tries FROM payment_orders o JOIN house_upi_orders h ON h.code = o.code
    WHERE o.code = ?`).get(String(code || '').toUpperCase());
  const utrUsed = (utr) => !!(db.prepare("SELECT 1 FROM house_upi_alerts WHERE utr = ? AND status = 'matched'").get(utr)
    || db.prepare('SELECT 1 FROM payments WHERE utr = ?').get(utr));
  const payNote = (a, extra = '') => `Paid by UPI (in-house)${extra}${a.vpa ? ` from ${String(a.vpa).slice(0, 60)}` : ''}`;

  // One bank alert in: record it, and unlock the order it pays for (if exactly one fits).
  function ingest(text, source = 'sms') {
    const a = parseAlert(text);
    const save = (status, code, note) => {
      db.prepare(`INSERT INTO house_upi_alerts (source, text, amount_paise, utr, vpa, status, order_code, note)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(String(source).slice(0, 40), String(text).slice(0, 2000), a.amountPaise, a.utr, a.vpa, status, code || null, note || null);
      if (status !== 'matched' && status !== 'ignored') console.warn(`[houseupi] alert ${status}: ${note}`);
      return { status, code: code || null, note: note || null, parsed: a };
    };
    if (!a.credit) return save('ignored', null, 'Not a credit alert.');
    if (!a.amountPaise) return save('unreadable', null, 'No amount found in the alert.');
    if (a.utr && db.prepare("SELECT 1 FROM house_upi_alerts WHERE utr = ? AND status = 'matched'").get(a.utr)) {
      return save('duplicate', null, `UTR ${a.utr} was already used.`);
    }
    const open = openOrders();
    let order = a.code ? open.find((o) => o.code === a.code) : null;
    if (order && order.amount_paise !== a.amountPaise) {
      return save('unmatched', order.code, `Order ${order.code} named in the alert, but ₹${rupees(a.amountPaise)} paid instead of ₹${rupees(order.amount_paise)}.`);
    }
    if (!order) {
      const pick = pickOrder(open, a.amountPaise, a.utr, now());
      if (pick.many) return save('unmatched', null, `₹${rupees(a.amountPaise)} fits ${pick.many} orders being paid now: waiting for the customer to enter this UTR on the payment page.`);
      order = pick.order;
      if (order && order.amount_paise !== a.amountPaise) {
        return save('unmatched', order.code, `UTR entered for ${order.code}, but ₹${rupees(a.amountPaise)} paid instead of ₹${rupees(order.amount_paise)}.`);
      }
    }
    if (!order) return save('unmatched', null, `No open order for ₹${rupees(a.amountPaise)}.`);
    const r = d.confirmOrder(order, a.utr || order.code, payNote(a, order.claimed_utr && order.claimed_utr === a.utr ? ', UTR entered by customer' : ''));
    if (r === 'utr-used') return save('duplicate', order.code, `UTR ${a.utr} is already on another payment.`);
    return save('matched', order.code, r === 'duplicate' ? 'Order was already paid.' : null);
  }

  // Create an order (same request and reply as the UPIGateway route, so the website needs no change).
  app.post('/api/pay/upi', d.auth, (req, res) => {
    const plan = d.PLAN_IDS.includes(req.body.plan) ? req.body.plan : null;
    if (!plan) return res.status(400).json({ error: 'Choose a plan.' });
    const mobile = String(req.body.mobile || '').replace(/\D/g, '').replace(/^(?:91|0)(?=\d{10}$)/, '');
    if (mobile && /^[6-9]\d{9}$/.test(mobile)) db.prepare('UPDATE users SET phone = ? WHERE id = ?').run(mobile, req.user.id);
    let resumeId = null, title = '';
    if (plan === 'single') {
      const r = db.prepare('SELECT * FROM resumes WHERE id = ? AND user_id = ?').get(req.body.resumeId, req.user.id);
      if (!r) return res.status(400).json({ error: 'Resume not found.' });
      if (d.resumeAccess(r, req.user).paidVersion) return res.status(400).json({ error: 'This resume is already unlocked.' });
      resumeId = r.id; title = r.title;
    }
    const st = d.settings();
    const amount = d.planAmount(plan, st) * 100;              // exactly the price set in Settings
    const reply = (code, link) => res.json({ code, amount: rupees(amount), paymentUrl: `${d.siteUrl(req)}/upi/pay/${code}`, upiLink: link, title });
    // Pressing Pay again reuses the customer's open order for the same thing, so one customer never has two orders waiting.
    const same = db.prepare(`SELECT o.code, h.link FROM payment_orders o JOIN house_upi_orders h ON h.code = o.code
      WHERE o.user_id = ? AND o.plan = ? AND o.resume_id IS ? AND o.amount_paise = ? AND o.paid_at IS NULL AND o.expires_at > datetime('now')
      ORDER BY o.created_at DESC LIMIT 1`).get(req.user.id, plan, resumeId, amount);
    if (same) {
      db.prepare("UPDATE payment_orders SET expires_at = datetime('now', ?) WHERE code = ?").run(`+${PAY_MINUTES} minutes`, same.code);
      return reply(same.code, same.link);
    }
    let code;
    do { code = 'MIOR-' + d.randCode(6); } while (db.prepare('SELECT 1 FROM payment_orders WHERE code = ?').get(code));
    const note = plan === 'single' ? `Resume ${code}` : `Pass ${code}`;
    const link = upiLink({ amountPaise: amount, code, note });
    db.prepare(`INSERT INTO payment_orders (code, user_id, plan, resume_id, amount_paise, expires_at)
      VALUES (?, ?, ?, ?, ?, datetime('now', ?))`).run(code, req.user.id, plan, resumeId, amount, `+${PAY_MINUTES} minutes`);
    db.prepare('INSERT INTO house_upi_orders (code, vpa, link) VALUES (?, ?, ?)').run(code, VPA, link);
    reply(code, link);
  });

  // The payment page (QR code on a computer, "Open UPI app" on a phone). Knowing the random order code is enough to view it.
  app.get('/upi/pay/:code', async (req, res) => {
    const o = getOrder(req.params.code);
    res.set({ 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store' });
    if (!o) return res.status(404).send(page('Order not found', '<p>This payment link is not valid.</p>'));
    if (o.paid_at) return res.redirect(`/pay/done?client_txn_id=${o.code}`);
    const qr = await QRCode.toDataURL(o.link, { margin: 1, width: 260 });
    const mock = MOCK ? require('./houseupi-mock').panel(o) : '';
    res.send(page(`Pay ₹${rupees(o.amount_paise)}`, `
      <p class="muted">Order <b>${esc(o.code)}</b> · to <b>${esc(PAYEE)}</b> (${esc(o.vpa)})</p>
      <div class="amt">₹${rupees(o.amount_paise)}</div>
      <img class="qr" src="${qr}" alt="UPI QR code for ₹${rupees(o.amount_paise)}">
      <p class="muted center">Scan with Google Pay, PhonePe, Paytm, BHIM or any UPI app.</p>
      <a class="btn" href="${esc(o.link)}">Open UPI app</a>
      <div class="wait" id="wait"><span class="dot"></span> Waiting for your payment… <span id="left"></span></div>
      <details class="utr" id="utrBox"><summary>Paid, but not confirmed after a minute?</summary>
        <p id="utrWhy" class="muted">Enter the 12-digit <b>UPI reference (UTR)</b> shown in your UPI app for this payment.</p>
        <div class="utr-row"><input id="utr" inputmode="numeric" maxlength="12" placeholder="12-digit UTR" autocomplete="off"><button class="btn" id="utrBtn" type="button">Confirm</button></div>
        <div id="utrMsg" class="muted"></div></details>
      ${mock}
      <script nonce="${res.locals.nonce || ''}">
        const until = new Date(${JSON.stringify(o.expires_at.replace(' ', 'T') + 'Z')}).getTime();
        async function tick() {
          const s = Math.max(0, Math.round((until - Date.now()) / 1000));
          document.getElementById('left').textContent = s ? '(' + Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') + ' left)' : '';
          try {
            const r = await (await fetch(location.pathname + '/status', { cache: 'no-store' })).json();
            if (r.status === 'paid') return location.replace('/pay/done?client_txn_id=${o.code}');
            if (r.needsUtr && !box.dataset.asked) {
              box.dataset.asked = '1'; box.open = true;
              document.getElementById('utrWhy').innerHTML = 'We received a ₹${rupees(o.amount_paise)} payment, but several people are paying ₹${rupees(o.amount_paise)} right now. Enter the 12-digit <b>UPI reference (UTR)</b> from your UPI app to confirm it is yours.';
            }
          } catch {}
          setTimeout(tick, 3000);
        }
        const box = document.getElementById('utrBox'), msg = document.getElementById('utrMsg');
        document.getElementById('utrBtn').onclick = async () => {
          const utr = document.getElementById('utr').value.replace(/\\D/g, '');
          if (utr.length !== 12) { msg.textContent = 'The UTR has 12 digits.'; return; }
          msg.textContent = 'Checking…';
          try {
            const res = await fetch(location.pathname + '/utr', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ utr }) });
            const r = await res.json();
            if (r.status === 'paid') return location.replace('/pay/done?client_txn_id=${o.code}');
            msg.textContent = r.error || r.message || '';
          } catch { msg.textContent = 'Could not check. Please try again.'; }
        };
        tick();
      </script>`));
  });
  app.get('/upi/pay/:code/status', (req, res) => {
    const o = getOrder(req.params.code);
    if (!o) return res.status(404).json({ error: 'Order not found.' });
    // needsUtr: a payment of this amount came in but fits several orders, so ask the customer for the UTR.
    const needsUtr = !o.paid_at && !o.claimed_utr && !!db.prepare(`SELECT 1 FROM house_upi_alerts WHERE status = 'unmatched'
      AND amount_paise = ? AND received_at >= ? AND order_code IS NULL`).get(o.amount_paise, o.created_at);
    res.set('Cache-Control', 'no-store').json({ status: o.paid_at ? 'paid' : o.expires_at < now() ? 'expired' : 'waiting', needsUtr });
  });

  // The customer types the UTR (12-digit UPI reference) from their UPI app. If the bank SMS with that UTR is already
  // here (and is for this amount) the order is paid now; otherwise it waits for that SMS. The SMS is the proof, not the UTR.
  const sec = require('./security');
  const limitUtr = sec.rateLimit({ windowMs: 15 * 60000, max: 20, message: 'Too many tries. Please wait 15 minutes.' });
  const badSecret = sec.limiter({ windowMs: 15 * 60000, max: 20 });   // wrong alert secrets per IP
  app.post('/upi/pay/:code/utr', limitUtr, (req, res) => {
    const o = getOrder(req.params.code);
    if (!o) return res.status(404).json({ error: 'Order not found.' });
    if (o.paid_at) return res.json({ status: 'paid' });
    const utr = String(req.body?.utr || '').replace(/\D/g, '');
    if (!/^\d{12}$/.test(utr)) return res.status(400).json({ error: 'The UTR has 12 digits.' });
    if (o.utr_tries >= MAX_UTR_TRIES) return res.status(429).json({ error: 'Too many tries. Please contact support with your UTR.' });
    db.prepare('UPDATE house_upi_orders SET utr_tries = utr_tries + 1 WHERE code = ?').run(o.code);
    if (utrUsed(utr)) return res.status(400).json({ error: 'This UTR is already used for another payment. Check the number in your UPI app.' });
    db.prepare('UPDATE house_upi_orders SET claimed_utr = ? WHERE code = ?').run(utr, o.code);
    const a = db.prepare("SELECT * FROM house_upi_alerts WHERE utr = ? AND status IN ('unmatched', 'unreadable') ORDER BY id DESC LIMIT 1").get(utr);
    if (!a) return res.json({ status: 'waiting', message: 'Thanks. Your payment will confirm as soon as the bank\'s message with this UTR arrives (usually within a minute).' });
    if (a.amount_paise !== o.amount_paise) {
      db.prepare('UPDATE house_upi_alerts SET order_code = ?, note = ? WHERE id = ?')
        .run(o.code, `Customer of ${o.code} entered this UTR, but ₹${a.amount_paise == null ? '?' : rupees(a.amount_paise)} was paid instead of ₹${rupees(o.amount_paise)}.`, a.id);
      return res.json({ status: 'review', message: `The bank shows ₹${a.amount_paise == null ? '?' : rupees(a.amount_paise)} for this UTR, not ₹${rupees(o.amount_paise)}. We will check it and contact you.` });
    }
    const r = d.confirmOrder(o, utr, payNote(a, ', UTR entered by customer'));
    if (r === 'utr-used') return res.status(400).json({ error: 'This UTR is already used for another payment.' });
    db.prepare("UPDATE house_upi_alerts SET status = 'matched', order_code = ?, note = 'UTR entered by the customer.' WHERE id = ?").run(o.code, a.id);
    res.json({ status: 'paid' });
  });

  // Bank alerts in. Works with SMS forwarder apps: secret in the X-Alert-Secret header or ?secret=,
  // the text as JSON ({ text } / { message } / { msg } / { body } / { sms }), a form, or a plain-text body.
  app.post('/api/upi/alert', require('express').text({ type: 'text/*', limit: '16kb' }), require('express').urlencoded({ extended: false, limit: '16kb' }), (req, res) => {
    if (!badSecret.peek(req.ip).ok) return res.status(429).json({ error: 'Too many wrong secrets. Wait 15 minutes.' });
    const given = String(req.get('X-Alert-Secret') || req.query.secret || '');
    if (!safeEqual(given, SECRET)) { badSecret.hit(req.ip); return res.status(401).json({ error: 'Wrong secret.' }); }
    const b = req.body;
    const text = typeof b === 'string' ? b : b && (b.text || b.message || b.msg || b.body || b.sms || b.content);
    if (!text) return res.status(400).json({ error: 'No alert text.' });
    const from = typeof b === 'object' && (b.from || b.sender) ? `sms:${String(b.from || b.sender)}` : 'sms';
    res.json(ingest(String(text), from));
  });

  // Admin: bank alerts, newest first. view=review (default): the ones that need a look (unmatched / unreadable),
  // each with the unpaid orders it most likely belongs to (made in the 2 days before it, within ₹3 of its amount).
  const REVIEW = "status IN ('unmatched', 'unreadable')";
  app.get('/api/admin/upi-alerts', d.auth, d.adminOnly, (req, res) => {
    const status = String(req.query.status || '');
    const where = status ? 'WHERE status = ?' : req.query.view === 'all' ? '' : `WHERE ${REVIEW}`;
    const rows = db.prepare(`SELECT * FROM house_upi_alerts ${where} ORDER BY id DESC LIMIT 300`).all(...(status ? [status] : []));
    const near = db.prepare(`SELECT o.code, o.plan, o.amount_paise, o.created_at, u.name, u.email FROM payment_orders o
      JOIN house_upi_orders h ON h.code = o.code JOIN users u ON u.id = o.user_id
      WHERE o.paid_at IS NULL AND abs(o.amount_paise - ?) <= 300 AND o.created_at BETWEEN datetime(?, '-2 days') AND datetime(?, '+5 minutes')
      ORDER BY abs(o.amount_paise - ?), o.created_at DESC LIMIT 5`);
    for (const r of rows) r.candidates = (r.status === 'unmatched' || r.status === 'unreadable') && r.amount_paise
      ? near.all(r.amount_paise, r.received_at, r.received_at, r.amount_paise) : [];
    res.json({ rows, review: db.prepare(`SELECT COUNT(*) AS c FROM house_upi_alerts WHERE ${REVIEW}`).get().c });
  });

  // Admin: this bank alert pays for that order (amount was wrong, SMS came late, or the text could not be read).
  app.post('/api/admin/upi-alerts/:id/approve', d.auth, d.adminOnly, (req, res) => {
    const a = db.prepare('SELECT * FROM house_upi_alerts WHERE id = ?').get(req.params.id);
    if (!a) return res.status(404).json({ error: 'Alert not found.' });
    if (a.status !== 'unmatched' && a.status !== 'unreadable') return res.status(400).json({ error: 'This alert is already handled.' });
    const order = getOrder(req.body.code);
    if (!order) return res.status(400).json({ error: 'No in-house UPI order with that number.' });
    if (order.paid_at) return res.status(400).json({ error: `Order ${order.code} is already paid.` });
    const utr = a.utr || order.code;
    if (a.utr && db.prepare("SELECT 1 FROM house_upi_alerts WHERE utr = ? AND status = 'matched'").get(a.utr)) {
      return res.status(400).json({ error: `UTR ${a.utr} was already used for another order.` });
    }
    const who = String(req.user.name || req.user.email).slice(0, 60);
    const paid = a.amount_paise != null ? ` ₹${rupees(a.amount_paise)} paid for ₹${rupees(order.amount_paise)};` : '';
    const r = d.confirmOrder(order, utr, `Paid by UPI (in-house), approved by ${who} from bank SMS #${a.id}${a.vpa ? ` from ${a.vpa.slice(0, 60)}` : ''}`);
    if (r === 'utr-used') return res.status(400).json({ error: `UTR ${utr} is already on another payment.` });
    db.prepare("UPDATE house_upi_alerts SET status = 'matched', order_code = ?, note = ? WHERE id = ?")
      .run(order.code, `Approved by ${who}.${paid}`.trim(), a.id);
    res.json({ ok: true, code: order.code });
  });

  // Admin: nothing to do for this alert (not a customer payment, a test, a refund done by hand...).
  app.post('/api/admin/upi-alerts/:id/dismiss', d.auth, d.adminOnly, (req, res) => {
    const a = db.prepare('SELECT * FROM house_upi_alerts WHERE id = ?').get(req.params.id);
    if (!a) return res.status(404).json({ error: 'Alert not found.' });
    if (a.status !== 'unmatched' && a.status !== 'unreadable') return res.status(400).json({ error: 'This alert is already handled.' });
    const reason = String(req.body.reason || '').trim().slice(0, 200);
    db.prepare("UPDATE house_upi_alerts SET status = 'dismissed', note = ? WHERE id = ?")
      .run(`Dismissed by ${String(req.user.name || req.user.email).slice(0, 60)}${reason ? ': ' + reason : ''} (was: ${a.note || a.status})`, a.id);
    res.json({ ok: true });
  });

  if (MOCK) app.use('/mock-bank', require('./houseupi-mock').router({ db, getOrder }));
  console.log(`[houseupi] in-house UPI is ON: payments go to ${VPA}${MOCK ? ' (MOCK MODE: fake bank, no money moves)' : ''}.`);
  return { ingest };
}

function safeEqual(a, b) {
  const crypto = require('crypto');
  const x = crypto.createHash('sha256').update(a).digest(), y = crypto.createHash('sha256').update(b).digest();
  return !!b && crypto.timingSafeEqual(x, y);
}

function page(title, body) {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · ${esc(PAYEE)}</title><style>
body{font:16px system-ui,sans-serif;background:#f1f5f9;margin:0;padding:16px;color:#0f172a}
.card{max-width:420px;margin:20px auto;background:#fff;border-radius:14px;padding:24px;box-shadow:0 10px 30px #0f172a1a}
h2{margin:0 0 6px}.amt{font-size:36px;font-weight:700;margin:6px 0}.muted{color:#64748b}.center{text-align:center}
.warn{background:#fef3c7;color:#78350f;border-radius:8px;padding:8px 10px;font-size:14px}
.qr{display:block;margin:14px auto 4px;width:240px;height:240px;image-rendering:pixelated}
.btn{display:block;width:100%;padding:12px;border:0;border-radius:10px;background:#4f46e5;color:#fff;font-size:16px;margin-top:10px;cursor:pointer;text-align:center;text-decoration:none;box-sizing:border-box}
.wait{display:flex;gap:8px;align-items:center;justify-content:center;margin-top:16px;color:#475569;font-size:14px}
.dot{width:9px;height:9px;border-radius:50%;background:#f59e0b;animation:p 1.2s infinite}@keyframes p{50%{opacity:.25}}
.mock{margin-top:22px;border:2px dashed #f59e0b;border-radius:12px;padding:14px;background:#fffbeb}
.mock h3{margin:0 0 8px;font-size:15px}.mock label{display:block;font-size:14px;margin:6px 0}.mock select,.mock input{padding:6px;font-size:14px}
.mock .btn{background:#16a34a;padding:9px;font-size:15px}
.utr{margin-top:14px;font-size:14px;border-top:1px solid #e2e8f0;padding-top:10px}.utr summary{cursor:pointer;color:#4f46e5}
.utr-row{display:flex;gap:8px}.utr-row input{flex:1;padding:9px;font-size:16px;border:1px solid #cbd5e1;border-radius:8px}.utr-row .btn{width:auto;margin:0;padding:9px 16px}</style></head><body><div class="card"><h2>${esc(title)}</h2>${body}</div></body></html>`;
}

module.exports = { ON, MOCK, VPA, PAYEE, SECRET, mount, parseAlert, pickOrder, upiLink, rupees, esc, page };
