/**
 * Tests for src/core/Fields.gs's pure helpers (system-column filtering
 * and the case-insensitive value lookup). getAvailableFields_ itself
 * touches a live Sheet object, so it's exercised manually against a real
 * deployment instead - see docs/SETUP_BOUND.md.
 */
const assert = require('assert');
const { isSystemColumn_, buildFieldValueLookup_, isSystemColumnFor_, SYSTEM_COLUMNS_ } = require('../src/certify/Fields.gs');

module.exports = function run() {
  SYSTEM_COLUMNS_.forEach((c) => {
    assert.ok(isSystemColumn_(c), '"' + c + '" should be a system column');
    assert.ok(isSystemColumn_(c.toLowerCase()), 'system-column check should be case-insensitive');
  });

  // Per-certificate checkbox columns are reserved, whatever the type id
  ['certify.participation', 'Certify.Talk', ' certify.volunteer '].forEach((c) => {
    assert.ok(isSystemColumn_(c), '"' + c + '" should be a system column');
  });
  assert.ok(!isSystemColumn_('Certification'), 'Certification is ordinary data, not a Certify column');

  ['Name', 'Designation', 'CertificateNumber', 'HoursCompleted', 'TeamName'].forEach((c) => {
    assert.ok(!isSystemColumn_(c), '"' + c + '" should NOT be treated as a system column');
  });

  const headerMap = { Name: 0, Email: 1, TeamName: 2 };
  const row = ['Asha Menon', 'asha@example.com', 'Mappers United'];
  const values = buildFieldValueLookup_(row, headerMap);
  assert.strictEqual(values['name'], 'Asha Menon');
  assert.strictEqual(values['teamname'], 'Mappers United');

  // ---- new-style reserved columns (per certificate type, not fixed) ----
  const cert = { emailColumn: 'Work Email' };
  assert.ok(isSystemColumnFor_('Work Email', cert), 'the mapped email column is reserved');
  assert.ok(isSystemColumnFor_('work email', cert), 'case-insensitive');
  assert.ok(isSystemColumnFor_('crtfy_volunteer', cert), 'any crtfy_ column is reserved');
  assert.ok(isSystemColumnFor_('crtfy_other-type', cert), 'even another type\'s crtfy_ column, if co-located');
  assert.ok(!isSystemColumnFor_('Name', cert), 'the mapped Name column stays an offered field');
  assert.ok(!isSystemColumnFor_('Full Name', { emailColumn: 'Email' }), 'an unrelated column stays offered');
  assert.ok(!isSystemColumnFor_('Email', { emailColumn: '' }), 'no mapping yet means nothing is reserved by it');

  console.log('  fields.test.js: ok');
};
