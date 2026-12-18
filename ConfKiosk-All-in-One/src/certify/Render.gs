/**
 * Render.gs - assembles the data a participant's browser needs to draw
 * their certificate on a <canvas>, using the data-driven field list.
 * No file is ever generated or stored server-side: the client renders
 * and saves the PNG/PDF itself (see src/certify/ui/ParticipantPortal.html).
 */

function getOrCreateTemplatesFolder_(ss) {
  var parents = DriveApp.getFileById(ss.getId()).getParents();
  var parentFolder = parents.hasNext() ? parents.next() : DriveApp.getRootFolder();
  var folderName = 'certificate_templates';
  var existing = parentFolder.getFoldersByName(folderName);
  if (existing.hasNext()) return existing.next();
  return parentFolder.createFolder(folderName);
}

function uploadTemplateImage_(ss, base64Data, filename, mimeType) {
  var folder = getOrCreateTemplatesFolder_(ss);
  var bytes = Utilities.base64Decode(base64Data);
  var blob = Utilities.newBlob(bytes, mimeType, filename);
  var file = folder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return { fileId: file.getId(), name: file.getName() };
}

function getImageDataUrl_(fileId) {
  if (!fileId) return null;
  var file = DriveApp.getFileById(fileId);
  var blob = file.getBlob();
  var base64 = Utilities.base64Encode(blob.getBytes());
  return 'data:' + blob.getContentType() + ';base64,' + base64;
}

var CERTIFY_NOT_FOUND_MESSAGE_ = 'We could not find a certificate for that email and code. Please double-check and try again.';

/**
 * Step 1 of the participant flow: check email and code, and list the
 * certificates this person is due. No images are sent yet.
 *
 * Every certificate type has its own chosen sheet and its own
 * per-(person, type) code (see CertTypes.gs's header comment on why),
 * so the same email+code pair is checked separately against every
 * type's own sheet (findNewStyleRecipientByEmailCode_,
 * CertifyRecipients.gs) rather than assumed to cover all of them at
 * once. In practice a participant almost always arrives via their
 * emailed link, which already names the one certificate it is for (see
 * buildPortalLink_) and so goes straight to buildCertData_ below
 * without needing this step at all - this manual email+code entry path
 * exists for someone who opens the bare portal link directly.
 */
function listCertsForPerson_(ss, email, code) {
  var raw = getConfigMap_(ss);
  var ids = parseCertIds_(raw);
  var results = [];
  var name = '';

  ids.forEach(function (id) {
    var cert = readCertConfig_(raw, id);
    var found = findNewStyleRecipientByEmailCode_(ss, cert, email, code);
    if (!found) return;
    results.push({ id: id, label: cert.label });
    if (!name && cert.nameColumn) {
      var nameCol = findCol_(found.map, cert.nameColumn);
      if (nameCol !== undefined) name = cellToText_(found.row[nameCol]);
    }
  });

  if (results.length === 0) return { ok: false, error: CERTIFY_NOT_FOUND_MESSAGE_ };
  return { ok: true, name: name, certs: results };
}

/** Step 2: everything needed to draw one certificate. Looks the person
 *  up on this certificate type's own chosen sheet, then builds the
 *  field values from its Fields list: a "column" field reads the
 *  matching sheet cell (buildFieldValueLookup_, Fields.gs); a "static"
 *  field is the same fixed text for everyone. Only fields ticked
 *  `used` are drawn. */
function buildCertData_(ss, email, code, certId) {
  var raw = getConfigMap_(ss);
  var cert = requireCert_(raw, certId);
  var found = findNewStyleRecipientByEmailCode_(ss, cert, email, code);
  if (!found) return { ok: false, error: CERTIFY_NOT_FOUND_MESSAGE_ };

  var imageDataUrl = getImageDataUrl_(cert.templateFileId);
  if (!imageDataUrl) {
    return { ok: false, error: 'This certificate template has not been set up yet. Please contact the organisers.' };
  }
  var values = buildFieldValueLookup_(found.row, found.map);
  var fields = cert.fields.filter(function (f) { return f.used; }).map(function (f) {
    var text = f.kind === CERT_FIELD_KIND_STATIC_ ? f.text : cellToText_(values[(f.column || '').toLowerCase()]);
    return {
      field: f.id,
      x: f.x, y: f.y,
      fontSize: f.fontSize,
      color: f.color,
      fontFamily: f.fontFamily,
      align: f.align,
      text: text
    };
  });
  return {
    ok: true,
    certId: cert.id,
    label: cert.label,
    imageDataUrl: imageDataUrl,
    imageWidth: cert.imageWidth,
    imageHeight: cert.imageHeight,
    fields: fields
  };
}

/** Record a first download, after checking the email and code. Rewrites
 *  the "crtfy_<id>" cell itself (markNewStyleDownloaded_,
 *  CertifyRecipients.gs). */
function markDownloaded_(ss, email, code, certId) {
  var raw = getConfigMap_(ss);
  var cert = requireCert_(raw, certId);
  var found = findNewStyleRecipientByEmailCode_(ss, cert, email, code);
  if (!found) return false;
  var didMark = markNewStyleDownloaded_(ss, cert, found.rowNum);
  if (didMark) log_(ss, 'certify', email, 'certificate_downloaded', certId + ' -> ' + email);
  return didMark;
}
