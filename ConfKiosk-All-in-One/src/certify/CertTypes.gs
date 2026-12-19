/**
 * CertTypes.gs - certificate types, their Config keys and the
 * data-driven field list each one carries.
 *
 * Pure logic with no Apps Script calls, so it is unit-tested under Node
 * (see test/cert-types.test.js).
 *
 * A certificate type (Participation, Talk, Volunteer and so on) has:
 *   - an id, a short lower-case word such as "volunteer"
 *   - Config keys:  certify.<id>.Label, .TemplateFileId, .ImageWidth,
 *                   .ImageHeight, .Fields, .EmailSubject, .EmailBody
 *   - three more Config keys chosen once at creation and never changed
 *     afterwards - .SourceSheet, .NameColumn, .EmailColumn - naming
 *     whichever sheet and Name/Email columns an admin picked for that
 *     type. SourceSheet and EmailColumn are mandatory; NameColumn is
 *     optional (left blank for a certificate with no personalisation at
 *     all, e.g. a single thank-you card sent to everyone).
 *   - its own "crtfy_<id>" column on that sheet (see
 *     CertifyRecipients.gs), whose single cell carries its whole
 *     lifecycle as plain text: False (don't send) -> True (send,
 *     pending) -> a generated code (sent) -> "Downloaded - <code>"
 *     (downloaded).
 *   - a Fields list (.Fields, JSON): every field an admin has added for
 *     this certificate's design, each either bound to a sheet column or
 *     a fixed static text, independently ticked for use on the design
 *     canvas and independently positioned there (see parseCertFields_
 *     below and docs/certify.md "Certify field-list redesign"). The
 *     same column may be added more than once, each as its own
 *     independent entry with its own position - useful when one value
 *     (a person's name, say) needs to appear in more than one place on
 *     the certificate.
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
 *
 * There used to be an older, "old-style" certificate model (one shared
 * Participants tab, a certify.<id> checkbox column, a shared Code
 * column and a separate Certify_Issued bookkeeping tab) alongside this
 * one. It was retired entirely on 2026-12-18, since nothing was still
 * relying on it - see docs/certify.md "Certify recipient redesign" and
 * "Old-style Certify retired" for the full history. Every certificate
 * type, without exception, now works the way this file describes.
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
  fields: 'Fields',
  emailSubject: 'EmailSubject',
  emailBody: 'EmailBody'
};

// The Config fields stored as JSON text rather than a plain value.
var CERT_JSON_PATCH_FIELDS_ = { fields: true };

// The three source-mapping keys a type is frozen with at creation.
// Deliberately NOT part of CERT_PATCH_KEYS_: saveCert_ must never be
// able to change these after the fact (see addCert_ in CertConfig.gs,
// the only place that writes them).
var CERT_SOURCE_KEYS_ = {
  sourceSheet: 'SourceSheet',
  nameColumn: 'NameColumn',
  emailColumn: 'EmailColumn'
};

// The text a certificate cell carries once downloaded, with the
// generated code appended - see parseCertCellState_ below.
var CERTIFY_DOWNLOADED_PREFIX_ = 'Downloaded - ';

// A field-list entry's two kinds: bound to a sheet column, or a fixed
// static text the same for every certificate of this type.
var CERT_FIELD_KIND_COLUMN_ = 'column';
var CERT_FIELD_KIND_STATIC_ = 'static';

// Style defaults filled in for a field entry missing any of these -
// keeps an older or hand-edited Fields cell from leaving a gap.
var CERT_FIELD_STYLE_DEFAULTS_ = { fontSize: 32, color: '#1a1a1a', fontFamily: 'Inter', align: 'center' };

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

/** This certificate type's own flag column header, on whichever sheet
 *  it was pointed at - found and written by header text only, never by
 *  position, so it can sit on another module's sheet without clashing. */
function newStyleFlagColumn_(id) { return 'crtfy_' + id; }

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

