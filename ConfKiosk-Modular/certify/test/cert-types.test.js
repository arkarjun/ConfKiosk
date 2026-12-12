/**
 * Tests for src/core/CertTypes.gs: certificate ids, Config keys, the
 * per-type settings and the Participants flag columns. All pure logic,
 * so no Apps Script is needed.
 */
const assert = require('assert');
const T = require('../src/certify/CertTypes.gs');

module.exports = function run() {
  // ---- ids ----
  assert.strictEqual(T.slugifyCertId_('Volunteer'), 'volunteer');
  assert.strictEqual(T.slugifyCertId_('  Talk / Speaker! '), 'talk-speaker');
  assert.strictEqual(T.slugifyCertId_('!!!'), 'certificate');
  assert.ok(T.slugifyCertId_('x'.repeat(80)).length <= 28);
  assert.ok(T.isValidCertId_('volunteer'));
  assert.ok(T.isValidCertId_('team-2'));
  ['', 'Volunteer', 'a.b', 'a b', '-a', 'x'.repeat(33)].forEach((bad) => {
    assert.ok(!T.isValidCertId_(bad), JSON.stringify(bad) + ' should not be a valid id');
  });
  assert.strictEqual(T.uniqueCertId_('Talk', []), 'talk');
  assert.strictEqual(T.uniqueCertId_('Talk', ['talk']), 'talk-2');
  assert.strictEqual(T.uniqueCertId_('Talk', ['talk', 'talk-2']), 'talk-3');

  // ---- prefixed keys and columns ----
  assert.strictEqual(T.certKey_('volunteer', 'EmailBody'), 'certify.volunteer.EmailBody');
  assert.strictEqual(T.certColumn_('volunteer'), 'certify.volunteer');
  assert.ok(T.isCertColumn_('certify.volunteer'));
  assert.ok(T.isCertColumn_(' Certify.Talk '));
  assert.ok(!T.isCertColumn_('Name'));
  assert.ok(!T.isCertColumn_('certification'));

  // ---- the list of types ----
  const raw = { 'certify.certs': ' participation, talk ,Bad Id,talk,,volunteer' };
  assert.deepStrictEqual(T.parseCertIds_(raw), ['participation', 'talk', 'volunteer']);
  assert.deepStrictEqual(T.parseCertIds_({}), []);
  // Sheets turns a lone "2026" into a number; it must still work as an id
  assert.deepStrictEqual(T.parseCertIds_({ 'certify.certs': 2026 }), ['2026']);

  // ---- one type's settings, with defaults ----
  const bare = T.readCertConfig_({}, 'talk');
  assert.strictEqual(bare.id, 'talk');
  assert.strictEqual(bare.label, 'talk');
  assert.strictEqual(bare.imageWidth, 1200);
  assert.strictEqual(bare.imageHeight, 850);
  assert.deepStrictEqual(bare.fieldPositions, []);
  assert.strictEqual(bare.selectedFields, null);
  assert.strictEqual(bare.emailSubject, T.DEFAULT_EMAIL_SUBJECT_);
  assert.strictEqual(bare.emailBody, T.DEFAULT_EMAIL_BODY_);

  const full = T.readCertConfig_({
    'certify.talk.Label': 'Talk',
    'certify.talk.TemplateFileId': 'abc123',
    'certify.talk.ImageWidth': 2000,
    'certify.talk.ImageHeight': '1400',
    'certify.talk.FieldPositions': '[{"field":"Name","x":10,"y":20}]',
    'certify.talk.SelectedFields': '["Name","Talk Title"]',
    'certify.talk.EmailSubject': 'Thanks for speaking',
    'certify.talk.EmailBody': 'Hi {{Name}}'
  }, 'talk');
  assert.strictEqual(full.label, 'Talk');
  assert.strictEqual(full.templateFileId, 'abc123');
  assert.strictEqual(full.imageWidth, 2000);
  assert.strictEqual(full.imageHeight, 1400);
  assert.deepStrictEqual(full.fieldPositions, [{ field: 'Name', x: 10, y: 20 }]);
  assert.deepStrictEqual(full.selectedFields, ['Name', 'Talk Title']);
  assert.strictEqual(full.emailSubject, 'Thanks for speaking');

  // Broken JSON falls back rather than throwing
  const broken = T.readCertConfig_({ 'certify.talk.FieldPositions': '{oops', 'certify.talk.SelectedFields': 'nope' }, 'talk');
  assert.deepStrictEqual(broken.fieldPositions, []);
  assert.strictEqual(broken.selectedFields, null);

  // Two types never read each other's settings
  const two = { 'certify.a.EmailBody': 'A body', 'certify.b.EmailBody': 'B body' };
  assert.strictEqual(T.readCertConfig_(two, 'a').emailBody, 'A body');
  assert.strictEqual(T.readCertConfig_(two, 'b').emailBody, 'B body');

  // ---- event-wide settings ----
  const s = T.readSettings_({ 'certify.EventName': 'SotM Kerala', 'certify.PortalUrl': 'https://x/exec' });
  assert.strictEqual(s.eventName, 'SotM Kerala');
  assert.strictEqual(s.portalUrl, 'https://x/exec');
  assert.strictEqual(s.emailFromName, '');
  assert.strictEqual(s.replyToEmail, '');

  // ---- saving: only known fields, lists stored as JSON, keys prefixed ----
  const rows = T.certPatchToRaw_('talk', {
    label: 'Talk',
    fieldPositions: [{ field: 'Name' }],
    selectedFields: ['Name'],
    emailBody: 'Hi',
    evil: 'ignored',
    imageWidth: 100
  });
  assert.deepStrictEqual(rows, {
    'certify.talk.Label': 'Talk',
    'certify.talk.FieldPositions': '[{"field":"Name"}]',
    'certify.talk.SelectedFields': '["Name"]',
    'certify.talk.EmailBody': 'Hi',
    'certify.talk.ImageWidth': 100
  });
  assert.deepStrictEqual(T.certPatchToRaw_('talk', { selectedFields: null }), { 'certify.talk.SelectedFields': '' });
  assert.deepStrictEqual(T.certPatchToRaw_('talk', {}), {});
  assert.deepStrictEqual(
    T.settingsPatchToRaw_({ portalUrl: 'u', emailFromName: 'n', other: 'x' }),
    { 'certify.PortalUrl': 'u', 'certify.EmailFromName': 'n' }
  );

  // ---- the per-type checkbox ----
  assert.strictEqual(T.isTruthyFlag_(true), true);
  assert.strictEqual(T.isTruthyFlag_('TRUE'), true);
  assert.strictEqual(T.isTruthyFlag_(' yes '), true);
  [false, '', null, undefined, 'FALSE', 'no', 0, 'maybe'].forEach((v) => {
    assert.strictEqual(T.isTruthyFlag_(v), false, JSON.stringify(v) + ' should not issue a certificate');
  });

  // ---- who is due what ----
  const headerMap = { Name: 0, Email: 1, Code: 2, 'certify.participation': 3, 'certify.talk': 4, 'Certify.Volunteer': 5 };
  const ids = ['participation', 'talk', 'volunteer', 'missing'];
  assert.strictEqual(T.findCol_(headerMap, 'certify.volunteer'), 5); // case-insensitive
  assert.strictEqual(T.findCol_(headerMap, 'certify.nope'), undefined);
  assert.deepStrictEqual(T.dueCertIds_(['A', 'a@x', 'C1', true, false, true], headerMap, ids), ['participation', 'volunteer']);
  assert.deepStrictEqual(T.dueCertIds_(['A', 'a@x', 'C1', '', '', ''], headerMap, ids), []);
  assert.deepStrictEqual(T.dueCertIds_(['A', 'a@x', 'C1', 'TRUE', 'TRUE', 'TRUE'], headerMap, ['talk']), ['talk']);

  // ---- the emailed link ----
  assert.strictEqual(
    T.buildPortalLink_('https://x/exec', 'talk', 'a+b@x.org', 'AB12CD', ''),
    'https://x/exec?cert=talk&email=a%2Bb%40x.org&code=AB12CD'
  );
  assert.strictEqual(
    T.buildPortalLink_('https://x/exec?a=1', 'talk', 'a@x.org', 'AB12CD', 'ev 1'),
    'https://x/exec?a=1&cert=talk&email=a%40x.org&code=AB12CD&event=ev%201'
  );

  console.log('  cert-types.test.js: ok');
};
