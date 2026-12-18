/**
 * Tests for src/certify/Fields.gs's pure helpers (system-column
 * filtering and the case-insensitive value lookup). getSheetHeadersFor_
 * itself touches a live Sheet object, so it's exercised manually against
 * a real deployment instead.
 */
const assert = require('assert');
const { isSystemColumnFor_, buildFieldValueLookup_ } = require('../src/certify/Fields.gs');

module.exports = function run() {
  const headerMap = { Name: 0, Email: 1, TeamName: 2 };
  const row = ['Asha Menon', 'asha@example.com', 'Mappers United'];
  const values = buildFieldValueLookup_(row, headerMap);
  assert.strictEqual(values['name'], 'Asha Menon');
  assert.strictEqual(values['teamname'], 'Mappers United');

  // ---- reserved columns, per certificate type (not a fixed global list) ----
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