/**
 * One field-list entry's defaults filled in, tolerant of a hand-edited
 * or otherwise incomplete Config cell: `kind` defaults to "column" (a
 * blank/unknown kind is read as a plain column field), `id` is dropped
 * entirely if missing (parseCertFields_ below then discards the whole
 * entry, since a field with no stable id cannot be positioned or
 * re-ticked reliably). Position/style fields are only kept, with gaps
 * filled from CERT_FIELD_STYLE_DEFAULTS_, while the entry is ticked
 * (`used: true`) - an unticked entry carries no position, so re-ticking
 * it is deliberately treated as placing a brand new field (see
 * docs/certify.md "Certify field-list redesign").
 */
function normalizeCertField_(raw) {
  raw = raw || {};
  var kind = raw.kind === CERT_FIELD_KIND_STATIC_ ? CERT_FIELD_KIND_STATIC_ : CERT_FIELD_KIND_COLUMN_;
  var entry = {
    id: raw.id === undefined || raw.id === null ? '' : raw.id.toString(),
    kind: kind,
    used: !!raw.used
  };
  if (kind === CERT_FIELD_KIND_STATIC_) {
    entry.text = raw.text === undefined || raw.text === null ? '' : raw.text.toString();
  } else {
    entry.column = raw.column === undefined || raw.column === null ? '' : raw.column.toString();
  }
  if (entry.used) {
    entry.x = Number(raw.x) || 0;
    entry.y = Number(raw.y) || 0;
    Object.keys(CERT_FIELD_STYLE_DEFAULTS_).forEach(function (k) {
      entry[k] = raw[k] === undefined || raw[k] === '' ? CERT_FIELD_STYLE_DEFAULTS_[k] : raw[k];
    });
  }
  return entry;
}

/** The Fields Config cell -> an array of normalised field entries, []
 *  if missing, unparsable, or every entry lacked a usable id. */
function parseCertFields_(value) {
  var arr = parseJsonArray_(value);
  if (!arr) return [];
  return arr.map(normalizeCertField_).filter(function (f) { return f.id; });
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
    fields: parseCertFields_(g('Fields')),
    emailSubject: g('EmailSubject') || DEFAULT_EMAIL_SUBJECT_,
    emailBody: g('EmailBody') || DEFAULT_EMAIL_BODY_,
    // Frozen at creation, never patched - see CERT_SOURCE_KEYS_ above.
    sourceSheet: g('SourceSheet'),
    nameColumn: g('NameColumn'),
    emailColumn: g('EmailColumn')
  };
}

/** Config rows for freezing a type's source at creation - throws unless
 *  sourceSheet and emailColumn are both given and non-blank (nameColumn
 *  is optional: leave it blank for a certificate with no
 *  personalisation at all). Never used after creation: there is
 *  deliberately no way to repoint an existing type's source - see
 *  docs/certify.md "Certify recipient redesign" for why (it is the
 *  agreed fix for the orphaned-column risk of a sheet changing under
 *  an already-issued certificate type). */
function certSourceToRaw_(id, source) {
  var sheet = ((source && source.sourceSheet) || '').toString().trim();
  var nameCol = ((source && source.nameColumn) || '').toString().trim();
  var emailCol = ((source && source.emailColumn) || '').toString().trim();
  if (!sheet || !emailCol) {
    throw new Error('Choose an input sheet and its Email column before creating a certificate type.');
  }
  var out = {};
  out[certKey_(id, CERT_SOURCE_KEYS_.sourceSheet)] = sheet;
  out[certKey_(id, CERT_SOURCE_KEYS_.nameColumn)] = nameCol;
  out[certKey_(id, CERT_SOURCE_KEYS_.emailColumn)] = emailCol;
  return out;
}

/** Turn an admin's changes to one certificate type into Config rows
 *  { 'certify.<id>.Key': value }. Only known fields are accepted, and
 *  the Fields list is stored as JSON text. */
