/**
 * Fields.gs - data-driven field discovery.
 *
 * The set of columns an admin can bind a certificate field to is NOT
 * hardcoded. Any column on a certificate type's own chosen sheet that
 * is not reserved below is offered in the admin panel's "Add new
 * field" dropdown.
 *
 * Reserved: that certificate type's own mapped Email column, and any
 * "crtfy_" column (its own, or another co-located type's, if more than
 * one certificate type shares a sheet) - never the Name-mapped column,
 * which stays offered as a field, since an admin may well want a
 * person's name to appear more than once on their certificate.
 */

/** Lowercase-keyed lookup of one row's values, keyed by header text, for
 *  matching against a "column" field entry (which stores the exact
 *  header text, matched case-insensitively so casing changes in the
 *  sheet do not break an existing field). */
function buildFieldValueLookup_(rowArray, headerMap) {
  var values = {};
  Object.keys(headerMap).forEach(function (header) {
    values[header.toLowerCase()] = rowArray[headerMap[header]];
  });
  return values;
}

/** Reserved check for one certificate type's own chosen sheet: its own
 *  Email column, and any "crtfy_" flag column (any type's, not just
 *  this one - see this file's header comment). The Name-mapped column
 *  is deliberately NOT reserved, so it stays available as a certificate
 *  field. */
function isSystemColumnFor_(header, cert) {
  var h = (header || '').toString().trim().toLowerCase();
  if (h.indexOf('crtfy_') === 0) return true;
  var emailCol = (cert && cert.emailColumn || '').toString().trim().toLowerCase();
  return !!emailCol && h === emailCol;
}

/** Every column header of a certificate type's own chosen sheet, in
 *  sheet order, each flagged `system: true` if it is reserved. Powers
 *  the Admin panel's "Add new field" dropdown. */
function getSheetHeadersFor_(sheet, cert) {
  var map = getHeaderMap_(sheet);
  return Object.keys(map)
    .sort(function (a, b) { return map[a] - map[b]; })
    .map(function (h) { return { name: h, system: isSystemColumnFor_(h, cert) }; });
}

if (typeof module !== 'undefined') {
  module.exports = {
    buildFieldValueLookup_: buildFieldValueLookup_,
    isSystemColumnFor_: isSystemColumnFor_
  };
}
