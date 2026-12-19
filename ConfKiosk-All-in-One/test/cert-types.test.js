/**
 * Tests for src/certify/CertTypes.gs: certificate ids, Config keys, the
 * per-type settings and the field-list model. All pure logic, so no
 * Apps Script is needed.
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

  // ---- prefixed keys and the flag column ----
  assert.strictEqual(T.certKey_('volunteer', 'EmailBody'), 'certify.volunteer.EmailBody');
  assert.strictEqual(T.newStyleFlagColumn_('volunteer'), 'crtfy_volunteer');

  // ---- the list of types ----
  const raw = { 'certify.certs': ' participation, talk ,Bad Id,talk,,volunteer' };
  assert.deepStrictEqual(T.parseCertIds_(raw), ['participation', 'talk', 'volunteer']);
  assert.deepStrictEqual(T.parseCertIds_({}), []);
  // Sheets turns a lone "2026" into a number; it must still work as an id
  assert.deepStrictEqual(T.parseCertIds_({ 'certify.certs': 2026 }), ['2026']);

  // ---- field-list entries (normalizeCertField_ / parseCertFields_) ----
  // A used entry gets position and style defaults filled in.
  const usedField = T.normalizeCertField_({ id: 'f1', kind: 'column', column: 'Name', used: true, x: 5 });
  assert.strictEqual(usedField.x, 5);
  assert.strictEqual(usedField.y, 0);
  assert.strictEqual(usedField.fontSize, 32);
  assert.strictEqual(usedField.color, '#1a1a1a');
  assert.strictEqual(usedField.fontFamily, 'Inter');
  assert.strictEqual(usedField.align, 'center');

  // An unticked entry carries no position or style at all.
  const unusedField = T.normalizeCertField_({ id: 'f2', kind: 'column', column: 'Email', used: false, x: 99 });
  assert.strictEqual(unusedField.used, false);
  assert.strictEqual(unusedField.x, undefined);
  assert.strictEqual(unusedField.fontSize, undefined);

  // A static field keeps its text instead of a column.
  const staticField = T.normalizeCertField_({ id: 'f3', kind: 'static', text: 'Thank you', used: true });
  assert.strictEqual(staticField.kind, T.CERT_FIELD_KIND_STATIC_);
  assert.strictEqual(staticField.text, 'Thank you');
  assert.strictEqual(staticField.column, undefined);

  // An unknown/missing kind defaults to "column".
  assert.strictEqual(T.normalizeCertField_({ id: 'f4', column: 'X' }).kind, T.CERT_FIELD_KIND_COLUMN_);

  // An entry with no id is dropped by parseCertFields_, not kept with a
  // blank id - it could never be positioned or re-ticked reliably.
  assert.strictEqual(T.normalizeCertField_({ column: 'X' }).id, '');
  assert.deepStrictEqual(T.parseCertFields_(JSON.stringify([
    { id: 'f1', kind: 'column', column: 'Name', used: true, x: 10, y: 20 },
    { column: 'NoId' },
    { id: 'f2', kind: 'static', text: 'Fixed', used: false }
  ])).map((f) => f.id), ['f1', 'f2']);
  assert.deepStrictEqual(T.parseCertFields_('{oops'), []);
  assert.deepStrictEqual(T.parseCertFields_(undefined), []);

  // ---- one type's settings, with defaults ----
  const bare = T.readCertConfig_({}, 'talk');
  assert.strictEqual(bare.id, 'talk');
  assert.strictEqual(bare.label, 'talk');
  assert.strictEqual(bare.imageWidth, 1200);
  assert.strictEqual(bare.imageHeight, 850);
  assert.deepStrictEqual(bare.fields, []);
  assert.strictEqual(bare.emailSubject, T.DEFAULT_EMAIL_SUBJECT_);
  assert.strictEqual(bare.emailBody, T.DEFAULT_EMAIL_BODY_);
  assert.strictEqual(bare.sourceSheet, '');
  assert.strictEqual(bare.nameColumn, '');
  assert.strictEqual(bare.emailColumn, '');
  // There is only one model now - no isNewStyle distinction any more.
  assert.strictEqual(bare.isNewStyle, undefined);

  const full = T.readCertConfig_({
    'certify.talk.Label': 'Talk',
    'certify.talk.TemplateFileId': 'abc123',
    'certify.talk.ImageWidth': 2000,
    'certify.talk.ImageHeight': '1400',
    'certify.talk.Fields': '[{"id":"f1","kind":"column","column":"Name","used":true,"x":10,"y":20}]',
    'certify.talk.EmailSubject': 'Thanks for speaking',
    'certify.talk.EmailBody': 'Hi {{Name}}',
    'certify.talk.SourceSheet': 'Speakers',
    'certify.talk.NameColumn': 'Full Name',
    'certify.talk.EmailColumn': 'Email'
  }, 'talk');
  assert.strictEqual(full.label, 'Talk');
  assert.strictEqual(full.templateFileId, 'abc123');
  assert.strictEqual(full.imageWidth, 2000);
  assert.strictEqual(full.imageHeight, 1400);
  assert.strictEqual(full.fields.length, 1);
  assert.strictEqual(full.fields[0].column, 'Name');
  assert.strictEqual(full.fields[0].x, 10);
  assert.strictEqual(full.emailSubject, 'Thanks for speaking');
  assert.strictEqual(full.sourceSheet, 'Speakers');
  assert.strictEqual(full.nameColumn, 'Full Name');
  assert.strictEqual(full.emailColumn, 'Email');

  // Broken JSON falls back to [] rather than throwing
  const broken = T.readCertConfig_({ 'certify.talk.Fields': '{oops' }, 'talk');
  assert.deepStrictEqual(broken.fields, []);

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

  // ---- saving: only known fields, the field list stored as JSON, keys prefixed ----
  const rows = T.certPatchToRaw_('talk', {
    label: 'Talk',
    fields: [{ id: 'f1', kind: 'column', column: 'Name', used: false }],
    emailBody: 'Hi',
    evil: 'ignored',
    imageWidth: 100
  });
  assert.deepStrictEqual(rows, {
    'certify.talk.Label': 'Talk',
    'certify.talk.Fields': '[{"id":"f1","kind":"column","column":"Name","used":false}]',
    'certify.talk.EmailBody': 'Hi',
    'certify.talk.ImageWidth': 100
  });
  assert.deepStrictEqual(T.certPatchToRaw_('talk', { fields: null }), { 'certify.talk.Fields': '' });
  assert.deepStrictEqual(T.certPatchToRaw_('talk', {}), {});
  assert.deepStrictEqual(
    T.settingsPatchToRaw_({ portalUrl: 'u', emailFromName: 'n', other: 'x' }),
    { 'certify.PortalUrl': 'u', OrganiserName: 'n' }
  );

  // certPatchToRaw_ (the generic, admin-editable patch) must never be
  // able to touch the frozen source keys, even if asked to.
  assert.deepStrictEqual(
    T.certPatchToRaw_('volunteer', { sourceSheet: 'Other', label: 'Volunteer' }),
    { 'certify.volunteer.Label': 'Volunteer' }
  );

  // ---- column lookup ----
  const headerMap = { Name: 0, Email: 1, 'Work Email': 2 };
  assert.strictEqual(T.findCol_(headerMap, 'email'), 1); // case-insensitive
  assert.strictEqual(T.findCol_(headerMap, 'nope'), undefined);

  // ---- the emailed link ----
  assert.strictEqual(
    T.buildPortalLink_('https://x/exec', 'talk', 'a+b@x.org', 'AB12CD', ''),
    'https://x/exec?module=certify&cert=talk&email=a%2Bb%40x.org&code=AB12CD'
  );
  assert.strictEqual(
    T.buildPortalLink_('https://x/exec?a=1', 'talk', 'a@x.org', 'AB12CD', 'ev 1'),
    'https://x/exec?a=1&module=certify&cert=talk&email=a%40x.org&code=AB12CD&event=ev%201'
  );

  // ---- freezing a source at creation (2026-12-18 retirement: sourceSheet
  // and emailColumn are mandatory; nameColumn is optional) ----
  assert.deepStrictEqual(
    T.certSourceToRaw_('volunteer', { sourceSheet: 'Registrations', nameColumn: 'Name', emailColumn: 'Email' }),
    {
      'certify.volunteer.SourceSheet': 'Registrations',
      'certify.volunteer.NameColumn': 'Name',
      'certify.volunteer.EmailColumn': 'Email'
    }
  );
  // nameColumn may be blank - no personalisation at all.
  assert.deepStrictEqual(
    T.certSourceToRaw_('volunteer', { sourceSheet: 'Registrations', emailColumn: 'Email' }),
    {
      'certify.volunteer.SourceSheet': 'Registrations',
      'certify.volunteer.NameColumn': '',
      'certify.volunteer.EmailColumn': 'Email'
    }
  );
  // sourceSheet and emailColumn are both required - throws rather than
  // silently returning {} now that there is no "classic, no source"
  // fallback to drop into.
  assert.throws(() => T.certSourceToRaw_('volunteer', { sourceSheet: 'Registrations' }), /Email column/);
  assert.throws(() => T.certSourceToRaw_('volunteer', { emailColumn: 'Email' }), /input sheet/);
  assert.throws(() => T.certSourceToRaw_('volunteer', {}), /input sheet/);
  assert.throws(() => T.certSourceToRaw_('volunteer', null), /input sheet/);
  // Blank/whitespace-only values don't count as given either.
  assert.throws(
    () => T.certSourceToRaw_('volunteer', { sourceSheet: ' ', nameColumn: 'Name', emailColumn: 'Email' }),
    /input sheet/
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
