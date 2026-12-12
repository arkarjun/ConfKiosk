/**
 * Tickets had no Node test suite before this port (unlike Certify and
 * Pulse). This covers the one clearly pure function - everything else
 * in src/tickets/ touches a live Sheet, MailApp or LockService.
 */
const assert = require('assert');
const { ticketsValidateAnswer_ } = require('../src/tickets/QuestionBank.gs');

module.exports = function run() {
  const q = (overrides) => Object.assign({ Label: 'Field', Required: false, ValidationRule: '' }, overrides);

  // Required
  assert.strictEqual(ticketsValidateAnswer_(q({ Required: true }), ''), 'Field is required.');
  assert.strictEqual(ticketsValidateAnswer_(q({ Required: true }), 'x'), null);
  assert.strictEqual(ticketsValidateAnswer_(q({ Required: false }), ''), null);

  // email
  assert.ok(ticketsValidateAnswer_(q({ ValidationRule: 'email' }), 'not-an-email'));
  assert.strictEqual(ticketsValidateAnswer_(q({ ValidationRule: 'email' }), 'a@b.org'), null);

  // digits:N
  assert.ok(ticketsValidateAnswer_(q({ ValidationRule: 'digits:10' }), '12345'));
  assert.strictEqual(ticketsValidateAnswer_(q({ ValidationRule: 'digits:10' }), '1234567890'), null);

  // numeric
  assert.ok(ticketsValidateAnswer_(q({ ValidationRule: 'numeric' }), '12a'));
  assert.strictEqual(ticketsValidateAnswer_(q({ ValidationRule: 'numeric' }), '42'), null);

  // url
  assert.ok(ticketsValidateAnswer_(q({ ValidationRule: 'url' }), 'not a url'));
  assert.strictEqual(ticketsValidateAnswer_(q({ ValidationRule: 'url' }), 'https://example.org'), null);

  console.log('  tickets-questionbank.test.js: ok');
};
