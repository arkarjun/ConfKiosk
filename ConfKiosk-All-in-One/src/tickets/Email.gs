/** Marks a registration Confirmed, generates its check-in code + QR, and emails it. */
function ticketsConfirmRegistration_(ss, registrationId) {
  var sheet = getSheetOrThrow_(ss, SHEET_REGISTRATIONS);
  var rows = sheet.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (rows[i][0] === registrationId) {
      var answers = JSON.parse(rows[i][6] || '{}');
      var email = answers.email;
      var name = answers.name || 'there';

      var checkInCode = ticketsGenerateCheckInCode_(ss);

      sheet.getRange(i + 1, 6).setValue('Confirmed');
      var qrUrl = ticketsGenerateQrDataUri_(checkInCode); // self-generated SVG, see QrCode.gs - no external API call
      sheet.getRange(i + 1, 8).setValue(qrUrl);
      sheet.getRange(i + 1, 12).setValue(checkInCode);

      if (email) ticketsSendConfirmationEmail_(ss, email, name, checkInCode, qrUrl);
      log_(ss, 'tickets', 'system', 'registration_confirmed', registrationId + ' (code ' + checkInCode + ')');
      return;
    }
  }
}

/**
 * The QR image encodes the short CheckInCode, not the long RegistrationId -
 * that's also what a gate volunteer can type into ?module=tickets&page=checkin
 * by hand if the QR image fails to load or camera scanning isn't set up. It's
 * shown as plain text in the email for exactly that reason. qrUrl is a
 * self-generated data: URI (see QrCode.gs), not a link, so it's only used in
 * the HTML body - dumping it into the plain-text body would just be an
 * unreadable base64 blob.
 *
 * EmailIntro and EmailNote (Config tab, as tickets.EmailIntro/tickets.EmailNote)
 * let an organiser customise the opening line and an optional extra line
 * without touching code - both are plain text with {{name}}/{{eventName}}
 * substitution (the kernel's shared fillTemplate_), HTML-escaped before going
 * into the HTML body so a stray "&" or "<" typed into the sheet can't break
 * the email's markup. Everything else (QR placement, check-in code styling,
 * the structure) stays fixed in code, on purpose.
 */
function ticketsSendConfirmationEmail_(ss, toEmail, name, checkInCode, qrUrl) {
  var config = ticketsGetConfig_(ss);
  var eventName = config.EventName || 'the conference';
  var subject = "You're registered - " + eventName;

  var tokens = { name: name, eventName: eventName };
  var introText = fillTemplate_(config.EmailIntro || 'Your registration for {{eventName}} is confirmed.', tokens);
  var noteText = config.EmailNote ? fillTemplate_(config.EmailNote, tokens) : '';

  var textBody =
    'Hi ' + name + ',\n\n' +
    introText + '\n\n' +
    (noteText ? noteText + '\n\n' : '') +
    'Your check-in code (show this at the desk, or the QR code in the HTML version of this email):\n\n' +
    '  ' + checkInCode + '\n\n' +
    (config.ReplyTo ? 'Questions? Reply to this email or write to ' + config.ReplyTo + '.\n' : '');
  var htmlBody =
    '<p>Hi ' + escapeHtml_(name) + ',</p>' +
    '<p>' + escapeHtml_(introText) + '</p>' +
    (noteText ? '<p>' + escapeHtml_(noteText) + '</p>' : '') +
    '<p>Show this QR code at check-in, or just tell the desk your check-in code:</p>' +
    '<p><img src="' + qrUrl + '" width="220" height="220" alt="QR code"></p>' +
    '<p style="font-size:22px; font-weight:bold; letter-spacing:2px;">' + checkInCode + '</p>' +
    (config.ReplyTo ? '<p>Questions? Reply to this email or write to ' + config.ReplyTo + '.</p>' : '');

  MailApp.sendEmail({
    to: toEmail,
    subject: subject,
    body: textBody,
    htmlBody: htmlBody,
    name: config.SenderName || eventName
  });
}
