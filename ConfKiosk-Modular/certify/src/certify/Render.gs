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

/** Step 1 of the participant flow: check email and code, and list the
 *  certificates this person is due. No images are sent yet. */
function listCertsForPerson_(ss, email, code) {
  var found = findParticipantByEmailCode_(ss, email, code);
  if (!found) return { ok: false, error: CERTIFY_NOT_FOUND_MESSAGE_ };
  var raw = getConfigMap_(ss);
  var ids = dueCertIds_(found.row, found.map, parseCertIds_(raw));
  if (ids.length === 0) {
    return { ok: false, error: 'No certificate has been issued to you yet. Please contact the organisers.' };
  }
  var nameCol = found.map['Name'];
  return {
    ok: true,
    name: nameCol === undefined ? '' : cellToText_(found.row[nameCol]),
    certs: ids.map(function (id) { return { id: id, label: readCertConfig_(raw, id).label }; })
  };
}

/** Step 2: everything needed to draw one certificate. */
function buildCertData_(ss, email, code, certId) {
  var found = findParticipantByEmailCode_(ss, email, code);
  if (!found) return { ok: false, error: CERTIFY_NOT_FOUND_MESSAGE_ };
  var raw = getConfigMap_(ss);
  if (dueCertIds_(found.row, found.map, parseCertIds_(raw)).indexOf(certId) === -1) {
    return { ok: false, error: 'That certificate has not been issued to you. Please contact the organisers.' };
  }
  var cert = readCertConfig_(raw, certId);
  var imageDataUrl = getImageDataUrl_(cert.templateFileId);
  if (!imageDataUrl) {
    return { ok: false, error: 'This certificate template has not been set up yet. Please contact the organisers.' };
  }
  var values = buildFieldValueLookup_(found.row, found.map);
  var fields = cert.fieldPositions.map(function (f) {
    return {
      field: f.field,
      x: f.x, y: f.y,
      fontSize: f.fontSize || 32,
      color: f.color || '#000000',
      fontFamily: f.fontFamily || 'Arial',
      align: f.align || 'center',
      text: cellToText_(values[(f.field || '').toLowerCase()])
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

/** Record a first download, after checking the email and code. */
function markDownloaded_(ss, email, code, certId) {
  var found = findParticipantByEmailCode_(ss, email, code);
  if (!found) return false;
  var raw = getConfigMap_(ss);
  if (dueCertIds_(found.row, found.map, parseCertIds_(raw)).indexOf(certId) === -1) return false;
  return recordDownload_(ss, certId, email);
}
