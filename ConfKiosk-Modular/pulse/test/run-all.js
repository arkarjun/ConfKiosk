#!/usr/bin/env node
/**
 * Derived by scripts/derive-modular.js from ConfKiosk-All-in-One - do not
 * hand-edit this list; it is regenerated on every derive.
 */
const path = require('path');
const tests = [
  "sheetstore.test.js",
  "config.test.js",
  "pulse-config.test.js",
  "pulse-questions.test.js",
  "pulse-responses.test.js",
  "pulse-attendees.test.js",
  "pulse-mailer.test.js"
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
