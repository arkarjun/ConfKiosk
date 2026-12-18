/**
 * Email.gs - subject/body templating and batch sending, per certificate
 * type. Templating itself (fillTemplate_) is the kernel's shared
 * ../kernel/Config.gs function - it already supports a placeholder with
 * a space in it (e.g. {{Team Name}}), which is what this file needs for
 * "every column is a placeholder".
 *
 * certifySendCertificateEmails_ dispatches to one of two
 * implementations by isNewStyleCert_ (CertTypes.gs): the original
 * fixed-Participants-tab version below for every certificate type made
 * before 2026-12-18, unchanged, and the new per-type chosen-sheet
 * version (certifySendNewStyleCertificateEmails_) for one made since -
 * see docs/certify.md "Certify recipient redesign".
 */

/** Email every participant who is due this certificate and has not been
 *  emailed it yet. Safe to run again either way: anyone already sent
 *  is skipped, so a run cut short by Google's time or daily email
 *  limits can simply be repeated. */
function certifySendCertificateEmails_(ss, certId) {
  var raw = getConfigMap_(ss);
  var settings = readSettings_(raw);
  var cert = requireCert_(raw, certId);

  if (!settings.portalUrl) {
    throw new Error('Set the Participant Portal URL under Event settings before sending emails.');
  }

  return isNewStyleCert_(cert)
    ? certifySendNewStyleCertificateEmails_(ss, cert, settings)
    : certifySendOldStyleCertificateEmails_(ss, cert, settings);
}

/** The original implementation, for every old-style certificate type -
 *  untouched by the 2026-12-18 redesign. */
function certifySendOldStyleCertificateEmails_(ss, cert, settings) {
  var sheet = getSheetOrThrow_(ss, SHEET_PARTICIPANTS);
  var map = requireParticipantHeaders_(sheet);
  ensureCertColumn_(ss, cert.id);
  map = getHeaderMap_(sheet);
  var flagCol = findCol_(map, certColumn_(cert.id));
  var data = getAllDataRows_(sheet);
  var issued = readIssued_(ss);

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
    mctx.PortalLink = buildPortalLink_(settings.portalUrl, cert.id, email, code, null);

    var subject = fillTemplate_(cert.emailSubject, mctx);
    var body = fillTemplate_(cert.emailBody, mctx);

    try {
      var opts = {};
      if (settings.emailFromName) opts.name = settings.emailFromName;
      if (settings.replyToEmail) opts.replyTo = settings.replyToEmail;
      MailApp.sendEmail(email, subject, body, opts);
      recordSent_(ss, cert.id, email);
      result.sent++;
    } catch (err) {
      result.errors.push(email + ': ' + err.message);
    }
  }
  return result;
}

/**
 * The new-style equivalent: reads straight off this type's own chosen
 * sheet (see CertifyRecipients.gs), and generates each row's code only
 * once that row's email has actually been sent - the True -> <code>
 * transition - rather than relying on a separate "Generate codes"
 * step, since a new-style code only ever needs to exist once a
 * certificate is actually sent. The code is generated in memory first
 * (reserving it against this run's own `used` set so two rows can
 * never collide) and written to the cell only after MailApp.sendEmail
 * succeeds, so a row whose send throws is left at True - safe to
 * retry, exactly like the old-style version above. Already-sent or
 * already-downloaded rows (parseCertCellState_'s "sent"/"downloaded"
 * states) are skipped the same way. Each send is logged through the
 * kernel's shared log_() - the new-style replacement for the old-style
 * Certify_Issued tab's audit trail (see docs/certify.md "Certify
 * recipient redesign").
 */
function certifySendNewStyleCertificateEmails_(ss, cert, settings) {
  var sheet = newStyleSheet_(ss, cert);
  var map = getHeaderMap_(sheet);
  var nameCol = findCol_(map, cert.nameColumn);
  var emailCol = findCol_(map, cert.emailColumn);
  var flagCol = findCol_(map, newStyleFlagColumn_(cert.id));
  var data = getAllDataRows_(sheet);
  var used = newStyleUsedCodes_(ss, cert);
  var actor = (getActiveEmail_ && getActiveEmail_()) || '';

  var quota = MailApp.getRemainingDailyQuota();
  var result = { sent: 0, alreadySent: 0, notSelected: 0, noCode: 0, errors: [], stoppedEarly: false };

  for (var i = 0; i < data.length; i++) {
    var row = data[i];
    var rowNum = i + 2;
    var email = (emailCol === undefined || !row[emailCol] ? '' : row[emailCol].toString()).trim();
    var name = nameCol === undefined ? '' : row[nameCol];
    if (!email && !name) continue; // blank row

    var state = flagCol === undefined ? { state: 'false', code: null } : parseCertCellState_(row[flagCol]);
    if (state.state === 'false') { result.notSelected++; continue; }
    if (state.state === 'sent' || state.state === 'downloaded') { result.alreadySent++; continue; }
    if (!email) { result.noCode++; continue; }

    if (result.sent >= quota) { result.stoppedEarly = true; break; }

    var code = generateUniqueCode_(used);
    used[code] = true;

    // Every column on the chosen sheet is a {{Header}} placeholder, the
    // same convention as the old-style version. Name/Email/Code/
    // CertificateName/PortalLink are added on top, since the mapped
    // Name/Email columns may not literally be headed "Name"/"Email",
    // and there is no separate Code column at all for a new-style type.
    var mctx = {};
    Object.keys(map).forEach(function (header) { mctx[header] = cellToText_(row[map[header]]); });
    mctx.Name = cellToText_(name);
    mctx.Email = email;
    mctx.Code = code;
    if (!mctx.EventName && settings.eventName) mctx.EventName = settings.eventName;
    mctx.CertificateName = cert.label;
    mctx.PortalLink = buildPortalLink_(settings.portalUrl, cert.id, email, code, null);

    var subject = fillTemplate_(cert.emailSubject, mctx);
    var body = fillTemplate_(cert.emailBody, mctx);

    try {
      var opts = {};
      if (settings.emailFromName) opts.name = settings.emailFromName;
      if (settings.replyToEmail) opts.replyTo = settings.replyToEmail;
      MailApp.sendEmail(email, subject, body, opts);
      writeNewStyleCode_(ss, cert, rowNum, code);
      log_(ss, 'certify', actor, 'certificate_sent', cert.id + ' -> ' + email);
      result.sent++;
    } catch (err) {
      result.errors.push(email + ': ' + err.message);
    }
  }
  return result;
}
