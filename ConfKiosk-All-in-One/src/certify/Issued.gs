/**
 * Issued.gs - the Certify_Issued tab: what has been emailed and
 * downloaded, one row per certificate type and person.
 *
 * Columns: CertId, Email, EmailStatus, SentDate, Downloaded,
 *          FirstDownloadDate
 *
 * This tab belongs to Certify. Keeping the status here, instead of as
 * columns on the people tab, means Certify never has to write
 * bookkeeping into a tab another module owns. A person with no row yet
 * simply has not been emailed or downloaded anything.
 */

var ISSUED_HEADERS_ = ['CertId', 'Email', 'EmailStatus', 'SentDate', 'Downloaded', 'FirstDownloadDate'];

/** Run fn while holding the script lock, so two people downloading at the
 *  same moment cannot create duplicate rows. */
function withLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function issuedKey_(certId, email) {
  return (certId || '').toString().trim().toLowerCase() + '|' + (email || '').toString().trim().toLowerCase();
}

/** The Certify_Issued sheet, created with its header row if missing. */
function getIssuedSheet_(ss) {
  var sheet = ss.getSheetByName(SHEET_ISSUED);
  if (sheet) return sheet;
  sheet = ss.insertSheet(SHEET_ISSUED);
  sheet.getRange(1, 1, 1, ISSUED_HEADERS_.length).setValues([ISSUED_HEADERS_]).setFontWeight('bold');
  sheet.setFrozenRows(1);
  return sheet;
}

function formatStamp_(v) {
  if (Object.prototype.toString.call(v) === '[object Date]') {
    return Utilities.formatDate(v, Session.getScriptTimeZone(), 'd MMM yyyy, HH:mm');
  }
  return v === null || v === undefined ? '' : v.toString();
}

/** Everything in the tab as { "certid|email": {emailStatus, sentDate,
 *  downloaded, firstDownloadDate} }, dates already formatted as text. */
function readIssued_(ss) {
  var sheet = getIssuedSheet_(ss);
  var data = getAllDataRows_(sheet);
  var out = {};
  data.forEach(function (r) {
    if (!r[0] || !r[1]) return;
    out[issuedKey_(r[0], r[1])] = {
      emailStatus: r[2] ? r[2].toString() : '',
      sentDate: formatStamp_(r[3]),
      downloaded: isTruthyFlag_(r[4]),
      firstDownloadDate: formatStamp_(r[5])
    };
  });
  return out;
}

/** 1-based sheet row for this certificate and person, or 0 if none. */
function locateIssuedRow_(sheet, certId, email) {
  var last = sheet.getLastRow();
  if (last < 2) return 0;
  var keys = sheet.getRange(2, 1, last - 1, 2).getValues();
  var want = issuedKey_(certId, email);
  for (var i = 0; i < keys.length; i++) {
    if (issuedKey_(keys[i][0], keys[i][1]) === want) return i + 2;
  }
  return 0;
}

function recordSent_(ss, certId, email) {
  var addr = (email || '').toString().trim().toLowerCase();
  return withLock_(function () {
    var sheet = getIssuedSheet_(ss);
    var row = locateIssuedRow_(sheet, certId, addr);
    var now = new Date();
    if (row) {
      sheet.getRange(row, 3, 1, 2).setValues([['Sent', now]]);
    } else {
      sheet.appendRow([certId, addr, 'Sent', now, '', '']);
    }
    return true;
  });
}

/** First download sets the flag and the time; later downloads leave both
 *  unchanged, by design. */
function recordDownload_(ss, certId, email) {
  var addr = (email || '').toString().trim().toLowerCase();
  return withLock_(function () {
    var sheet = getIssuedSheet_(ss);
    var row = locateIssuedRow_(sheet, certId, addr);
    var now = new Date();
    if (row) {
      if (!isTruthyFlag_(sheet.getRange(row, 5).getValue())) {
        sheet.getRange(row, 5, 1, 2).setValues([[true, now]]);
      }
    } else {
      sheet.appendRow([certId, addr, '', '', true, now]);
    }
    return true;
  });
}
