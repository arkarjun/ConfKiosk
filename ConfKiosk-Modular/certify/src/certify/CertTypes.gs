/**
 * CertTypes.gs - certificate types, their Config keys and their
 * Participants columns.
 *
 * Pure logic with no Apps Script calls, so it is unit-tested under Node
 * (see test/cert-types.test.js).
 *
 * A certificate type (Participation, Talk, Volunteer and so on) has:
 *   - an id, a short lower-case word such as "volunteer"
 *   - Config keys:  certify.<id>.Label, .TemplateFileId, .ImageWidth,
 *                   .ImageHeight, .FieldPositions, .SelectedFields,
 *                   .EmailSubject, .EmailBody
 *   - a Participants column headed  certify.<id>  holding TRUE to issue
 *     that certificate to that person (FALSE or empty means do not issue)
 * The list of types is the Config key  certify.certs  (comma separated).
 * Event-wide settings: eventName, emailFromName and replyToEmail are
 * the kernel's own shared, unprefixed EventName/OrganiserName/
 * ReplyToEmail rows (see ../kernel/Config.gs's KERNEL_CONFIG_KEYS_) -
 * every module reads and writes these same three rows directly, so a
 * change on one module's admin page is visible on every other's too.
 * Only  certify.PortalUrl  is still Certify's own row, since it has no
 * kernel equivalent (see docs/ARCHITECTURE.md "Tab and Config-key
 * prefixing" for the fuller history - this replaces an earlier choice
 * to keep all four as Certify's own, independently-editable rows).
 */

var CERT_PREFIX_ = 'certify.';

var DEFAULT_EMAIL_SUBJECT_ = 'Your {{CertificateName}} certificate for {{EventName}}';
var DEFAULT_EMAIL_BODY_ =
  'Hi {{Name}},\n\n' +
  'Thank you for being part of {{EventName}}.\n' +
  'You can download your {{CertificateName}} certificate here:\n{{PortalLink}}\n\n' +
  'If asked, your access code is: {{Code}}\n\nRegards';

// The fields an admin may change on one certificate type, mapped to the
// Config key suffix they are stored under. Anything else is ignored.
var CERT_PATCH_KEYS_ = {
  label: 'Label',
  templateFileId: 'TemplateFileId',
  imageWidth: 'ImageWidth',
  imageHeight: 'ImageHeight',
  fieldPositions: 'FieldPositions',
  selectedFields: 'SelectedFields',
  emailSubject: 'EmailSubject',
  emailBody: 'EmailBody'
};

// eventName/emailFromName/replyToEmail map to the kernel's own
// unprefixed Config rows (no certify. prefix); portalUrl has no
// kernel equivalent, so it stays Certify's own certify.PortalUrl row.
var SETTINGS_KERNEL_KEYS_ = {
  eventName: 'EventName',
  emailFromName: 'OrganiserName',
  replyToEmail: 'ReplyToEmail'
};
var SETTINGS_OWN_KEYS_ = {
  portalUrl: 'PortalUrl'
};

function isValidCertId_(id) {
  return typeof id === 'string' && id.length <= 32 && /^[a-z0-9][a-z0-9_-]*$/.test(id);
}

/** "Volunteer Team!" -> "volunteer-team". Never empty. */
function slugifyCertId_(label) {
  var s = (label || '').toString().toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28)
    .replace(/-+$/g, '');
  return s || 'certificate';
}

/** A slug for `label` that is not already in `existingIds`. */
function uniqueCertId_(label, existingIds) {
  var base = slugifyCertId_(label);
  var id = base, n = 2;
  while ((existingIds || []).indexOf(id) !== -1) {
    id = base + '-' + n;
    n++;
  }
  return id;
}

function certKey_(id, name) { return CERT_PREFIX_ + id + '.' + name; }
function certColumn_(id) { return CERT_PREFIX_ + id; }

/**
 * The one function another module may call directly, not through a
 * kernel seam, to find out what certificate types exist here - an
 * intentional, documented exception to every module otherwise keeping
 * to itself. Used by Tickets to offer one TRUE/FALSE flag column per
 * certificate type on its own Registrations tab (see
 * src/tickets/Setup.gs), so an admin can mark a registrant for a
 * certificate without the two modules being wired together any more
 * than this one read. Any caller must guard it with
 * `typeof certifyGetCertTypesForIntegration_ === 'function'` first, the
 * same way the kernel guards its own module seams, so a build without
 * Certify installed keeps working unchanged. Returns [] if Certify has
 * never been set up or has no certificate types yet. Deliberately just
 * { id, label } - not the full readCertConfig_ shape - since nothing
 * outside this module needs a certificate type's template, fields or
 * email text.
 */
function certifyGetCertTypesForIntegration_(ss) {
  var raw = getConfigMap_(ss);
  return parseCertIds_(raw).map(function (id) {
    return { id: id, label: rawText_(raw, certKey_(id, 'Label')) || id };
  });
}

/** True for a Participants header that belongs to Certify ("certify.x"). */
function isCertColumn_(header) {
  return (header || '').toString().trim().toLowerCase().indexOf(CERT_PREFIX_) === 0;
}

/** Certificate type ids from the raw Config map, in listed order,
 *  ignoring anything invalid or repeated. */
function parseCertIds_(raw) {
  var text = raw && raw[CERT_PREFIX_ + 'certs'];
  var seen = {}, ids = [];
  (text === undefined || text === null ? '' : text.toString()).split(',').forEach(function (part) {
    var id = part.trim();
    if (isValidCertId_(id) && !seen[id]) { seen[id] = true; ids.push(id); }
  });
  return ids;
}

