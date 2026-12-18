// In-house UPI: payments go straight to the owner's own UPI ID, with no payment gateway in between.
//
// How a payment works:
//   1. The customer scans a upi://pay QR code (or taps "Open UPI app" on a phone) and pays the plan's price, as set in Settings.
//   2. On the payment page the customer enters the UPI reference / Transaction No. (8 to 12 digits) from their UPI app and presses "I have paid".
//   3. The super admins get an email, and the order shows in the admin panel under "Approve payments".
//   4. An admin checks the bank account for that UTR and amount, then accepts (the download unlocks at once) or rejects it.
//
// Switched ON / OFF, and the UPI ID and payee name set, by the super admin in Admin > Settings. HOUSE_UPI=1, HOUSE_UPI_VPA
// (a UPI ID like name@bank, or a UPI number) and HOUSE_UPI_NAME in .env are only the starting values. The UPI ID is never shown
// to customers as text, only inside the QR.
const QRCode = require('qrcode');
const { sendMail } = require('./mailer');

// Starting values from .env; the live values come from Settings once index.js calls configure().
const ENV = { vpa: (process.env.HOUSE_UPI_VPA || '').trim(), payee: (process.env.HOUSE_UPI_NAME || 'OWNOVA').trim() };
ENV.on = process.env.HOUSE_UPI === '1' && !!ENV.vpa;
if (process.env.HOUSE_UPI === '1' && !ENV.on) console.error('[houseupi] HOUSE_UPI=1 is ignored: set HOUSE_UPI_VPA in .env.');
let getCfg = () => ENV;
function configure(fn) { getCfg = fn; }
// { on, vpa, payee }: ON only with a UPI ID.
function cfg() { const c = getCfg(); return { on: !!(c.on && c.vpa), vpa: c.vpa || '', payee: c.payee || 'OWNOVA' }; }
const isVpa = (v) => /^[A-Za-z0-9._-]{2,256}@[A-Za-z][A-Za-z0-9.-]{1,64}$/.test(v) || /^[6-9]\d{9}$/.test(v);
const masked = (v) => (v.includes('@') ? v.replace(/^.*(?=.{2}@)/, '****') : '****' + v.slice(-2));

const PAY_MINUTES = 30;        // the customer is asked to pay within this time
const CLAIM_HOURS = 24;        // "I have paid" is accepted this long after the order was made
const MAX_UTR_TRIES = 10;      // UTR entries allowed per order
const MAX_MAILS_PER_HOUR = 60; // cap on "payment to approve" emails, whatever happens

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rupees = (paise) => (paise % 100 ? (paise / 100).toFixed(2) : String(paise / 100));   // 5000 -> "50", 5050 -> "50.50"

