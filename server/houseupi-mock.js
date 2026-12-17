// Mock bank + phone for testing the in-house UPI without money. Turned on with HOUSE_UPI_MOCK=1 in .env.
//
//   On the payment page (/upi/pay/:code) a yellow "Test mode" box pretends to be the customer's UPI app:
//   choose what happens (exact amount, wrong amount, debit SMS, alert never arrives...), the bank and a delay.
//   The mock then writes the bank's credit SMS and POSTs it to /api/upi/alert, exactly like an SMS forwarder app.
//
//   GET  /mock-bank/sms         the "phone inbox": every SMS sent and what the server did with it,
//                               plus a box to paste any SMS (e.g. a real one from your bank) and test the parser.
//   POST /mock-bank/pay         simulate a payment for an order (used by the test-mode box)
//   POST /mock-bank/send        send any SMS text to the alert endpoint
//
// Never turn this on for a live site.
const crypto = require('crypto');
const express = require('express');

const utr = () => String(300000000000 + crypto.randomInt(699999999999));
const ddmmyy = () => new Date().toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata', day: '2-digit', month: '2-digit', year: '2-digit' }).replace(/\//g, '-');

// Credit SMS in the styles Indian banks send. {amt} {utr} {vpa} {date}
const BANKS = {
  hdfc: 'Money Received - INR {amt} in your A/c XX4821 on {date} by VPA {vpa} (UPI Ref No {utr}). Avl Bal INR 18,240.50 -HDFC Bank',
  sbi: 'Dear SBI UPI User, ur A/cX4821 credited by Rs{amt} on {date} by (Ref no {utr}) -SBI',
  icici: 'Dear Customer, Acct XX821 is credited with Rs {amt} on {date} from {vpa}. UPI:{utr}-ICICI Bank.',
  axis: 'INR {amt} credited to A/c no. XX4821 on {date} IST. Info- UPI/P2A/{utr}/{name}. Avl Bal-INR 18,240.50 - Axis Bank',
  kotak: 'Received Rs.{amt} in your Kotak Bank a/c X4821 from {vpa} on {date}. UPI Ref: {utr}.',
};
const DEBIT = 'Rs.{amt} debited from A/c XX4821 on {date} and credited to {vpa} (UPI Ref No {utr}). Not you? Call 18002586161 -HDFC Bank';

const fill = (tpl, v) => tpl.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? '');
const port = () => process.env.PORT || 4000;
const log = [];   // phone inbox, in memory (lost on restart)
const paid = new Map();   // order code -> what the customer's (mock) UPI app shows after paying: { amt, utr }

async function deliver(text, from = 'MOCKBK') {
  const entry = { at: new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' }), from, text, result: null };
  log.unshift(entry); log.length = Math.min(log.length, 100);
  const { SECRET } = require('./houseupi');
  try {
    const r = await fetch(`http://127.0.0.1:${port()}/api/upi/alert`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Alert-Secret': SECRET },
      body: JSON.stringify({ from, text }), signal: AbortSignal.timeout(10000),
    });
    entry.result = await r.json();
  } catch (e) { entry.result = { status: 'error', note: e.message }; }
  return entry;
}

