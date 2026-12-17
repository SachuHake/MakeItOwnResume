// UPIGateway (upigateway.com): dynamic UPI QR payments paid straight into the owner's own UPI / bank account.
// The customer pays on UPIGateway's payment page (QR code on a computer, UPI app buttons on a phone).
// A payment is only ever trusted after our server asks UPIGateway's check_order_status API (the webhook is unsigned,
// so it is used only as a signal to check).
// UPIGATEWAY_MOCK=1: talk to the built-in mock (server/upigateway-mock.js) instead, for testing without money.
const LIVE = process.env.NODE_ENV === 'production' || process.env.FORCE_HTTPS === '1';
const MOCK = process.env.UPIGATEWAY_MOCK === '1' && !LIVE;     // never fake payments on a live site
if (process.env.UPIGATEWAY_MOCK === '1' && LIVE) console.error('[upigateway] UPIGATEWAY_MOCK=1 is IGNORED on a live site.');
const API = (MOCK ? `http://127.0.0.1:${process.env.PORT || 4000}/mock-upigateway/api` : process.env.UPIGATEWAY_API || 'https://api.ekqr.in/api').replace(/\/$/, '');

async function call(path, body) {
  const res = await fetch(`${API}/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.status !== true) {
    const err = new Error(data.msg || `UPIGateway error ${res.status}`);
    err.badKey = /key is invalid|unauthori[sz]ed/i.test(data.msg || '');
    throw err;
  }
  return data.data || {};
}

// Order date as UPIGateway wants it for check_order_status (DD-MM-YYYY, India time).
function txnDate(when = new Date()) {
  const [y, m, d] = when.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }).split('-');
  return `${d}-${m}-${y}`;
}

// Returns { order_id, payment_url, ... }. amount is whole rupees; mobile must be 10 digits; name 3-95 characters.
const createOrder = (key, { code, amountRupees, info, name, email, mobile, redirectUrl, udf1 }) =>
  call('create_order', {
    key, client_txn_id: code, amount: String(amountRupees), p_info: info.slice(0, 100),
    customer_name: name, customer_email: email, customer_mobile: mobile, redirect_url: redirectUrl,
    udf1: udf1 || '', udf2: '', udf3: '',
  });

// Returns { status: 'success' | 'failure' | 'created' | 'scanning' | ..., amount, upi_txn_id, customer_vpa, client_txn_id, ... }
const checkOrder = (key, code, date) => call('check_order_status', { key, client_txn_id: code, txn_date: date });

module.exports = { MOCK, createOrder, checkOrder, txnDate };
