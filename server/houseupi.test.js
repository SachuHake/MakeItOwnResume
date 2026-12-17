// Tests for the in-house UPI parser and amount picking. Run: node --test server/
const test = require('node:test');
const assert = require('node:assert');
const { parseAlert, pickOrder, upiLink, rupees } = require('./houseupi');
const { BANKS, DEBIT, fill } = require('./houseupi-mock');

const v = { amt: '149.07', utr: '634512345678', vpa: 'tester@okaxis', date: '17-12-26', name: 'TEST CUSTOMER' };

for (const [bank, tpl] of Object.entries(BANKS)) {
  test(`reads a ${bank.toUpperCase()} credit SMS`, () => {
    const a = parseAlert(fill(tpl, v), 'makeitown@mockbank');
    assert.equal(a.credit, true);
    assert.equal(a.amountPaise, 14907);
    assert.equal(a.utr, '634512345678');
  });
}

test('a debit SMS is not a credit', () => {
  assert.equal(parseAlert(fill(DEBIT, v)).credit, false);
});

test('amounts with commas and no paise', () => {
  assert.equal(parseAlert('INR 1,499 credited to a/c XX12 UPI Ref 123456789012').amountPaise, 149900);
  assert.equal(parseAlert('Rs.50.5 received from a@ybl').amountPaise, 5050);
});

test('order code in the remark is found', () => {
  assert.equal(parseAlert('Rs 199.02 credited. Remark: mior-ab3cd4 UPI 111122223333').code, 'MIOR-AB3CD4');
});

test('the payee\'s own UPI ID is not taken as the payer', () => {
  assert.equal(parseAlert('Rs 5 credited to shop@okhdfc from buyer@ybl', 'shop@okhdfc').vpa, 'buyer@ybl');
});

const NOW = '2026-12-17 12:00:00';
const ord = (code, amount_paise, extra = {}) => ({ code, amount_paise, expires_at: '2026-12-17 12:20:00', claimed_utr: null, ...extra });

test('one order waiting for the amount: it is matched', () => {
  assert.equal(pickOrder([ord('A', 5000), ord('B', 19900)], 5000, '111111111111', NOW).order.code, 'A');
});

test('two orders waiting for the same amount: ask for the UTR', () => {
  assert.deepEqual(pickOrder([ord('A', 5000), ord('B', 5000)], 5000, '111111111111', NOW), { many: 2 });
});

test('the UTR a customer typed picks their order, even with others waiting', () => {
  assert.equal(pickOrder([ord('A', 5000), ord('B', 5000, { claimed_utr: '222222222222' })], 5000, '222222222222', NOW).order.code, 'B');
});

test('an order with a typed UTR does not take someone else\'s payment', () => {
  assert.equal(pickOrder([ord('A', 5000), ord('B', 5000, { claimed_utr: '222222222222' })], 5000, '333333333333', NOW).order.code, 'A');
});

test('an order past its pay time gives way to one still being paid', () => {
  assert.equal(pickOrder([ord('OLD', 5000, { expires_at: '2026-12-17 11:00:00' }), ord('NEW', 5000)], 5000, null, NOW).order.code, 'NEW');
});

test('no order for the amount', () => {
  assert.deepEqual(pickOrder([ord('A', 19900)], 5000, null, NOW), {});
});

test('amounts show without paise when whole', () => {
  assert.equal(rupees(5000), '50');
  assert.equal(rupees(19950), '199.50');
});

test('upiLink has the exact amount and order reference', () => {
  const u = new URL(upiLink({ vpa: 'a@b', name: 'My Shop', amountPaise: 14907, code: 'MIOR-X', note: 'Resume MIOR-X' }));
  assert.equal(u.protocol, 'upi:');
  assert.equal(u.searchParams.get('am'), '149.07');
  assert.equal(new URL(upiLink({ vpa: 'a@b', amountPaise: 5000, code: 'X' })).searchParams.get('am'), '50.00');
  assert.equal(u.searchParams.get('tr'), 'MIOR-X');
  assert.equal(u.searchParams.get('pn'), 'My Shop');
});
