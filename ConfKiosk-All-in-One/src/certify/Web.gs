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

/** Everything the Admin panel needs on load: event settings and every
 *  certificate type. Also makes sure each listed type has its own
 *  "crtfy_<id>" column set up on its chosen sheet
 *  (ensureNewStyleFlagColumn_, CertifyRecipients.gs), so a hand-edited
 *  Config cannot leave the panel half set up. */
function certifyAdminGetState() {
  var ss = certifyAdminSs_();
  var state = getCertState_(ss);
  state.certs.forEach(function (c) { ensureNewStyleFlagColumn_(ss, c); });
  return state;
}

/** Field-picker headers for one certificate type's own chosen sheet,
 *  reserved columns worked out per isSystemColumnFor_ (Fields.gs). */
function certifyAdminGetSheetHeaders(certId) {
  var ss = certifyAdminSs_();
  var cert = requireCert_(getConfigMap_(ss), certId);
  return getSheetHeadersFor_(getSheetOrThrow_(ss, cert.sourceSheet), cert);
}

/** Every sheet tab in the Spreadsheet, for the "Add certificate type"
 *  wizard's input-sheet dropdown. The Log tab is left out - it is
 *  bookkeeping, never a recipient list. */
function certifyAdminListSheets() {
  var ss = certifyAdminSs_();
  return ss.getSheets()
    .map(function (sh) { return sh.getName(); })
    .filter(function (name) { return name !== SHEET_LOG; });
}

/** Raw column headers of an arbitrary sheet, by name - used by the
 *  "Add certificate type" wizard's Name/Email column-mapping step,
 *  before the certificate type (and so its certId) exists, which is
 *  why this takes a sheet name rather than a certId - contrast
 *  certifyAdminGetSheetHeaders above, for an existing type. No
 *  system/reserved flagging here: at this point nothing is reserved
 *  yet, since no crtfy_ column or mapping has been chosen. */
function certifyAdminGetHeadersForSheet(sheetName) {
  var ss = certifyAdminSs_();
  var sheet = getSheetOrThrow_(ss, sheetName);
  return Object.keys(getHeaderMap_(sheet));
}

function certifyAdminSaveSettings(patch) {
  return saveSettings_(certifyAdminSs_(), patch);
}

/** `source`, as { sourceSheet, emailColumn, nameColumn }, points the new
 *  certificate type at that sheet and those columns, frozen forever -
 *  see addCert_'s own comment (CertConfig.gs) for the full reasoning.
 *  sourceSheet and emailColumn are mandatory; nameColumn may be blank. */
function certifyAdminAddCert(label, source) {
  return addCert_(certifyAdminSs_(), label, source);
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
  var ss = certifyAdminSs_();
  var cert = requireCert_(getConfigMap_(ss), certId);
  return listNewStyleParticipants_(ss, cert);
}

/** Tick or untick one certificate type for the given sheet rows. */
function certifyAdminSetFlags(certId, rowIndexes, value) {
  var ss = certifyAdminSs_();
  var cert = requireCert_(getConfigMap_(ss), certId);
  return setNewStyleFlags_(ss, cert, rowIndexes, value);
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
