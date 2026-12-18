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
 *  certificate type, and the Participants column headers. Also makes
 *  sure each listed type has its own recipient column set up - an
 *  old-style type's Participants column and the Certify_Issued tab, or
 *  a new-style type's own "crtfy_<id>" column on its chosen sheet
 *  (CertifyRecipients.gs) - so a hand-edited Config cannot leave the
 *  panel half set up either way. state.headers stays the old-style,
 *  Participants-tab-only field list, for backward compatibility with
 *  every certificate type made before the 2026-12-18 redesign; a
 *  new-style type's own headers come from certifyAdminGetSheetHeaders
 *  (below), called with its certId. */
function certifyAdminGetState() {
  var ss = certifyAdminSs_();
  var state = getCertState_(ss);
  state.certs.forEach(function (c) {
    if (isNewStyleCert_(c)) { ensureNewStyleFlagColumn_(ss, c); } else { ensureCertColumn_(ss, c.id); }
  });
  getIssuedSheet_(ss);
  state.headers = getSheetHeaders_(getSheetOrThrow_(ss, SHEET_PARTICIPANTS));
  return state;
}

/** Field-picker headers for one certificate type. Old-style (certId
 *  omitted, or naming an old-style type): the fixed Participants tab,
 *  exactly as before this function took a certId - every existing
 *  caller that calls this with no argument keeps working unchanged.
 *  New-style: that type's own chosen sheet, reserved columns worked
 *  out per CertTypes.gs's isSystemColumnFor_ (Fields.gs) instead of the
 *  fixed isSystemColumn_. */
function certifyAdminGetSheetHeaders(certId) {
  var ss = certifyAdminSs_();
  if (certId) {
    var cert = requireCert_(getConfigMap_(ss), certId);
    if (isNewStyleCert_(cert)) {
      return getSheetHeadersFor_(getSheetOrThrow_(ss, cert.sourceSheet), cert);
    }
  }
  return getSheetHeaders_(getSheetOrThrow_(ss, SHEET_PARTICIPANTS));
}

/** Every sheet tab in the Spreadsheet, for the "Add certificate type"
 *  wizard's input-sheet dropdown (see docs/certify.md "Certify
 *  recipient redesign"). The Log tab is left out - it is bookkeeping,
 *  never a recipient list. */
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

/** `source`, if given as { sourceSheet, nameColumn, emailColumn },
 *  creates a new-style certificate type pointed at that sheet and
 *  those columns, frozen forever - see addCert_'s own comment
 *  (CertConfig.gs) for the full reasoning. Omit it for the original
 *  old-style type. */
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
  return isNewStyleCert_(cert) ? listNewStyleParticipants_(ss, cert) : listParticipants_(ss, certId);
}

/** Tick or untick one certificate type for the given sheet rows. */
function certifyAdminSetFlags(certId, rowIndexes, value) {
  var ss = certifyAdminSs_();
  var cert = requireCert_(getConfigMap_(ss), certId);
  return isNewStyleCert_(cert) ? setNewStyleFlags_(ss, cert, rowIndexes, value) : setCertFlags_(ss, certId, rowIndexes, value);
}

/** Old-style only: fills in the shared Participants Code column for
 *  everyone who does not have one yet. A new-style type never needs
 *  this - its code is generated per person only once actually sent
 *  (see certifySendNewStyleCertificateEmails_, Email.gs) - so this is
 *  simply left unchanged, harmless to call regardless of which
 *  certificate types exist. */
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
