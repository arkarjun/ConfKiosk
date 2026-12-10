#!/usr/bin/env node
/**
 * Dependency-free test runner (same approach as certify). `npm test`.
 * Each test file exports a function that throws on failure.
 */
const path = require('path');
const tests = ['config.test.js', 'questions.test.js', 'responses.test.js', 'attendees.test.js', 'mailer.test.js', 'templates.test.js'];
let failed = 0;
console.log('Running tests:\n');
tests.forEach((file) => {
  try {
    require(path.join(__dirname, file))();
  } catch (err) {
    failed++;
    console.error('  ' + file + ': FAILED');
    console.error('    ' + err.message);
  }
});
console.log('');
if (failed) { console.error(failed + ' test file(s) failed.'); process.exit(1); }
console.log('All tests passed.');
