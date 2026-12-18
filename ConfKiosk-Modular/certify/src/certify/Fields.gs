/**
 * Fields.gs - data-driven field discovery.
 *
 * The set of fields you can position on a certificate is NOT hardcoded.
 * Any column in the Participants tab that is not one of the reserved
 * columns below is automatically offered as a positionable field in the
 * Admin panel. Want a certificate with "Team Name" or "Hours Completed"
 * or "Certificate Number"? Just add that column to Participants - no code
 * changes needed.
 *
 * Reserved: Email and Code, any column headed "certify.<id>" (the
 * per-certificate checkbox columns), and the bookkeeping columns that
 * older versions kept on this tab (now held in the Certify_Issued tab).
 * Those old columns are still recognised so an upgraded Sheet does not
 * offer them as certificate fields.
 *
 * isSystemColumn_/getSheetHeaders_ above are old-style only, and stay
 * exactly as they were: they always mean the fixed Participants tab.
 * isSystemColumnFor_/getSheetHeadersFor_ below are the new-style
 * equivalent, generalised to whichever sheet a certificate type was
 * pointed at: reserved there is that type's own Email-mapped column
 * and any "crtfy_" column (its own, or another co-located type's, if
 * more than one new-style type shares a sheet) - never the
 * Name-mapped column, which stays offered as a field, same as
 * Participants' own Name column always has been.
 */

var SYSTEM_COLUMNS_ = [
  'Email', 'Code',
  'SendEmail', 'EmailStatus', 'SentDate', 'Downloaded', 'FirstDownloadDate'
];

function isSystemColumn_(header) {
  var h = (header || '').toString().trim().toLowerCase();
  if (h.indexOf('certify.') === 0) return true;
  return SYSTEM_COLUMNS_.some(function (c) { return c.toLowerCase() === h; });
}

/** Every column header in the Participants tab, in sheet order, each
 *  flagged `system: true` if it is reserved. Powers the Admin panel's
 *  "which columns go on the certificate" picker. */
function getSheetHeaders_(participantsSheet) {
  var map = getHeaderMap_(participantsSheet);
  return Object.keys(map)
    .sort(function (a, b) { return map[a] - map[b]; })
    .map(function (h) { return { name: h, system: isSystemColumn_(h) }; });
}

/** Lowercase-keyed lookup of one row's values, keyed by header text, for
 *  matching against FieldPositions entries (which store the exact header
 *  text as `field`, matched case-insensitively so casing changes in the
 *  sheet do not break existing saved positions). */
function buildFieldValueLookup_(rowArray, headerMap) {
  var values = {};
  Object.keys(headerMap).forEach(function (header) {
    values[header.toLowerCase()] = rowArray[headerMap[header]];
  });
  return values;
}

/** New-style reserved check: this certificate type's own Email column,
 *  and any "crtfy_" flag column (any type's, not just this one - see
 *  this file's header comment). The Name-mapped column is deliberately
 *  NOT reserved, so it stays available as a certificate field, exactly
 *  as old-style Participants' Name column always has been. */
function isSystemColumnFor_(header, cert) {
  var h = (header || '').toString().trim().toLowerCase();
  if (h.indexOf('crtfy_') === 0) return true;
  var emailCol = (cert && cert.emailColumn || '').toString().trim().toLowerCase();
  return !!emailCol && h === emailCol;
}

/** getSheetHeaders_'s new-style equivalent: headers of whichever sheet
 *  this certificate type was pointed at, each flagged system per
 *  isSystemColumnFor_ above rather than the fixed isSystemColumn_. */
function getSheetHeadersFor_(sheet, cert) {
  var map = getHeaderMap_(sheet);
  return Object.keys(map)
    .sort(function (a, b) { return map[a] - map[b]; })
    .map(function (h) { return { name: h, system: isSystemColumnFor_(h, cert) }; });
}

if (typeof module !== 'undefined') {
  module.exports = {
    isSystemColumn_: isSystemColumn_,
    buildFieldValueLookup_: buildFieldValueLookup_,
    isSystemColumnFor_: isSystemColumnFor_,
    SYSTEM_COLUMNS_: SYSTEM_COLUMNS_
  };
}