function router({ getOrder }) {
  const r = express.Router();
  r.use(express.urlencoded({ extended: false }));
  r.use((req, res, next) => { res.set('X-Robots-Tag', 'noindex'); next(); });

  r.post('/pay', (req, res) => {
    const o = getOrder(req.body.code);
    if (!o) return res.status(404).send('Order not found');
    const outcome = String(req.body.outcome || 'exact');
    const bank = BANKS[req.body.bank] ? req.body.bank : 'hdfc';
    const delay = Math.min(60, Math.max(0, Number(req.body.delay) || 0));
    const vpa = String(req.body.vpa || 'tester@okaxis').slice(0, 60);
    const ref = utr();
    let paise = o.amount_paise;
    if (outcome === 'less') paise -= 100;
    const v = { amt: (paise / 100).toFixed(2), utr: ref, vpa, date: ddmmyy(), name: 'TEST CUSTOMER' };
    const text = fill(outcome === 'debit' ? DEBIT : BANKS[bank], v);
    if (outcome !== 'debit') paid.set(o.code, { amt: v.amt, utr: ref });
    if (outcome !== 'noalert') {
      setTimeout(async () => {
        await deliver(text, bank.toUpperCase());
        if (outcome === 'twice') setTimeout(() => deliver(text, bank.toUpperCase()), 1500);   // forwarder sends it again
      }, delay * 1000);
    } else {
      log.unshift({ at: new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' }), from: '-', text: `(paid ₹${v.amt} for ${o.code}, but the bank SMS never arrived)`, result: { status: 'not sent' } });
    }
    res.redirect(`/upi/pay/${o.code}`);
  });

  r.post('/send', async (req, res) => {
    const text = String(req.body.text || '').trim();
    if (text) await deliver(text.slice(0, 2000), 'PASTED');
    res.redirect('/mock-bank/sms');
  });

  r.get('/sms', (req, res) => {
    const { page, esc } = require('./houseupi');
    const colour = { matched: '#16a34a', duplicate: '#f59e0b', ignored: '#64748b', unmatched: '#e11d48', unreadable: '#e11d48' };
    res.set('Cache-Control', 'no-store').send(page('Mock phone: bank SMS', `
      <p class="muted">Every SMS the mock bank sent to <code>/api/upi/alert</code>, newest first. Refresh to update.</p>
      <form method="post" action="/mock-bank/send" class="mock">
        <h3>Paste any SMS to test the parser</h3>
        <textarea name="text" rows="4" style="width:100%;box-sizing:border-box" placeholder="e.g. a real credit SMS from your bank"></textarea>
        <button class="btn">Send to the server</button>
      </form>
      ${log.map((e) => `<div style="border-top:1px solid #e2e8f0;padding:10px 0;font-size:14px">
        <div class="muted">${esc(e.at)} · ${esc(e.from)}</div><div style="margin:4px 0">${esc(e.text)}</div>
        <b style="color:${colour[e.result?.status] || '#334155'}">${esc(e.result?.status || 'pending')}</b>
        ${e.result?.code ? ` · ${esc(e.result.code)}` : ''}${e.result?.note ? ` · ${esc(e.result.note)}` : ''}
        ${e.result?.parsed ? `<div class="muted">read: ${e.result.parsed.credit ? 'credit' : 'not credit'}, ₹${e.result.parsed.amountPaise == null ? '?' : (e.result.parsed.amountPaise / 100).toFixed(2)}, UTR ${esc(e.result.parsed.utr || '?')}, from ${esc(e.result.parsed.vpa || '?')}</div>` : ''}
      </div>`).join('') || '<p class="muted">No SMS yet.</p>'}`));
  });

  console.log('[houseupi] MOCK MODE is on: fake bank SMS at /mock-bank/sms. Remove HOUSE_UPI_MOCK from .env before going live.');
  return r;
}

// The test-mode box shown on the payment page.
function panel(o) {
  const opt = (v, t) => `<option value="${v}">${t}</option>`;
  const last = paid.get(o.code);
  return `${last ? `<div class="mock" id="mockPaid" style="background:#ecfdf5;border-color:#16a34a"><b>Mock UPI app:</b> you paid ₹${last.amt}.
      UPI reference (UTR): <b id="mockUtr">${last.utr}</b></div>` : ''}
  <form class="mock" method="post" action="/mock-bank/pay">
    <h3>TEST MODE · pretend to pay from a UPI app</h3>
    <input type="hidden" name="code" value="${o.code}">
    <label>What happens <select name="outcome">
      ${opt('exact', 'Pay the amount shown')}${opt('less', 'Pay ₹1 less (wrong amount)')}
      ${opt('twice', 'Pay, SMS forwarded twice')}${opt('debit', 'A debit SMS arrives instead')}${opt('noalert', 'Pay, but the SMS never arrives')}</select></label>
    <label>Bank SMS format <select name="bank">${Object.keys(BANKS).map((b) => opt(b, b.toUpperCase())).join('')}</select></label>
    <label>SMS delay (seconds) <input name="delay" type="number" min="0" max="60" value="3" style="width:70px"></label>
    <label>Paying from <input name="vpa" value="tester@okaxis"></label>
    <button class="btn">Pay (mock)</button>
    <p class="muted" style="font-size:13px;margin:8px 0 0">See what the server did with each SMS: <a href="/mock-bank/sms" target="_blank">mock phone inbox</a></p>
  </form>`;
}

module.exports = { router, panel, BANKS, DEBIT, fill };
