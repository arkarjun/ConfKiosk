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
 * Old-style types still share one Participants row and one Code
 * column across every type due to that person, exactly as before -
 * findParticipantByEmailCode_ + dueCertIds_, unchanged. New-style
 * types are different by design: each has its own chosen sheet and
 * its own per-(person, type) code (see CertTypes.gs's header comment
 * on why), so the same email+code pair is checked separately against
 * every new-style type's own sheet (findNewStyleRecipientByEmailCode_,
 * CertifyRecipients.gs) rather than assumed to cover all of them at
 * once. In practice a participant almost always arrives via their
 * emailed link, which already names the one certificate it is for
 * (see buildPortalLink_) and so goes straight to buildCertData_ below
 * without needing this step at all - this manual email+code entry
 * path exists for someone who opens the bare portal link directly.
 */
function listCertsForPerson_(ss, email, code) {
  var raw = getConfigMap_(ss);
  var ids = parseCertIds_(raw);
  var results = [];
  var name = '';
  var matchedAnything = false;

  var foundOld = findParticipantByEmailCode_(ss, email, code);
  if (foundOld) {
    matchedAnything = true;
    var dueOld = dueCertIds_(foundOld.row, foundOld.map, ids).filter(function (id) {
      return !isNewStyleCert_(readCertConfig_(raw, id));
    });
    dueOld.forEach(function (id) { results.push({ id: id, label: readCertConfig_(raw, id).label }); });
    var nameCol = foundOld.map['Name'];
    if (!name && nameCol !== undefined) name = cellToText_(foundOld.row[nameCol]);
  }

  ids.forEach(function (id) {
    var cert = readCertConfig_(raw, id);
    if (!isNewStyleCert_(cert)) return;
    var foundNew = findNewStyleRecipientByEmailCode_(ss, cert, email, code);
    if (!foundNew) return;
    matchedAnything = true;
    results.push({ id: id, label: cert.label });
    if (!name) {
      var nameColNew = findCol_(foundNew.map, cert.nameColumn);
      if (nameColNew !== undefined) name = cellToText_(foundNew.row[nameColNew]);
    }
  });

  if (!matchedAnything) return { ok: false, error: CERTIFY_NOT_FOUND_MESSAGE_ };
  if (results.length === 0) {
    return { ok: false, error: 'No certificate has been issued to you yet. Please contact the organisers.' };
  }
  return { ok: true, name: name, certs: results };
}

/** Step 2: everything needed to draw one certificate. Branches by
 *  isNewStyleCert_ for where to look the person up (the fixed
 *  Participants tab, or this type's own chosen sheet), then builds
 *  the field values the same way either way, since
 *  buildFieldValueLookup_ (Fields.gs) takes the same { row, map }
 *  shape regardless of which sheet it came from. */
function buildCertData_(ss, email, code, certId) {
  var raw = getConfigMap_(ss);
  var cert = requireCert_(raw, certId);
  var found;
  if (isNewStyleCert_(cert)) {
    found = findNewStyleRecipientByEmailCode_(ss, cert, email, code);
    if (!found) return { ok: false, error: CERTIFY_NOT_FOUND_MESSAGE_ };
  } else {
    found = findParticipantByEmailCode_(ss, email, code);
    if (!found) return { ok: false, error: CERTIFY_NOT_FOUND_MESSAGE_ };
    if (dueCertIds_(found.row, found.map, parseCertIds_(raw)).indexOf(certId) === -1) {
      return { ok: false, error: 'That certificate has not been issued to you. Please contact the organisers.' };
    }
  }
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

/** Record a first download, after checking the email and code. For a
 *  new-style type this rewrites the "crtfy_<id>" cell itself
 *  (markNewStyleDownloaded_, CertifyRecipients.gs) rather than calling
 *  recordDownload_, which only ever writes to the old-style
 *  Certify_Issued tab. */
function markDownloaded_(ss, email, code, certId) {
  var raw = getConfigMap_(ss);
  var cert = requireCert_(raw, certId);
  if (isNewStyleCert_(cert)) {
    var foundNew = findNewStyleRecipientByEmailCode_(ss, cert, email, code);
    if (!foundNew) return false;
    var didMark = markNewStyleDownloaded_(ss, cert, foundNew.rowNum);
    if (didMark) log_(ss, 'certify', email, 'certificate_downloaded', certId + ' -> ' + email);
    return didMark;
  }
  var found = findParticipantByEmailCode_(ss, email, code);
  if (!found) return false;
  if (dueCertIds_(found.row, found.map, parseCertIds_(raw)).indexOf(certId) === -1) return false;
  return recordDownload_(ss, certId, email);
}