function certPatchToRaw_(id, patch) {
  var out = {};
  Object.keys(CERT_PATCH_KEYS_).forEach(function (field) {
    if (!patch || patch[field] === undefined) return;
    var value = patch[field];
    if (CERT_JSON_PATCH_FIELDS_[field]) {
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

/**
 * Reads a "crtfy_<id>" cell's whole lifecycle from its one plain-text
 * value: { state: 'false' | 'true' | 'sent' | 'downloaded', code: null
 * or the generated code }. False/True are matched case-insensitively
 * and whitespace-trimmed (an admin typing "true" or " TRUE " both
 * work), since those two are the only states a person ever hand-types;
 * blank is treated the same as False. "Downloaded - <code>" and a bare
 * code are matched exactly, since both are always written by Certify
 * itself, never hand-typed. Anything that is not blank, not a
 * True/False spelling and does not start with the "Downloaded - "
 * prefix is read as a bare generated code (state "sent") - this is
 * deliberate: it is what every code value looks like once a pending
 * "True" has been replaced by certifySendCertificateEmails_.
 */
function parseCertCellState_(raw) {
  var trimmed = (raw === undefined || raw === null ? '' : raw.toString()).trim();
  var lower = trimmed.toLowerCase();
  if (trimmed === '' || lower === 'false') return { state: 'false', code: null };
  if (lower === 'true') return { state: 'true', code: null };
  if (trimmed.indexOf(CERTIFY_DOWNLOADED_PREFIX_) === 0) {
    return { state: 'downloaded', code: trimmed.slice(CERTIFY_DOWNLOADED_PREFIX_.length).trim() };
  }
  return { state: 'sent', code: trimmed };
}

/** The text a "crtfy_<id>" cell is rewritten to on first download. */
function certCellForDownloaded_(code) { return CERTIFY_DOWNLOADED_PREFIX_ + code; }

/** The personal link emailed to a participant. */
function buildPortalLink_(baseUrl, certId, email, code, eventId) {
  // module=certify is what routes the kernel's own doGet dispatcher
  // (kernel/Web.gs) to certifyDoGet_ at all - without it the kernel shows
  // its own landing page instead, and the prefill below never runs. The
  // admin pastes the bare "Anyone" deployment URL as the Participant
  // Portal URL (AdminPanel.html's own placeholder says so), so this
  // function is the only place that can add it (found missing entirely
  // during real testing, 2026-12-19 - every certificate link ever built
  // was affected).
  var link = baseUrl + (baseUrl.indexOf('?') === -1 ? '?' : '&') +
    'module=certify' +
    '&cert=' + encodeURIComponent(certId) +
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
    CERTIFY_DOWNLOADED_PREFIX_: CERTIFY_DOWNLOADED_PREFIX_,
    CERT_FIELD_KIND_COLUMN_: CERT_FIELD_KIND_COLUMN_,
    CERT_FIELD_KIND_STATIC_: CERT_FIELD_KIND_STATIC_,
    isValidCertId_: isValidCertId_,
    slugifyCertId_: slugifyCertId_,
    uniqueCertId_: uniqueCertId_,
    certKey_: certKey_,
    newStyleFlagColumn_: newStyleFlagColumn_,
    parseCertIds_: parseCertIds_,
    readSettings_: readSettings_,
    normalizeCertField_: normalizeCertField_,
    parseCertFields_: parseCertFields_,
    readCertConfig_: readCertConfig_,
    certPatchToRaw_: certPatchToRaw_,
    certSourceToRaw_: certSourceToRaw_,
    settingsPatchToRaw_: settingsPatchToRaw_,
    findCol_: findCol_,
    parseCertCellState_: parseCertCellState_,
    certCellForDownloaded_: certCellForDownloaded_,
    buildPortalLink_: buildPortalLink_
  };
}
