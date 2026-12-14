#!/usr/bin/env node
/**
 * Dependency-free test runner (same approach as certify/pulse). `npm test`.
 * Each test file exports a function that throws on failure.
 */
const path = require('path');
const tests = [
  // kernel
  'sheetstore.test.js', 'config.test.js',
  // certify (ported; cert-types/codes/fields are unchanged from certify/test,
  // email-template now tests the kernel's shared fillTemplate_ instead of a
  // module-local copy - see src/certify/Email.gs's comment)
  'codes.test.js', 'email-template.test.js', 'fields.test.js', 'cert-types.test.js',
  // pulse (ported; attendees/questions/responses are unchanged logic from
  // pulse/test, config/mailer were adapted for the renamed, kernel-backed
  // PulseConfig.gs/Mailer.gs - see docs/pulse.md)
  'pulse-config.test.js', 'pulse-questions.test.js', 'pulse-responses.test.js',
  'pulse-attendees.test.js', 'pulse-mailer.test.js',
  // tickets (new: Tickets never had Node tests before this port)
  'tickets-questionbank.test.js', 'tickets-checkin-dates.test.js', 'tickets-payment-qr.test.js'
];
let failed = 0;
console.log('Running tests:\n');
tests.forEach((file) => {
  try {
    require(path.join(__dirname, file))();
    console.log('  ' + file + ': passed');
  } catch (err) {
    failed++;
    console.error('  ' + file + ': FAILED');
    console.error('    ' + err.message);
  }
});
console.log('');
if (failed) { console.error(failed + ' test file(s) failed.'); process.exit(1); }
console.log('All tests passed.');
