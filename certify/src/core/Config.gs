/**
 * Config.gs - reads and writes the shared "Config" tab (columns: Key,
 * Value).
 *
 * Every key Certify owns starts with "certify." so the same tab can later
 * hold other modules' settings without clashes. This file only moves raw
 * key/value pairs in and out of the tab; what the keys mean (certificate
 * types, email text and so on) lives in CertTypes.gs.
 */

/** The whole Config tab as { key: value }. Values are returned exactly as
 *  the Sheet holds them (text, numbers, booleans). */
function getConfigMap_(ss) {
  var sheet = getSheetOrThrow_(ss, SHEET_CONFIG);
  var values = sheet.getDataRange().getValues();
  var map = {};
  for (var i = 1; i < values.length; i++) {
    var key = values[i][0];
    if (key) map[key.toString().trim()] = values[i][1];
  }
  return map;
}

/** Write { key: value } pairs: update existing rows, append new ones. */
function setConfigValues_(ss, rows) {
  var sheet = getSheetOrThrow_(ss, SHEET_CONFIG);
  var values = sheet.getDataRange().getValues();
  var rowByKey = {};
  for (var i = 1; i < values.length; i++) {
    if (values[i][0]) rowByKey[values[i][0].toString().trim()] = i + 1;
  }
  Object.keys(rows).forEach(function (key) {
    var val = rows[key];
    if (rowByKey[key]) {
      sheet.getRange(rowByKey[key], 2).setValue(val);
    } else {
      sheet.appendRow([key, val]);
      rowByKey[key] = sheet.getLastRow();
    }
  });
}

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

/** Add a certificate type: list it in certify.certs, give it defaults,
 *  and make sure its Participants column and the Issued tab exist.
 *  Adding a label whose id already exists in the Sheet (for example one
 *  removed earlier) simply brings it back with its old settings. */
function addCert_(ctx, label) {
  label = (label || '').toString().trim();
  if (!label) throw new Error('Give the certificate type a name, for example "Volunteer".');
  var raw = getConfigMap_(ctx.ss);
  var ids = parseCertIds_(raw);
  var id = slugifyCertId_(label);
  if (ids.indexOf(id) !== -1) {
    throw new Error('There is already a certificate type called "' + readCertConfig_(raw, id).label + '".');
  }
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
  }
  setConfigValues_(ctx.ss, rows);
  ensureCertColumn_(ctx, id);
  getIssuedSheet_(ctx.ss);
  return readCertConfig_(getConfigMap_(ctx.ss), id);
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
