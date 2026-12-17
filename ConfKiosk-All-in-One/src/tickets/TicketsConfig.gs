/**
 * TicketsConfig.gs - Tickets' own settings, stored as "tickets.<Key>"
 * rows in the kernel's shared Config tab (see ../kernel/Config.gs's
 * moduleConfig_), matching the pattern already used for Certify and
 * Pulse (see ../../docs/certify.md, ../../docs/pulse.md).
 *
 * Three exceptions, all the kernel's own shared, unprefixed Config
 * rows rather than tickets.-prefixed ones (see ../kernel/Config.gs's
 * KERNEL_CONFIG_KEYS_): AdminDeploymentUrl - there is exactly one
 * admin deployment for the whole combined project (see
 * ../../docs/ARCHITECTURE.md "Admin identity"), the same URL Tickets'
 * denial page already needed to show a visitor who isn't an admin;
 * and EventName/OrganiserName/ReplyToEmail (read here as config.
 * EventName/config.SenderName/config.ReplyTo, Tickets' own field
 * names, for every call site below unchanged) - every module reads
 * and writes these same three rows now, and TICKETS_CONFIG_KEYS_ below
 * no longer seeds a tickets.EventName/tickets.SenderName/
 * tickets.ReplyTo copy of its own at all (see docs/ARCHITECTURE.md
 * "Tab and Config-key prefixing"); Certify and Pulse made the same
 * change. A Sheet set up before this version still has the old
 * per-module rows; the kernel's cleanupLegacySharedConfigKeys_ removes
 * them the next time setupEverything() runs.
 */

/** Every Config key Tickets understands, with its starting value and a plain-language note. */
var TICKETS_CONFIG_KEYS_ = [
  ['MaxRegistrationsShown', 200, 'A soft cap shown on the admin page (not enforced).'],
  ['EmailIntro', 'Your registration for {{eventName}} is confirmed.', "The confirmation email's opening line. Plain text only. {{name}} and {{eventName}} are replaced automatically."],
  ['EmailNote', '', 'Optional extra line shown right after EmailIntro - parking info, a sponsor thank-you, whatever is useful. Leave blank to omit it entirely. Same tokens as EmailIntro.'],
  ['PaymentQrFileId', '', 'The Google Drive file ID of the uploaded payment QR code image (see docs/tickets.md "Payment QR image storage"). Set automatically by the admin page\'s QR upload button - do not hand-edit. Blank means no QR image has been uploaded yet.'],
  ['DriveUploadsFolderId', '', 'The Google Drive folder admin-uploaded files (the payment QR image today) are stored in. Created automatically the first time an admin uploads a QR image - do not hand-edit.'],
  ['PaymentInstructions', 'Scan this QR code with any UPI app to pay the amount shown, then enter the payment reference number and the UPI ID or phone number you paid from below.', 'Plain-text instructions shown above the payment QR code on the registration page.'],
  ['PaymentDelayHours', 24, 'How many hours after an admin verifies a payment a registrant should expect their ticket email. Shown on the "payment submitted" confirmation screen.'],
  ['SupportEmail', '', 'Contact email shown to registrants if they do not receive their ticket within PaymentDelayHours. Blank falls back to ReplyTo.'],
  ['CheckinMode', 'single', '"single" or "multi". single = one shared CheckedIn column, exactly as before this setting existed - the default, and what every event stays on until deliberately switched. multi = a separate "CheckedIn: <date>" / "CheckedInAt: <date>" pair of columns per date listed in CheckinDates, so the same registrant can be checked in separately on each day. Set from the admin page\'s Event settings (a Single/Multi check-in toggle), not hand-edited here.'],
  ['CheckinDates', '[]', "multi mode only: the event's own dates (yyyy-mm-dd), as a JSON array, e.g. [\"2026-12-13\",\"2026-12-14\"]. Set from the admin page's Event settings (pick each day, 'Add another day' for more), not hand-edited here - order does not matter, since it is always read back deduplicated and sorted."]
];

function ticketsGetConfig_(ss) {
  var config = {};
  TICKETS_CONFIG_KEYS_.forEach(function (k) { config[k[0]] = k[1]; });
  var rawAll = getConfigMap_(ss);
  var raw = moduleConfig_(rawAll, 'tickets.');
  Object.keys(raw).forEach(function (key) { config[key] = raw[key]; });
  config.EventName = rawAll.EventName || '';
  config.SenderName = rawAll.OrganiserName || '';
  config.ReplyTo = rawAll.ReplyToEmail || '';
  config.AdminDeploymentUrl = rawAll.AdminDeploymentUrl || '';
  return config;
}

/**
 * Pure: cleans up a list of yyyy-mm-dd strings - drops anything not
 * shaped like a real calendar date, removes duplicates, and returns
 * them sorted ascending. The admin page's per-day date pickers can be
 * filled in in any order (or left with a stray duplicate from "Add
 * another day"), so both ticketsAdminSaveSettings (before writing)
 * and ticketsGetEventDates_ (every time it reads) run the list
 * through this, so neither needs to trust the other to have already
 * done so.
 */