// The upi:// link every UPI app understands (NPCI deep-link format).
function upiLink({ vpa = cfg().vpa, name = cfg().payee, amountPaise, code, note }) {
  const q = new URLSearchParams({ pa: vpa, pn: name, am: (amountPaise / 100).toFixed(2), cu: 'INR', tr: code, tn: (note || code).slice(0, 50) });
  return 'upi://pay?' + q.toString().replace(/\+/g, '%20');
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
  `);
  // claimed_utr / claimed_at: the customer pressed "I have paid" with this UTR. rejected_at / reject_note: an admin said no.
  const hCols = db.prepare('PRAGMA table_info(house_upi_orders)').all().map((c) => c.name);
  for (const [col, type] of [['claimed_utr', 'TEXT'], ['utr_tries', 'INTEGER NOT NULL DEFAULT 0'], ['claimed_at', 'TEXT'], ['rejected_at', 'TEXT'], ['reject_note', 'TEXT']]) {
    if (!hCols.includes(col)) db.exec(`ALTER TABLE house_upi_orders ADD COLUMN ${col} ${type}`);
  }

  const now = () => db.prepare("SELECT datetime('now') AS n").get().n;
  const getOrder = (code) => db.prepare(`SELECT o.*, h.link, h.vpa, h.claimed_utr, h.utr_tries, h.claimed_at, h.rejected_at, h.reject_note
    FROM payment_orders o JOIN house_upi_orders h ON h.code = o.code WHERE o.code = ?`).get(String(code || '').toUpperCase());
  const inReview = (o) => !o.paid_at && !!o.claimed_at && !o.rejected_at;
  const statusOf = (o) => (o.paid_at ? 'paid' : inReview(o) ? 'review' : o.rejected_at ? 'rejected' : o.expires_at < now() ? 'expired' : 'waiting');
  const utrUsed = (utr, exceptCode) => !!(db.prepare('SELECT 1 FROM payments WHERE utr = ?').get(utr)
    || db.prepare('SELECT 1 FROM house_upi_orders WHERE claimed_utr = ? AND code != ? AND rejected_at IS NULL').get(utr, exceptCode));

  // Email every super admin: a customer says they paid, please check and accept.
  let mailTimes = [];
  function tellAdmins(o, req) {
    const t = Date.now();
    mailTimes = mailTimes.filter((x) => t - x < 3600000);
    if (mailTimes.length >= MAX_MAILS_PER_HOUR) return console.warn('[houseupi] too many emails this hour: not emailing for', o.code);
    mailTimes.push(t);
    const u = db.prepare('SELECT name, email, phone FROM users WHERE id = ?').get(o.user_id) || {};
    const to = db.prepare("SELECT email FROM users WHERE role = 'superadmin'").all().map((r) => r.email).join(', ');
    if (!to) return;
    const what = d.planLabel(o.plan);
    const link = `${d.siteUrl(req)}/#/admin`;
    const rows = [['Amount', `₹${rupees(o.amount_paise)}`], ['UTR (UPI reference)', o.claimed_utr], ['Order', o.code], ['For', what],
      ['Customer', `${u.name || ''} <${u.email || ''}>`], ['Mobile', u.phone || '—']];
    const text = `A customer says they have paid. Check your bank account for this UTR and amount, then accept or reject it in the admin panel.\n\n`
      + rows.map(([k, v]) => `${k}: ${v}`).join('\n') + `\n\nAdmin panel > Approve payments: ${link}\n`;
    const html = `<div style="font-family:Arial,Helvetica,sans-serif;color:#0f172a;max-width:480px">
      <h2 style="margin:0 0 8px">Payment to approve: ₹${esc(rupees(o.amount_paise))}</h2>
      <p style="color:#475569;margin:0 0 14px">A customer says they have paid. Check your bank account for this UTR and amount, then accept or reject it.</p>
      <table cellpadding="6" style="border-collapse:collapse;font-size:15px">${rows.map(([k, v]) => `<tr><td style="color:#64748b">${esc(k)}</td><td><b>${esc(v)}</b></td></tr>`).join('')}</table>
      <p style="margin:18px 0 0"><a href="${esc(link)}" style="background:#4f46e5;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">Open Approve payments</a></p></div>`;
    sendMail({ to, subject: `Payment to approve: ₹${rupees(o.amount_paise)} · UTR ${o.claimed_utr} · ${o.code}`, text, html })
      .catch((e) => console.error('[houseupi] admin email failed:', e.message));
  }

  // Email the customer: the admin accepted the payment, the download is ready. (Admins do not accept at once,
  // so the customer has usually left the page by then.)
  function tellCustomer(o, req) {
    const u = db.prepare('SELECT name, email FROM users WHERE id = ?').get(o.user_id);
    if (!u || !u.email) return;
    const title = o.resume_id ? (db.prepare('SELECT title FROM resumes WHERE id = ?').get(o.resume_id) || {}).title : '';
    const link = `${d.siteUrl(req)}/#/dashboard`;
    const what = o.plan === 'single'
      ? `Your resume${title ? ` "${title}"` : ''} is unlocked. You can download it now. Any changes you made while waiting are included.`
      : o.plan === 'pass15' ? `Your ${d.settings().passDays}-day pass is active from now. You can download your resumes now.`
      : o.plan === 'credits' ? `Your ${d.planLabel(o.plan)} have been added to your account.`
      : `Your ${d.planLabel(o.plan).toLowerCase()} is active from now: unlimited career tools, premium templates and downloads.`;
    const tools = o.plan !== 'single' && o.plan !== 'pass15';     // credits or membership: nothing to download
    const text = `Hi ${u.name},\n\nWe have received your payment of ₹${rupees(o.amount_paise)} (order ${o.code}).\n${what}\n\n${tools ? 'Open your account' : 'Download here'}: ${link}\n\nThank you!\n`;
    const html = `<div style="font-family:Arial,Helvetica,sans-serif;color:#0f172a;max-width:480px">
      <h2 style="margin:0 0 8px">${tools ? 'Payment received. Thank you!' : 'Payment received. You can download now.'}</h2>
      <p style="margin:0 0 10px">Hi ${esc(u.name)},</p>
      <p style="color:#475569;margin:0 0 10px">We have received your payment of <b>₹${esc(rupees(o.amount_paise))}</b> (order ${esc(o.code)}).</p>
      <p style="color:#475569;margin:0 0 16px">${esc(what)}</p>
      <p style="margin:0"><a href="${esc(link)}" style="background:#4f46e5;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">${tools ? 'Open my account' : 'Download my resume'}</a></p></div>`;
    sendMail({ to: u.email, subject: tools ? `Payment received: ${d.planLabel(o.plan)} (${o.code})` : `Payment received: your resume is ready to download (${o.code})`, text, html })
      .catch((e) => console.error('[houseupi] customer email failed:', e.message));
  }

  // Create an order (same request and reply as the UPIGateway route, so the website needs no change).
  // Switched OFF in Settings: next() hands the request to the UPIGateway route (which says payments are off if it has no key).
  app.post('/api/pay/upi', d.auth, (req, res, next) => {
    const c = cfg();
    if (!c.on) return next();
    const plan = d.PLAN_IDS.includes(req.body.plan) ? req.body.plan : null;
    if (!plan) return res.status(400).json({ error: 'Choose a plan.' });
    if (!d.planOnSale(plan)) return res.status(400).json({ error: d.PLAN_OFF });
    const mobile = String(req.body.mobile || '').replace(/\D/g, '').replace(/^(?:91|0)(?=\d{10}$)/, '');
    if (!/^[6-9]\d{9}$/.test(mobile)) return res.status(400).json({ error: 'Enter your 10-digit mobile number.' });   // mandatory
    db.prepare('UPDATE users SET phone = ? WHERE id = ?').run(mobile, req.user.id);
    let resumeId = null, title = '', r = null, tplLvl = null;
    if (plan === 'single') {
      r = db.prepare('SELECT * FROM resumes WHERE id = ? AND user_id = ?').get(req.body.resumeId, req.user.id);
      if (!r) return res.status(400).json({ error: 'Resume not found.' });
      if (d.resumeAccess(r, req.user).paidVersion) return res.status(400).json({ error: 'This resume is already unlocked.' });
      if (d.premiumLocked(r, req.user)) return res.status(400).json({ error: d.PREMIUM_ONLY });
      resumeId = r.id; title = r.title; tplLvl = d.tplLevel(r.template);
    }
    const st = d.settings();
    // Exactly the price set in Settings for this template's level (or the difference after switching up).
    const amount = d.planAmount(plan, st, r, req.user) * 100;
    const reply = (code, link) => res.json({ code, amount: rupees(amount), paymentUrl: `${d.siteUrl(req)}/upi/pay/${code}`, upiLink: link, title });
    // Pressing Pay again reuses the customer's open order for the same thing (still in time, or waiting for an admin),
    // so one customer never has two orders waiting.
    const same = db.prepare(`SELECT o.code, h.link, h.claimed_at, h.rejected_at FROM payment_orders o JOIN house_upi_orders h ON h.code = o.code
      WHERE o.user_id = ? AND o.plan = ? AND o.resume_id IS ? AND o.amount_paise = ? AND o.tpl_level IS ? AND o.paid_at IS NULL
        AND (o.expires_at > datetime('now') OR (h.claimed_at IS NOT NULL AND h.rejected_at IS NULL))
        AND (h.vpa = ? OR h.claimed_at IS NOT NULL)
      ORDER BY o.created_at DESC LIMIT 1`).get(req.user.id, plan, resumeId, amount, tplLvl, c.vpa);
    if (same) {
      if (!same.claimed_at || same.rejected_at) db.prepare("UPDATE payment_orders SET expires_at = datetime('now', ?) WHERE code = ?").run(`+${PAY_MINUTES} minutes`, same.code);
      return reply(same.code, same.link);
    }
    let code;
    do { code = 'MIOR-' + d.randCode(6); } while (db.prepare('SELECT 1 FROM payment_orders WHERE code = ?').get(code));
    const note = plan === 'single' ? `Resume ${code}` : plan === 'pass15' ? `Pass ${code}` : `OWNOVA ${code}`;
    const link = upiLink({ vpa: c.vpa, name: c.payee, amountPaise: amount, code, note });
    db.prepare(`INSERT INTO payment_orders (code, user_id, plan, resume_id, amount_paise, expires_at, tpl_level)
      VALUES (?, ?, ?, ?, ?, datetime('now', ?), ?)`).run(code, req.user.id, plan, resumeId, amount, `+${PAY_MINUTES} minutes`, tplLvl);
    db.prepare('INSERT INTO house_upi_orders (code, vpa, link) VALUES (?, ?, ?)').run(code, c.vpa, link);
    reply(code, link);
  });

  // The payment page (QR code on a computer, "Open UPI app" on a phone). Knowing the random order code is enough to view it.
  app.get('/upi/pay/:code', async (req, res) => {
    const o = getOrder(req.params.code);
    res.set({ 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store' });
    if (!o) return res.status(404).send(page('Order not found', '<p>This payment link is not valid.</p>'));
    if (o.paid_at) return res.redirect(`/pay/done?client_txn_id=${o.code}`);
    const qr = await QRCode.toDataURL(o.link, { margin: 1, width: 260 });
    res.send(page(`Pay ₹${rupees(o.amount_paise)}`, `
      <p class="muted">Order <b>${esc(o.code)}</b> · to <b>${esc(cfg().payee)}</b></p>
      <div class="amt">₹${rupees(o.amount_paise)}</div>
      <div id="payPart">
        <p class="step"><b>1.</b> Pay ₹${rupees(o.amount_paise)} with any UPI app.</p>
        <img class="qr" src="${qr}" alt="UPI QR code for ₹${rupees(o.amount_paise)}">
        <p class="muted center">Scan with Google Pay, PhonePe, Paytm, BHIM or any UPI app.</p>
        <a class="btn ghost" href="${esc(o.link)}">Open UPI app</a>
        <p class="step"><b>2.</b> Enter your Transaction No.</p>
        <div class="note" id="utrNote"><b>After payment, enter the Transaction No. (UTR) in the field below.</b> The <b>I have paid</b> button switches on once you enter 8 to 12 digits. You will find this number in your UPI app, under this payment.</div>
        <label class="lbl" for="utr">UTR / Transaction No. (8 to 12 digits) <span class="req">*</span></label>
        <div class="utr-row"><input id="utr" inputmode="numeric" pattern="[0-9]{8,12}" minlength="8" maxlength="12" placeholder="8 to 12 digits" autocomplete="off" required aria-required="true"><button class="btn" id="utrBtn" type="button" disabled>I have paid</button></div>
        <div id="utrMsg" class="msg">Required. Enter 8 to 12 digits to switch on the I have paid button.</div>
      </div>
      <div id="reviewPart" hidden>
        <div class="wait"><span class="dot"></span> <b>We are checking your payment.</b></div>
        <p class="muted center">UTR <b id="utrShown"></b>. Your download unlocks as soon as we confirm it. You can keep this page open or close it and come back later.</p>
        <p class="center"><a href="#" id="utrChange">Entered the wrong UTR?</a></p>
      </div>
      <script nonce="${res.locals.nonce || ''}">
        const payPart = document.getElementById('payPart'), reviewPart = document.getElementById('reviewPart'), msg = document.getElementById('utrMsg');
        let editing = false;
        function show(r) {
          if (r.status === 'paid') return location.replace('/pay/done?client_txn_id=${o.code}');
          const review = r.status === 'review' && !editing;
          payPart.hidden = review; reviewPart.hidden = !review;
          if (review) document.getElementById('utrShown').textContent = r.utr || '';
          if (r.status === 'rejected' && !msg.dataset.typed) { msg.className = 'msg bad'; msg.textContent = 'We could not confirm this payment' + (r.note ? ': ' + r.note : '.') + ' Check the UTR in your UPI app and enter it again, or contact support.'; }
        }
        async function tick() {
          try { show(await (await fetch(location.pathname + '/status', { cache: 'no-store' })).json()); } catch {}
          setTimeout(tick, 4000);
        }
        document.getElementById('utrChange').onclick = (e) => { e.preventDefault(); editing = true; payPart.hidden = false; reviewPart.hidden = true; document.getElementById('utr').focus(); };
        // The UTR is mandatory: "I have paid" stays switched off until 8 to 12 digits are in.
        const utrIn = document.getElementById('utr'), utrBtn = document.getElementById('utrBtn');
        utrIn.oninput = () => {
          const d = utrIn.value.replace(/\\D/g, '').slice(0, 12);
          if (d !== utrIn.value) utrIn.value = d;
          utrBtn.disabled = d.length < 8;
          msg.dataset.typed = '1'; msg.className = 'msg';
          msg.textContent = d.length >= 8 ? d.length + ' digits entered. Check the number, then press I have paid.' : 'Required. ' + d.length + ' digits entered. The I have paid button switches on at 8 (maximum 12).';
          if (d.length >= 8) msg.className = 'msg good';
        };
        utrBtn.onclick = async () => {
          const utr = utrIn.value.replace(/\\D/g, '');
          msg.dataset.typed = '1'; msg.className = 'msg bad';
          if (utr.length < 8 || utr.length > 12) { msg.textContent = 'Enter 8 to 12 digits. You will find the number in your UPI app under this payment.'; return; }
          msg.className = 'msg'; msg.textContent = 'Sending…';
          try {
            const res = await fetch(location.pathname + '/paid', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ utr }) });
            const r = await res.json();
            if (r.error) { msg.className = 'msg bad'; msg.textContent = r.error; return; }
            msg.textContent = ''; editing = false; show(r);
          } catch { msg.className = 'msg bad'; msg.textContent = 'Could not send. Please try again.'; }
        };
        show(${JSON.stringify({ status: statusOf(o), utr: inReview(o) ? o.claimed_utr : null, note: o.rejected_at ? o.reject_note : null }).replace(/</g, '\\u003c')});
        tick();
      </script>`));
  });
  app.get('/upi/pay/:code/status', (req, res) => {
    const o = getOrder(req.params.code);
    if (!o) return res.status(404).json({ error: 'Order not found.' });
    const status = statusOf(o);
    res.set('Cache-Control', 'no-store').json({ status, ...(status === 'review' && { utr: o.claimed_utr }), ...(status === 'rejected' && { note: o.reject_note || '' }) });
  });

  // "I have paid": the customer gives the UTR / Transaction No. (8 to 12 digits) from their UPI app. Nothing unlocks here:
  // the order goes to the admins (email + "Approve payments"), who check the bank account and accept or reject.
  const sec = require('./security');
  const limitPaid = sec.rateLimit({ windowMs: 15 * 60000, max: 20, message: 'Too many tries. Please wait 15 minutes.' });
  app.post('/upi/pay/:code/paid', limitPaid, (req, res) => {
    const o = getOrder(req.params.code);
    if (!o) return res.status(404).json({ error: 'Order not found.' });
    if (o.paid_at) return res.json({ status: 'paid' });
    const utr = String(req.body?.utr || '').replace(/\D/g, '');
    if (!/^\d{8,12}$/.test(utr)) return res.status(400).json({ error: 'The UTR / Transaction No. has 8 to 12 digits.' });
    if (o.created_at < db.prepare("SELECT datetime('now', ?) AS t").get(`-${CLAIM_HOURS} hours`).t) return res.status(400).json({ error: 'This order is too old. Please start the payment again, or contact support if you already paid.' });
    if (inReview(o) && o.claimed_utr === utr) return res.json({ status: 'review', utr });
    if (o.utr_tries >= MAX_UTR_TRIES) return res.status(429).json({ error: 'Too many tries. Please contact support with your UTR.' });
    if (utrUsed(utr, o.code)) return res.status(400).json({ error: 'This UTR is already used for another payment. Check the number in your UPI app.' });
    const wasInReview = inReview(o);
    db.prepare("UPDATE house_upi_orders SET utr_tries = utr_tries + 1, claimed_utr = ?, claimed_at = datetime('now'), rejected_at = NULL, reject_note = NULL WHERE code = ?").run(utr, o.code);
    if (!wasInReview) tellAdmins({ ...o, claimed_utr: utr }, req);      // a corrected UTR while waiting does not email again
    res.json({ status: 'review', utr });
  });

  // Admin: orders waiting for a yes or no. view=review (default): the customer pressed "I have paid".
  // view=all: every unpaid in-house order of the last 7 days (to accept one whose customer never entered a UTR). view=count: just the number.
  const REVIEW = 'o.paid_at IS NULL AND h.claimed_at IS NOT NULL AND h.rejected_at IS NULL';
  app.get('/api/admin/upi-orders', d.auth, d.adminOnly, (req, res) => {
    const review = db.prepare(`SELECT COUNT(*) AS c FROM payment_orders o JOIN house_upi_orders h ON h.code = o.code WHERE ${REVIEW}`).get().c;
    if (req.query.view === 'count') return res.json({ review });
    const where = req.query.view === 'all' ? "o.paid_at IS NULL AND o.created_at > datetime('now', '-7 days')" : REVIEW;
    const rows = db.prepare(`SELECT o.code, o.plan, o.amount_paise, o.created_at, o.expires_at, r.title AS resume_title, u.name, u.email, u.phone,
        h.claimed_utr, h.claimed_at, h.rejected_at, h.reject_note
      FROM payment_orders o JOIN house_upi_orders h ON h.code = o.code JOIN users u ON u.id = o.user_id LEFT JOIN resumes r ON r.id = o.resume_id
      WHERE ${where} ORDER BY (h.claimed_at IS NULL OR h.rejected_at IS NOT NULL), COALESCE(h.claimed_at, o.created_at) DESC LIMIT 300`).all();
    res.json({ rows, review });
  });

  // Admin: the money is in the bank account, so unlock the order.
  app.post('/api/admin/upi-orders/:code/accept', d.auth, d.adminOnly, (req, res) => {
    const o = getOrder(req.params.code);
    if (!o) return res.status(404).json({ error: 'Order not found.' });
    if (o.paid_at) return res.status(400).json({ error: `Order ${o.code} is already paid.` });
    const typed = String(req.body?.utr || '').replace(/\D/g, '');
    if (typed && !/^\d{8,12}$/.test(typed)) return res.status(400).json({ error: 'The UTR / Transaction No. has 8 to 12 digits.' });
    const utr = typed || o.claimed_utr || o.code;
    const who = String(req.user.name || req.user.email).slice(0, 60);
    const r = d.confirmOrder(o, utr, `Paid by UPI, accepted by ${who}`);
    if (r === 'utr-used') return res.status(400).json({ error: `UTR ${utr} is already on another payment.` });
    db.prepare('UPDATE house_upi_orders SET claimed_utr = ?, rejected_at = NULL, reject_note = NULL WHERE code = ?').run(utr === o.code ? o.claimed_utr : utr, o.code);
    if (r !== 'duplicate') tellCustomer(o, req);
    res.json({ ok: true, code: o.code });
  });

  // Admin: no such money in the bank account. The customer sees the reason and can enter the UTR again.
  app.post('/api/admin/upi-orders/:code/reject', d.auth, d.adminOnly, (req, res) => {
    const o = getOrder(req.params.code);
    if (!o) return res.status(404).json({ error: 'Order not found.' });
    if (o.paid_at) return res.status(400).json({ error: `Order ${o.code} is already paid.` });
    const reason = String(req.body?.reason || '').trim().slice(0, 200);
    db.prepare("UPDATE house_upi_orders SET rejected_at = datetime('now'), reject_note = ? WHERE code = ?").run(reason || null, o.code);
    res.json({ ok: true });
  });

  const c = cfg();
  console.log(c.on ? `[houseupi] in-house UPI is ON: payments go to ${masked(c.vpa)}, approved by an admin.` : '[houseupi] in-house UPI is OFF (switch it ON in Admin > Settings).');
}

function page(title, body) {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · ${esc(cfg().payee)}</title><style>
body{font:16px system-ui,sans-serif;background:#f1f5f9;margin:0;padding:16px;color:#0f172a}
.card{max-width:420px;margin:20px auto;background:#fff;border-radius:14px;padding:24px;box-shadow:0 10px 30px #0f172a1a}
h2{margin:0 0 6px}.amt{font-size:36px;font-weight:700;margin:6px 0}.muted{color:#64748b}.center{text-align:center}
.warn{background:#fef3c7;color:#78350f;border-radius:8px;padding:8px 10px;font-size:14px}
.qr{display:block;margin:14px auto 4px;width:240px;height:240px;image-rendering:pixelated}
.btn{display:block;width:100%;padding:12px;border:0;border-radius:10px;background:#4f46e5;color:#fff;font-size:16px;margin-top:10px;cursor:pointer;text-align:center;text-decoration:none;box-sizing:border-box}
.wait{display:flex;gap:8px;align-items:center;justify-content:center;margin-top:16px;color:#475569;font-size:14px}
.dot{width:9px;height:9px;border-radius:50%;background:#f59e0b;animation:p 1.2s infinite}@keyframes p{50%{opacity:.25}}
.btn.ghost{background:#eef2ff;color:#4338ca}.btn:disabled{background:#cbd5e1;color:#64748b;cursor:not-allowed}.lbl{display:block;font-size:14px;font-weight:600;margin:10px 0 6px}.req{color:#dc2626}.step{margin:16px 0 6px}.msg{font-size:14px;color:#475569;margin-top:8px;min-height:18px}.msg.bad{color:#b91c1c}.msg.good{color:#15803d;font-weight:600}.note{background:#fef3c7;border:1px solid #fcd34d;color:#78350f;border-radius:10px;padding:10px 12px;font-size:14px;line-height:1.45;margin:6px 0 10px}
[hidden]{display:none!important}
.utr-row{display:flex;gap:8px}.utr-row input{flex:1;min-width:0;box-sizing:border-box;padding:9px;font-size:16px;border:1px solid #cbd5e1;border-radius:8px}.utr-row .btn{width:auto;margin:0;padding:9px 16px;white-space:nowrap}</style></head><body><div class="card"><h2>${esc(title)}</h2>${body}</div></body></html>`;
}

module.exports = { ENV, cfg, configure, isVpa, masked, mount, upiLink, rupees, esc, page };
