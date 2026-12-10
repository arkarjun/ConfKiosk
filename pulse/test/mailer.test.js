const assert = require('assert');
require('./load.js');

module.exports = function run() {
  const cfg = configFromRows_([['EventName', 'SotM Kerala'], ['FormUrl', 'https://script.google.com/macros/s/abc/exec']]);

  // Default copy is valid and fills every token
  assert.deepStrictEqual(sendProblems_(cfg), []);
  const m = buildEmail_(cfg, { email: 'a@b.org', name: 'Asha' });
  assert.strictEqual(m.subject, 'Your feedback on SotM Kerala');
  assert.ok(m.body.startsWith('Hi Asha,'));
  assert.ok(m.body.includes('https://script.google.com/macros/s/abc/exec'));
  assert.ok(!/\{\{/.test(m.subject + m.body), 'no unfilled tokens');

  // No name → "there"
  assert.ok(buildEmail_(cfg, { email: 'a@b.org', name: '' }).body.startsWith('Hi there,'));

  // Problems block sending
  assert.strictEqual(sendProblems_(Object.assign({}, cfg, { FormUrl: '' })).length, 1);
  assert.strictEqual(sendProblems_(Object.assign({}, cfg, { FormUrl: 'http://insecure' })).length, 1);
  assert.strictEqual(sendProblems_(Object.assign({}, cfg, { EmailBody: 'no link here' })).length, 1);
  assert.strictEqual(sendProblems_(Object.assign({}, cfg, { EmailSubject: ' ' })).length, 1);

  // Batch planning skips "sent", retries errors, respects the limit
  const people = ['a', 'b', 'c', 'd'].map((x) => ({ email: x + '@x.org', name: '' }));
  const outbox = { 'a@x.org': 'sent', 'b@x.org': 'error: bounced' };
  let p = planBatch_(people, outbox, 2);
  assert.strictEqual(p.pending, 3);
  assert.deepStrictEqual(p.batch.map((x) => x.email), ['b@x.org', 'c@x.org']);
  p = planBatch_(people, outbox, 0);
  assert.strictEqual(p.batch.length, 0);
  assert.strictEqual(planBatch_(people, outbox, -5).batch.length, 0);

  console.log('  mailer.test.js: ok');
};
