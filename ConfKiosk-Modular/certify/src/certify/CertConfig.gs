/**
 * CertConfig.gs - the certificate-specific read/write operations that
 * build on the kernel's generic Config tab access (getConfigMap_,
 * setConfigValues_ in ../kernel/Config.gs) and CertTypes.gs's pure
 * parsing. These are Certify's own business logic, not shared kernel
 * functions, which is why they are not in the kernel.
 */

/** Everything the Admin panel needs about settings and certificate types. */
function getCertState_(ss) {
  var raw = getConfigMap_(ss);
  return {
    settings: readSettings_(raw),
    certs: parseCertIds_(raw).map(function (id) { return readCertConfig_(raw, id); })
  };
}

/** One certificate type's settings, or an error if the id is unknown. */
function requireCert_(raw, certId) {
  if (parseCertIds_(raw).indexOf(certId) === -1) {
    throw new Error('Unknown certificate type: "' + certId + '". Ask the organisers to check the link.');
  }
  return readCertConfig_(raw, certId);
}

function saveSettings_(ss, patch) {
  setConfigValues_(ss, settingsPatchToRaw_(patch));
  return readSettings_(getConfigMap_(ss));
}

function saveCert_(ss, certId, patch) {
  var raw = getConfigMap_(ss);
  requireCert_(raw, certId);
  setConfigValues_(ss, certPatchToRaw_(certId, patch));
  return readCertConfig_(getConfigMap_(ss), certId);
}

/**
 * Add a certificate type: list it in certify.certs, give it defaults,
 * and set up wherever its recipients will live.
 *
 * `source`, if given as { sourceSheet, nameColumn, emailColumn } (all
 * three non-blank), makes this a new-style type: its own chosen sheet
 * and Name/Email columns are frozen into Config forever (see
 * CertTypes.gs's certSourceToRaw_ for why there is no "edit source"
 * path), and it gets its own "crtfy_<id>" flag column on that sheet
 * (ensureNewStyleFlagColumn_, CertifyRecipients.gs) instead of the
 * original fixed-Participants-tab setup. Omit `source` (or leave any
 * of the three blank) for the original, unchanged old-style type:
 * a "certify.<id>" checkbox column on the Participants tab plus the
 * Certify_Issued bookkeeping tab, exactly as before this redesign -
 * every certificate type created before 2026-12-18 stays old-style
 * forever, with no forced migration (see docs/certify.md "Certify
 * recipient redesign").
 *
 * Adding a label whose id already exists in the Sheet (for example one
 * removed earlier) simply brings it back with its old settings,
 * old-style/new-style split included - `source` is only ever applied
 * the first time an id is created, never on a restore. A label that
 * slugifies to an id already in the active list (two labels such as
 * "Team!" and "Team?" both becoming "team", or the same label typed
 * twice) gets a numeric suffix instead (team, team-2, team-3, ...) via
 * uniqueCertId_ - since 2026-12-15 this is silent rather than an error,
 * so adding a type never stops to ask the admin for a different name.
 */
function addCert_(ss, label, source) {
  label = (label || '').toString().trim();
  if (!label) throw new Error('Give the certificate type a name, for example "Volunteer".');
  var raw = getConfigMap_(ss);
  var ids = parseCertIds_(raw);
  var id = uniqueCertId_(label, ids);
  var rows = {};
  rows['certify.certs'] = ids.concat([id]).join(',');
  var alreadyKnown = raw[certKey_(id, 'Label')] !== undefined;
  if (!alreadyKnown) {
    rows[certKey_(id, 'Label')] = label;
    rows[certKey_(id, 'ImageWidth')] = 1200;
    rows[certKey_(id, 'ImageHeight')] = 850;
    rows[certKey_(id, 'FieldPositions')] = '[]';
    rows[certKey_(id, 'EmailSubject')] = DEFAULT_EMAIL_SUBJECT_;
    rows[certKey_(id, 'EmailBody')] = DEFAULT_EMAIL_BODY_;
    var sourceRows = certSourceToRaw_(id, source);
    Object.keys(sourceRows).forEach(function (k) { rows[k] = sourceRows[k]; });
  }
  setConfigValues_(ss, rows);
  var cert = readCertConfig_(getConfigMap_(ss), id);
  if (isNewStyleCert_(cert)) {
    ensureNewStyleFlagColumn_(ss, cert);
  } else {
    ensureCertColumn_(ss, id);
    getIssuedSheet_(ss);
  }
  return cert;
}

/** Take a certificate type out of the list. Its Config rows and its
 *  Participants column stay in the Sheet, so nothing is lost and adding
 *  the same name again restores it. */
function removeCert_(ss, certId) {
  var raw = getConfigMap_(ss);
  var ids = parseCertIds_(raw);
  if (ids.indexOf(certId) === -1) throw new Error('Unknown certificate type: "' + certId + '".');
  setConfigValues_(ss, { 'certify.certs': ids.filter(function (i) { return i !== certId; }).join(',') });
  return true;
}