function ticketsNormalizeCheckinDates_(list) {
  var seen = {};
  var out = [];
  (Array.isArray(list) ? list : []).forEach(function (raw) {
    var s = (raw === undefined || raw === null) ? '' : String(raw).trim();
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (!m) return;
    var y = Number(m[1]), mo = Number(m[2]), da = Number(m[3]);
    var d = new Date(y, mo - 1, da);
    // new Date() silently rolls an out-of-range day/month over (e.g.
    // 2026-02-30 becomes 2 March) rather than producing an Invalid
    // Date, so checking isNaN alone would let a bad date like that
    // through - reject anything the round trip doesn't match exactly.
    if (d.getFullYear() !== y || d.getMonth() !== mo - 1 || d.getDate() !== da) return;
    if (!seen[s]) { seen[s] = true; out.push(s); }
  });
  out.sort();
  return out;
}

/** Pure: config.CheckinDates (the Config cell's raw JSON-array text, or
 *  already an array) -> a cleaned, deduplicated, sorted date list.
 *  Invalid/unparseable JSON is treated the same as no dates at all. */
function ticketsParseCheckinDatesJson_(raw) {
  var arr = [];
  if (Array.isArray(raw)) {
    arr = raw;
  } else if (raw) {
    try {
      var parsed = JSON.parse(String(raw));
      if (Array.isArray(parsed)) arr = parsed;
    } catch (err) { arr = []; }
  }
  return ticketsNormalizeCheckinDates_(arr);
}

/**
 * The configured list of event dates (yyyy-MM-dd strings, sorted,
 * deduplicated), from CheckinMode + CheckinDates. Returns [] for a
 * single-day event - CheckinMode not "multi", or CheckinDates empty -
 * which is the signal every other multi-day check-in helper
 * (ticketsSetup_, CheckIn.gs, ticketsAdminListRegistrations) uses to
 * fall back to the original single CheckedIn/CheckedInAt/CheckedInBy
 * columns, so an organiser who never switches on multi check-in sees
 * no change at all.
 */
function ticketsGetEventDates_(ss) {
  var config = ticketsGetConfig_(ss);
  if (String(config.CheckinMode || 'single').trim().toLowerCase() !== 'multi') return [];
  return ticketsParseCheckinDatesJson_(config.CheckinDates);
}

/**
 * Same list as ticketsGetEventDates_, but each entry paired with a
 * short human label ("Day 1 - 13 Dec") for the check-in page's day
 * selector and the admin page's per-day columns - computed
 * server-side (not left to client-side Date parsing) so the label
 * always matches the project's Asia/Kolkata timezone regardless of
 * the visitor's own device/browser timezone.
 */
function ticketsGetEventDateOptions_(ss) {
  return ticketsGetEventDates_(ss).map(function (iso, i) {
    var d = new Date(iso + 'T00:00:00');
    return { date: iso, label: 'Day ' + (i + 1) + ' - ' + Utilities.formatDate(d, 'Asia/Kolkata', 'd MMM') };
  });
}

/**
 * Pure: parses a "data:image/<type>;base64,<data>" string (what the
 * admin page's file picker sends, via the browser's FileReader) into
 * its mime type, base64 payload and a file extension to save it under
 * - or null if the string is not shaped like an image data URI at all.
 * Used by ticketsAdminSavePaymentQr (Admin.gs) and
 * migratePaymentQrToDrive_ (Setup.gs) before handing the decoded bytes
 * to Drive, which is the one part of that flow that needs
 * Apps-Script-only Utilities/Drive calls and so cannot live here.
 */
function ticketsExtractDataUriParts_(dataUri) {
  var s = (dataUri === undefined || dataUri === null) ? '' : String(dataUri).trim();
  var m = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/.exec(s);
  if (!m) return null;
  var mimeType = m[1];
  var subtype = mimeType.split('/')[1] || 'png';
  var extensionMap = { jpeg: 'jpg', png: 'png', webp: 'webp', gif: 'gif' };
  return { mimeType: mimeType, base64: m[2], extension: extensionMap[subtype] || subtype };
}

/**
 * Pure: a Drive file ID -> the public, directly-embeddable image URL
 * used on the registration page (and the admin page's own preview),
 * or '' if no file ID is set yet - the same signal "no QR uploaded"
 * used everywhere else. Relies on the file already being shared
 * "Anyone with the link" (see Admin.gs's ticketsUploadPaymentQrBlob_) -
 * this function only builds the URL string, it does not check or set
 * sharing itself.
 */
function ticketsPaymentQrImageUrl_(fileId) {
  var id = (fileId === undefined || fileId === null) ? '' : String(fileId).trim();
  if (!id) return '';
  // drive.google.com/uc?export=view stopped reliably embedding as an <img>
  // some time ago (Google began returning 403 Forbidden for many files) -
  // the thumbnail endpoint below is the current working replacement for
  // inline display; sz=w1000 keeps it large enough to stay scannable.
  return 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(id) + '&sz=w1000';
}

if (typeof module !== 'undefined') {
  module.exports = {
    ticketsNormalizeCheckinDates_: ticketsNormalizeCheckinDates_,
    ticketsParseCheckinDatesJson_: ticketsParseCheckinDatesJson_,
    ticketsExtractDataUriParts_: ticketsExtractDataUriParts_,
    ticketsPaymentQrImageUrl_: ticketsPaymentQrImageUrl_
  };
}
