/**
 * Web.gs - Certify's two kernel seams: certifyDoGet_(e, ss) for routing,
 * and every function the Admin/Participant pages call through
 * google.script.run, each prefixed "certify..." so it cannot collide
 * with another module's public entry point (see
 * ../../docs/ARCHITECTURE.md "Tab and Config-key prefixing", which
 * applies to function names too).
 *
 * Unlike Certify's old bound/standalone shells, there is no eventId and
 * no adminsSs - one combined Sheet, and admin checks go through the
 * kernel's requireAdmin_(ss) against the shared Admins tab.
 */

function certifyDoGet_(e, ss) {
  var params = (e && e.parameter) || {};
  var email = getActiveEmail_();

  if (email && isEmailAdmin_(ss, email)) {
    var at = HtmlService.createTemplateFromFile('certify/ui/AdminPanel');
    at.adminEmail = email;
    return at.evaluate()
      .setTitle('Certificate Generator - Admin')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  }

  var t = HtmlService.createTemplateFromFile('certify/ui/ParticipantPortal');
  t.prefillEmail = params.email || '';
  t.prefillCode = params.code || '';
  t.prefillCert = isValidCertId_(params.cert) ? params.cert : '';
  return t.evaluate()
    .setTitle('Download Your Certificate')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/** Resolves the kernel Sheet and checks the caller is an admin. Every
 *  certifyAdmin* function below starts with this - never trusts a
 *  client-supplied email. */
function certifyAdminSs_() {
  var ss = getKernelSs_();
  requireAdmin_(ss);
  return ss;
}

// ================= Admin-facing (google.script.run) =================

/** Everything the Admin panel needs on load: event settings, every
 *  certificate type, and the Participants column headers. Also makes sure
 *  each listed type has its Participants column and that the
 *  Certify_Issued tab exists, so a hand-edited Config cannot leave the
 *  panel half set up. */
function certifyAdminGetState() {
  var ss = certifyAdminSs_();
  var state = getCertState_(ss);
  state.certs.forEach(function (c) { ensureCertColumn_(ss, c.id); });
  getIssuedSheet_(ss);
  state.headers = getSheetHeaders_(getSheetOrThrow_(ss, SHEET_PARTICIPANTS));
  return state;
}

function certifyAdminGetSheetHeaders() {
  var ss = certifyAdminSs_();
  return getSheetHeaders_(getSheetOrThrow_(ss, SHEET_PARTICIPANTS));
}

function certifyAdminSaveSettings(patch) {
  return saveSettings_(certifyAdminSs_(), patch);
}

function certifyAdminAddCert(label) {
  return addCert_(certifyAdminSs_(), label);
}

function certifyAdminRemoveCert(certId) {
  return removeCert_(certifyAdminSs_(), certId);
}

function certifyAdminSaveCert(certId, patch) {
  return saveCert_(certifyAdminSs_(), certId, patch);
}

function certifyAdminUploadTemplateImage(base64Data, filename, mimeType) {
  return uploadTemplateImage_(certifyAdminSs_(), base64Data, filename, mimeType);
}

function certifyAdminGetTemplateImageDataUrl(fileId) {
  certifyAdminSs_();
  return getImageDataUrl_(fileId);
}

function certifyAdminGetParticipants(certId) {
  return listParticipants_(certifyAdminSs_(), certId);
}

/** Tick or untick one certificate type for the given sheet rows. */
function certifyAdminSetFlags(certId, rowIndexes, value) {
  var ss = certifyAdminSs_();
  requireCert_(getConfigMap_(ss), certId);
  return setCertFlags_(ss, certId, rowIndexes, value);
}

function certifyAdminGenerateCodes() {
  return generateCodesForAll_(certifyAdminSs_());
}

function certifyAdminSendEmails(certId) {
  return certifySendCertificateEmails_(certifyAdminSs_(), certId);
}

// ================= Participant-facing (public, no auth) =================
// A participant proves who they are with their email and code. Both calls
// re-check them, and that the certificate is really due, every time.

function certifyParticipantListCerts(email, code) {
  try {
    if (!email || !code) return { ok: false, error: 'Please enter both your email and your code.' };
    return listCertsForPerson_(getKernelSs_(), email, code);
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

function certifyParticipantGetCertData(email, code, certId) {
  try {
    if (!email || !code) return { ok: false, error: 'Please enter both your email and your code.' };
    return buildCertData_(getKernelSs_(), email, code, certId);
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

function certifyParticipantConfirmDownload(email, code, certId) {
  try {
    return markDownloaded_(getKernelSs_(), email, code, certId);
  } catch (err) {
    return false;
  }
}
