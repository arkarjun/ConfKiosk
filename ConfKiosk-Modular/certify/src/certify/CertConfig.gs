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

/** Add a certificate type: list it in certify.certs, give it defaults,
 *  and make sure its Participants column and the Issued tab exist.
 *  Adding a label whose id already exists in the Sheet (for example one
 *  removed earlier) simply brings it back with its old settings. */
function addCert_(ss, label) {
  label = (label || '').toString().trim();
  if (!label) throw new Error('Give the certificate type a name, for example "Volunteer".');
  var raw = getConfigMap_(ss);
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
  setConfigValues_(ss, rows);
  ensureCertColumn_(ss, id);
  getIssuedSheet_(ss);
  return readCertConfig_(getConfigMap_(ss), id);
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
