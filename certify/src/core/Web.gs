/**
 * Web.gs - the doGet dispatcher and every function exposed to the client
 * via google.script.run. Shared by both shells.
 *
 * Each shell (src/bound/Bound.gs or src/standalone/Standalone.gs) must
 * define resolveEventContext_(eventId), returning:
 *   { ss: Spreadsheet, adminsSs: Spreadsheet, eventId: string|null }
 * - ss is the specific event's Spreadsheet (Participants, Config and
 *   Certify_Issued tabs)
 * - adminsSs is the Spreadsheet holding the Admins tab (the same as `ss`
 *   in bound mode; the shared registry hub in standalone mode)
 * This is the ONLY seam between the two shells - nothing else in this
 * file, or in any other core/*.gs module, knows which shell is active.
 */

function doGet(e) {
  var params = (e && e.parameter) || {};
  var eventId = params.event || null;
  var email = getActiveEmail_();

  var ctx;
  try {
    ctx = resolveEventContext_(eventId);
  } catch (err) {
    return HtmlService.createHtmlOutput('<p>' + escapeHtml_(err.message) + '</p>');
  }

  if (email && isEmailAdmin_(email, ctx.adminsSs)) {
    var at = HtmlService.createTemplateFromFile('AdminPanel');
    at.adminEmail = email;
    at.eventId = eventId || '';
    return at.evaluate()
      .setTitle('Certificate Generator - Admin')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  }

  var t = HtmlService.createTemplateFromFile('ParticipantPortal');
  t.prefillEmail = params.email || '';
  t.prefillCode = params.code || '';
  t.prefillCert = isValidCertId_(params.cert) ? params.cert : '';
  t.eventId = eventId || '';
  return t.evaluate()
    .setTitle('Download Your Certificate')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function escapeHtml_(s) {
  return (s || '').toString().replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

// ================= Admin-facing (google.script.run) =================
// Every call takes eventId first (empty string in bound mode, ignored by
// Bound.gs's resolveEventContext_; the actual event id in standalone mode)
// and checks the caller is an admin before doing anything.

function adminCtx_(eventId) {
  var ctx = resolveEventContext_(eventId);
  requireAdmin_(ctx.adminsSs);
  return ctx;
}

/** Everything the Admin panel needs on load: event settings, every
 *  certificate type, and the Participants column headers. Also makes sure
 *  each listed type has its Participants column and that the
 *  Certify_Issued tab exists, so a hand-edited Config cannot leave the
 *  panel half set up. */
function adminGetState(eventId) {
  var ctx = adminCtx_(eventId);
  var state = getCertState_(ctx.ss);
  state.certs.forEach(function (c) { ensureCertColumn_(ctx, c.id); });
  getIssuedSheet_(ctx.ss);
  state.headers = getSheetHeaders_(getSheetOrThrow_(ctx.ss, SHEET_PARTICIPANTS));
  return state;
}

function adminGetSheetHeaders(eventId) {
  var ctx = adminCtx_(eventId);
  return getSheetHeaders_(getSheetOrThrow_(ctx.ss, SHEET_PARTICIPANTS));
}

function adminSaveSettings(eventId, patch) {
  return saveSettings_(adminCtx_(eventId).ss, patch);
}

function adminAddCert(eventId, label) {
  return addCert_(adminCtx_(eventId), label);
}

function adminRemoveCert(eventId, certId) {
  return removeCert_(adminCtx_(eventId).ss, certId);
}

function adminSaveCert(eventId, certId, patch) {
  return saveCert_(adminCtx_(eventId).ss, certId, patch);
}

function adminUploadTemplateImage(eventId, base64Data, filename, mimeType) {
  return uploadTemplateImage_(adminCtx_(eventId).ss, base64Data, filename, mimeType);
}

function adminGetTemplateImageDataUrl(eventId, fileId) {
  adminCtx_(eventId);
  return getImageDataUrl_(fileId);
}

function adminGetParticipants(eventId, certId) {
  return listParticipants_(adminCtx_(eventId), certId);
}

/** Tick or untick one certificate type for the given sheet rows. */
function adminSetFlags(eventId, certId, rowIndexes, value) {
  var ctx = adminCtx_(eventId);
  requireCert_(getConfigMap_(ctx.ss), certId);
  return setCertFlags_(ctx, certId, rowIndexes, value);
}

function adminGenerateCodes(eventId) {
  return generateCodesForAll_(adminCtx_(eventId));
}

function adminSendEmails(eventId, certId) {
  return sendCertificateEmails_(adminCtx_(eventId), certId);
}

// ================= Participant-facing (public, no auth) =================
// A participant proves who they are with their email and code. Both calls
// re-check them, and that the certificate is really due, every time.

function participantListCerts(eventId, email, code) {
  try {
    if (!email || !code) return { ok: false, error: 'Please enter both your email and your code.' };
    return listCertsForPerson_(resolveEventContext_(eventId), email, code);
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

function participantGetCertData(eventId, email, code, certId) {
  try {
    if (!email || !code) return { ok: false, error: 'Please enter both your email and your code.' };
    return buildCertData_(resolveEventContext_(eventId), email, code, certId);
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

function participantConfirmDownload(eventId, email, code, certId) {
  try {
    return markDownloaded_(resolveEventContext_(eventId), email, code, certId);
  } catch (err) {
    return false;
  }
}
