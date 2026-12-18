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
  const s = T.readSettings_({ EventName: 'SotM Kerala', 'certify.PortalUrl': 'https://x/exec' });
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
    { 'certify.PortalUrl': 'u', OrganiserName: 'n' }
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

  // ---- new-style source-sheet redesign (2026-12-18) ----
  assert.strictEqual(T.newStyleFlagColumn_('volunteer'), 'crtfy_volunteer');

  // Freezing a source: all three or nothing.
  assert.deepStrictEqual(
    T.certSourceToRaw_('volunteer', { sourceSheet: 'Registrations', nameColumn: 'Name', emailColumn: 'Email' }),
    {
      'certify.volunteer.SourceSheet': 'Registrations',
      'certify.volunteer.NameColumn': 'Name',
      'certify.volunteer.EmailColumn': 'Email'
    }
  );
  assert.deepStrictEqual(T.certSourceToRaw_('volunteer', { sourceSheet: 'Registrations' }), {});
  assert.deepStrictEqual(T.certSourceToRaw_('volunteer', {}), {});
  assert.deepStrictEqual(T.certSourceToRaw_('volunteer', null), {});
  // Blank/whitespace-only values don't count as given either.
  assert.deepStrictEqual(
    T.certSourceToRaw_('volunteer', { sourceSheet: ' ', nameColumn: 'Name', emailColumn: 'Email' }),
    {}
  );

  // readCertConfig_ tells old-style and new-style types apart.
  const oldStyle = T.readCertConfig_({}, 'talk');
  assert.strictEqual(oldStyle.sourceSheet, '');
  assert.strictEqual(T.isNewStyleCert_(oldStyle), false);
  const newStyle = T.readCertConfig_({
    'certify.volunteer.SourceSheet': 'Registrations',
    'certify.volunteer.NameColumn': 'Full Name',
    'certify.volunteer.EmailColumn': 'Email'
  }, 'volunteer');
  assert.strictEqual(newStyle.sourceSheet, 'Registrations');
  assert.strictEqual(newStyle.nameColumn, 'Full Name');
  assert.strictEqual(newStyle.emailColumn, 'Email');
  assert.strictEqual(T.isNewStyleCert_(newStyle), true);
  assert.strictEqual(T.isNewStyleCert_(null), false);

  // certPatchToRaw_ (the generic, admin-editable patch) must never be
  // able to touch the frozen source keys, even if asked to.
  assert.deepStrictEqual(
    T.certPatchToRaw_('volunteer', { sourceSheet: 'Other', label: 'Volunteer' }),
    { 'certify.volunteer.Label': 'Volunteer' }
  );

  // ---- the crtfy_<id> cell's lifecycle, as plain text ----
  // False/true: case-insensitive, whitespace-trimmed; blank counts as false.
  [['', 'false'], [' ', 'false'], ['false', 'false'], ['FALSE', 'false'], [' False ', 'false'],
    ['true', 'true'], ['TRUE', 'true'], [' True ', 'true']].forEach(([raw, want]) => {
    assert.strictEqual(T.parseCertCellState_(raw).state, want, JSON.stringify(raw));
  });
  // A bare code (always system-written) - matched exactly, read as "sent".
  const sent = T.parseCertCellState_('AB12CD');
  assert.strictEqual(sent.state, 'sent');
  assert.strictEqual(sent.code, 'AB12CD');
  // Downloaded - exact "Downloaded - <code>" prefix only.
  const downloaded = T.parseCertCellState_('Downloaded - AB12CD');
  assert.strictEqual(downloaded.state, 'downloaded');
  assert.strictEqual(downloaded.code, 'AB12CD');
  // Lowercase "downloaded - ..." is NOT the exact system-written form,
  // so (consistently with codes being exact-matched) it reads as a
  // plain code string instead - never silently reinterpreted.
  assert.strictEqual(T.parseCertCellState_('downloaded - ab12cd').state, 'sent');
  assert.strictEqual(T.certCellForDownloaded_('AB12CD'), 'Downloaded - AB12CD');

  console.log('  cert-types.test.js: ok');
};