function parseJsonArray_(value) {
  if (Array.isArray(value)) return value;
  if (!value) return null;
  try {
    var parsed = JSON.parse(value.toString());
    return Array.isArray(parsed) ? parsed : null;
  } catch (err) { return null; }
}

function rawText_(raw, key) {
  var v = raw[key];
  return v === undefined || v === null ? '' : v.toString();
}

/** Event-wide settings from the raw Config map. */
function readSettings_(raw) {
  var out = {};
  Object.keys(SETTINGS_KERNEL_KEYS_).forEach(function (field) {
    out[field] = rawText_(raw, SETTINGS_KERNEL_KEYS_[field]);
  });
  Object.keys(SETTINGS_OWN_KEYS_).forEach(function (field) {
    out[field] = rawText_(raw, CERT_PREFIX_ + SETTINGS_OWN_KEYS_[field]);
  });
  return out;
}

/** One certificate type's settings from the raw Config map, with defaults. */
function readCertConfig_(raw, id) {
  function g(name) { return rawText_(raw, certKey_(id, name)); }
  return {
    id: id,
    label: g('Label') || id,
    templateFileId: g('TemplateFileId'),
    imageWidth: Number(g('ImageWidth')) || 1200,
    imageHeight: Number(g('ImageHeight')) || 850,
    fieldPositions: parseJsonArray_(g('FieldPositions')) || [],
    // null means "never chosen": the Admin panel then falls back to the
    // fields that already have positions, or every non-system column.
    selectedFields: parseJsonArray_(g('SelectedFields')),
    emailSubject: g('EmailSubject') || DEFAULT_EMAIL_SUBJECT_,
    emailBody: g('EmailBody') || DEFAULT_EMAIL_BODY_
  };
}

/** Turn an admin's changes to one certificate type into Config rows
 *  { 'certify.<id>.Key': value }. Only known fields are accepted, and the
 *  two list fields are stored as JSON text. */
function certPatchToRaw_(id, patch) {
  var out = {};
  Object.keys(CERT_PATCH_KEYS_).forEach(function (field) {
    if (!patch || patch[field] === undefined) return;
    var value = patch[field];
    if (field === 'fieldPositions' || field === 'selectedFields') {
      value = value === null ? '' : JSON.stringify(value);
    }
    out[certKey_(id, CERT_PATCH_KEYS_[field])] = value;
  });
  return out;
}

function settingsPatchToRaw_(patch) {
  var out = {};
  if (!patch) return out;
  Object.keys(SETTINGS_KERNEL_KEYS_).forEach(function (field) {
    if (patch[field] === undefined) return;
    out[SETTINGS_KERNEL_KEYS_[field]] = patch[field];
  });
  Object.keys(SETTINGS_OWN_KEYS_).forEach(function (field) {
    if (patch[field] === undefined) return;
    out[CERT_PREFIX_ + SETTINGS_OWN_KEYS_[field]] = patch[field];
  });
  return out;
}

/** Cell value -> is this certificate issued? TRUE (or the text "true" or
 *  "yes") issues it; FALSE and empty do not. */
function isTruthyFlag_(value) {
  if (value === true) return true;
  var s = (value === undefined || value === null ? '' : value.toString()).trim().toLowerCase();
  return s === 'true' || s === 'yes';
}

/** Case-insensitive column lookup in a header map ({header: index}).
 *  Returns the column index, or undefined when there is no such header. */
function findCol_(headerMap, name) {
  var want = (name || '').toString().trim().toLowerCase();
  var keys = Object.keys(headerMap);
  for (var i = 0; i < keys.length; i++) {
    if (keys[i].toLowerCase() === want) return headerMap[keys[i]];
  }
  return undefined;
}

/** Which of `certIds` this participant row is due, by their flag columns. */
function dueCertIds_(rowArray, headerMap, certIds) {
  return certIds.filter(function (id) {
    var col = findCol_(headerMap, certColumn_(id));
    return col !== undefined && isTruthyFlag_(rowArray[col]);
  });
}

/** The personal link emailed to a participant. */
function buildPortalLink_(baseUrl, certId, email, code, eventId) {
  var link = baseUrl + (baseUrl.indexOf('?') === -1 ? '?' : '&') +
    'cert=' + encodeURIComponent(certId) +
    '&email=' + encodeURIComponent(email) +
    '&code=' + encodeURIComponent(code);
  if (eventId) link += '&event=' + encodeURIComponent(eventId);
  return link;
}

if (typeof module !== 'undefined') {
  module.exports = {
    CERT_PREFIX_: CERT_PREFIX_,
    DEFAULT_EMAIL_SUBJECT_: DEFAULT_EMAIL_SUBJECT_,
    DEFAULT_EMAIL_BODY_: DEFAULT_EMAIL_BODY_,
    isValidCertId_: isValidCertId_,
    slugifyCertId_: slugifyCertId_,
    uniqueCertId_: uniqueCertId_,
    certKey_: certKey_,
    certColumn_: certColumn_,
    isCertColumn_: isCertColumn_,
    parseCertIds_: parseCertIds_,
    readSettings_: readSettings_,
    readCertConfig_: readCertConfig_,
    certPatchToRaw_: certPatchToRaw_,
    settingsPatchToRaw_: settingsPatchToRaw_,
    isTruthyFlag_: isTruthyFlag_,
    findCol_: findCol_,
    dueCertIds_: dueCertIds_,
    buildPortalLink_: buildPortalLink_
  };
}
