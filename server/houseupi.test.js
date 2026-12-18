// Unit tests for the in-house UPI helpers. Run: node --test server/houseupi.test.js
const test = require('node:test');
const assert = require('node:assert');
const { upiLink, rupees } = require('./houseupi');

test('rupees: whole rupees have no decimals', () => {
  assert.strictEqual(rupees(5000), '50');
  assert.strictEqual(rupees(19900), '199');
  assert.strictEqual(rupees(5050), '50.50');
});

test('upiLink: the amount is exactly the price, with two decimals', () => {
  const link = upiLink({ vpa: 'shop@bank', name: 'Resume Maker', amountPaise: 2900, code: 'MIOR-ABC123', note: 'Resume MIOR-ABC123' });
  const q = new URL(link.replace('upi://pay', 'http://x/')).searchParams;
  assert.strictEqual(q.get('pa'), 'shop@bank');
  assert.strictEqual(q.get('pn'), 'Resume Maker');
  assert.strictEqual(q.get('am'), '29.00');
  assert.strictEqual(q.get('cu'), 'INR');
  assert.strictEqual(q.get('tr'), 'MIOR-ABC123');
  assert.ok(!link.includes('+'), 'spaces are %20, not +');
});
