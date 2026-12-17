// Mock UPIGateway for testing payments without an account or real money. Turned on with UPIGATEWAY_MOCK=1 in .env.
// It copies the parts of UPIGateway this app uses:
//   POST /mock-upigateway/api/create_order          -> { status: true, data: { order_id, payment_url } }
//   POST /mock-upigateway/api/check_order_status    -> { status: true, data: { status, amount, upi_txn_id, ... } }
//   GET  /mock-upigateway/pay/:orderId              a fake payment page (Pay / Fail) that returns to redirect_url
// It also sends the webhook (form-encoded, like UPIGateway) to /api/upigateway/webhook after a payment.
// Data is kept in memory and is lost when the server restarts. Never turn this on for a live site.
const crypto = require('crypto');
const express = require('express');

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ok = (data) => ({ status: true, msg: 'success', data });
const bad = (msg) => ({ status: false, msg });

module.exports = function mockUpiGateway() {
  const orders = new Map();          // client_txn_id -> order
  const byId = new Map();            // order_id -> client_txn_id
  const r = express.Router();
  r.use(express.json({ limit: '64kb' }));
  r.use(express.urlencoded({ extended: false }));
  r.use((req, res, next) => { res.set('X-Robots-Tag', 'noindex'); next(); });

  r.post('/api/create_order', (req, res) => {
    const b = req.body || {};
    if (!b.client_txn_id) return res.json(bad('Client TxnID is required'));
    if (!b.amount) return res.json(bad('Amount is required'));
    const amount = Number(b.amount);
    if (!(amount >= 1 && amount <= 100000)) return res.json(bad('Amount must be between 1 and 1,00,000'));
    if (!b.customer_name || b.customer_name.length < 3 || b.customer_name.length > 95) return res.json(bad('Customer name must be between 3 and 95 characters'));
    if (!b.customer_mobile) return res.json(bad('Customer mobile number is required'));
    if (!b.key) return res.json(bad('Key is invalid'));
    if (orders.has(b.client_txn_id)) return res.json(bad('Client TxnID already exists'));
    const o = {
      id: crypto.randomInt(1e7, 9e7), client_txn_id: b.client_txn_id, amount, p_info: b.p_info, customer_name: b.customer_name,
      customer_email: b.customer_email, customer_mobile: b.customer_mobile, redirect_url: b.redirect_url, udf1: b.udf1 || '',
      status: 'created', upi_txn_id: '', customer_vpa: '', remark: '', createdAt: new Date().toISOString(),
    };
    orders.set(o.client_txn_id, o); byId.set(String(o.id), o.client_txn_id);
    let origin = '';
    try { origin = new URL(b.redirect_url).origin; } catch {}
    res.json(ok({ order_id: o.id, payment_url: `${origin}/mock-upigateway/pay/${o.id}` }));
  });

  r.post('/api/check_order_status', (req, res) => {
    const b = req.body || {};
    if (!b.key) return res.json(bad('Key is invalid'));
    const o = orders.get(String(b.client_txn_id || ''));
    if (!o) return res.json(bad('Record not found'));
    const { id, client_txn_id, amount, p_info, customer_name, customer_email, customer_mobile, udf1, status, upi_txn_id, customer_vpa, remark, createdAt } = o;
    res.json(ok({ id, client_txn_id, amount, p_info, customer_name, customer_email, customer_mobile, udf1, status, upi_txn_id, customer_vpa, remark, createdAt }));
  });

  const find = (req) => orders.get(byId.get(String(req.params.id)) || '');
  r.get('/pay/:id', (req, res) => {
    const o = find(req);
    if (!o) return res.status(404).send(page('Order not found', '<p>This mock order does not exist. The mock forgets orders when the server restarts.</p>'));
    if (o.status === 'success') return res.send(page('Already paid', `<p>This order is already paid.</p><p><a class="btn" href="${esc(back(o))}">Back to the site</a></p>`));
    res.send(page(`Pay ₹${o.amount}`, `
      <p class="muted">${esc(o.p_info)}</p><div class="amt">₹${o.amount}</div>
      <div class="qr">[ QR code: scan with any UPI app ]</div>
      <form method="post" action="/mock-upigateway/pay/${o.id}">
        <label>Paying from <input name="vpa" value="tester@okaxis" style="padding:6px;margin-left:6px"></label>
        <button class="btn" name="outcome" value="success">Pay successfully</button>
        <button class="btn fail" name="outcome" value="failure">Fail payment</button>
      </form>`));
  });
  r.post('/pay/:id', async (req, res) => {
    const o = find(req);
    if (!o) return res.status(404).send(page('Order not found', '<p>This mock order does not exist.</p>'));
    if (o.status !== 'success') {
      o.status = req.body.outcome === 'success' ? 'success' : 'failure';
      o.customer_vpa = String(req.body.vpa || 'tester@okaxis').slice(0, 60);
      o.upi_txn_id = o.status === 'success' ? String(100000000000 + crypto.randomInt(899999999999)) : '';   // fake bank UTR
      o.remark = o.status === 'success' ? 'Transaction successful' : 'Transaction failed';
      // Webhook, like UPIGateway (form-encoded, not signed). Fire and forget.
      fetch(`http://127.0.0.1:${process.env.PORT || 4000}/api/upigateway/webhook`, {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ id: String(o.id), client_txn_id: o.client_txn_id, amount: String(o.amount), status: o.status, upi_txn_id: o.upi_txn_id, customer_vpa: o.customer_vpa }),
      }).catch(() => {});
    }
    res.redirect(back(o));
  });

  console.log('[upigateway] MOCK MODE is on: payments are fake and no money moves. Remove UPIGATEWAY_MOCK from .env before going live.');
  return r;
};

// UPIGateway sends the customer back to redirect_url with client_txn_id and txn_id added.
function back(o) {
  const u = o.redirect_url || '/';
  return `${u}${u.includes('?') ? '&' : '?'}${new URLSearchParams({ client_txn_id: o.client_txn_id, txn_id: String(o.id) })}`;
}

function page(title, body) {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · Mock UPIGateway</title><style>
body{font:16px system-ui,sans-serif;background:#f1f5f9;margin:0;padding:24px;color:#0f172a}
.card{max-width:420px;margin:30px auto;background:#fff;border-radius:14px;padding:24px;box-shadow:0 10px 30px #0f172a1a}
.tag{background:#fef3c7;color:#92400e;font-size:13px;padding:6px 10px;border-radius:8px;display:inline-block;margin-bottom:12px}
.amt{font-size:34px;font-weight:700;margin:8px 0 14px}.muted{color:#64748b}
.qr{border:2px dashed #cbd5e1;border-radius:12px;padding:40px 10px;text-align:center;color:#64748b;margin-bottom:16px}
label{display:block;margin-bottom:10px}
.btn{display:block;width:100%;padding:12px;border:0;border-radius:10px;background:#16a34a;color:#fff;font-size:16px;margin-top:10px;cursor:pointer;text-align:center;text-decoration:none;box-sizing:border-box}
.btn.fail{background:#e11d48}</style></head><body><div class="card"><div class="tag">TEST MODE: mock UPIGateway, no real money</div>
<h2>${esc(title)}</h2>${body}</div></body></html>`;
}
