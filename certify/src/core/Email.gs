/**
 * Email.gs - subject/body templating and batch sending, per certificate
 * type.
 */

/** Replace {{Placeholder}} tokens. A placeholder is any text between the
 *  braces, including spaces, so a column called "Team Name" works as
 *  {{Team Name}}. Matching is exact first, then case-insensitive. Unknown
 *  placeholders are left as-is so a typo is easy to spot in a test send. */
function fillTemplate_(tpl, ctx) {
  var lower = {};
  Object.keys(ctx).forEach(function (k) { lower[k.toLowerCase()] = ctx[k]; });
  return tpl.replace(/{{\s*([^{}]+?)\s*}}/g, function (m, key) {
    if (Object.prototype.hasOwnProperty.call(ctx, key)) return ctx[key];
    var lk = key.toLowerCase();
    return Object.prototype.hasOwnProperty.call(lower, lk) ? lower[lk] : m;
  });
}

/** Email every participant who is due this certificate and has not been
 *  emailed it yet. Safe to run again: anyone already marked Sent for this
 *  certificate is skipped, so a run cut short by Google's time or daily
 *  email limits can simply be repeated. */
function sendCertificateEmails_(ctx, certId) {
  var raw = getConfigMap_(ctx.ss);
  var settings = readSettings_(raw);
  var cert = requireCert_(raw, certId);

  if (!settings.portalUrl) {
    throw new Error('Set the Participant Portal URL under Event settings before sending emails.');
  }

  var sheet = getSheetOrThrow_(ctx.ss, SHEET_PARTICIPANTS);
  var map = requireParticipantHeaders_(sheet);
  ensureCertColumn_(ctx, cert.id);
  map = getHeaderMap_(sheet);
  var flagCol = findCol_(map, certColumn_(cert.id));
  var data = getAllDataRows_(sheet);
  var issued = readIssued_(ctx.ss);

  var quota = MailApp.getRemainingDailyQuota();
  var result = { sent: 0, alreadySent: 0, notSelected: 0, noCode: 0, errors: [], stoppedEarly: false };

  for (var i = 0; i < data.length; i++) {
    var row = data[i];
    var email = (row[map['Email']] || '').toString().trim();
    var code = (row[map['Code']] || '').toString().trim();
    if (!email && !row[map['Name']]) continue; // blank row

    if (!isTruthyFlag_(row[flagCol])) { result.notSelected++; continue; }
    var rec = issued[issuedKey_(cert.id, email)];
    if (rec && rec.emailStatus === 'Sent') { result.alreadySent++; continue; }
    if (!email || !code) { result.noCode++; continue; }

    if (result.sent >= quota) { result.stoppedEarly = true; break; }

    // Every column in the Participants tab is a {{Header}} placeholder.
    // CertificateName and PortalLink are added on top.
    var mctx = {};
    Object.keys(map).forEach(function (header) { mctx[header] = cellToText_(row[map[header]]); });
    if (!mctx.EventName && settings.eventName) mctx.EventName = settings.eventName;
    mctx.CertificateName = cert.label;
    mctx.PortalLink = buildPortalLink_(settings.portalUrl, cert.id, email, code, ctx.eventId);

    var subject = fillTemplate_(cert.emailSubject, mctx);
    var body = fillTemplate_(cert.emailBody, mctx);

    try {
      var opts = {};
      if (settings.emailFromName) opts.name = settings.emailFromName;
      if (settings.replyToEmail) opts.replyTo = settings.replyToEmail;
      MailApp.sendEmail(email, subject, body, opts);
      recordSent_(ctx.ss, cert.id, email);
      result.sent++;
    } catch (err) {
      result.errors.push(email + ': ' + err.message);
    }
  }
  return result;
}

if (typeof module !== 'undefined') {
  module.exports = { fillTemplate_: fillTemplate_ };
}
