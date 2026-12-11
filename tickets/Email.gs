/** Marks a registration Confirmed, generates its check-in code + QR, and emails it. */
function confirmRegistration_(registrationId) {
  var sheet = getTab_(TABS.REGISTRATIONS);
  var rows = sheet.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (rows[i][0] === registrationId) {
      var answers = JSON.parse(rows[i][6] || '{}');
      var email = answers.email;
      var name = answers.name || 'there';

      var checkInCode = generateCheckInCode_();

      sheet.getRange(i + 1, 6).setValue('Confirmed');
      var qrUrl = generateQrDataUri_(checkInCode); // self-generated SVG, see QrCode.gs — no external API call
      sheet.getRange(i + 1, 8).setValue(qrUrl);
      sheet.getRange(i + 1, 12).setValue(checkInCode);

      if (email) sendConfirmationEmail_(email, name, checkInCode, qrUrl);
      logEvent('system', 'registration_confirmed', registrationId + ' (code ' + checkInCode + ')');
      return;
    }
  }
}

/**
 * The QR image encodes the short CheckInCode, not the long RegistrationId —
 * that's also what a gate volunteer can type into ?page=checkin by hand if
 * the QR image fails to load or camera scanning isn't set up. It's shown as
 * plain text in the email for exactly that reason. qrUrl is a self-generated
 * data: URI (see QrCode.gs), not a link, so it's only used in the HTML body —
 * dumping it into the plain-text body would just be an unreadable base64 blob.
 *
 * EmailIntro and EmailNote (Config tab) let an organizer customize the
 * opening line and an optional extra line without touching code — both are
 * plain text with {{name}}/{{eventName}} substitution, HTML-escaped before
 * going into the HTML body so a stray "&" or "<" typed into the sheet can't
 * break the email's markup. Everything else (QR placement, check-in code
 * styling, the structure) stays fixed in code, on purpose.
 */
function sendConfirmationEmail_(toEmail, name, checkInCode, qrUrl) {
  var config = getConfig();
  var eventName = config.EventName || 'the conference';
  var subject = "You're registered — " + eventName;

  var tokens = { name: name, eventName: eventName };
  var introText = applyEmailTokens_(config.EmailIntro || 'Your registration for {{eventName}} is confirmed.', tokens);
  var noteText = config.EmailNote ? applyEmailTokens_(config.EmailNote, tokens) : '';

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

/** Replaces {{key}} tokens in `template` with values from `tokens`. Unknown tokens are left as-is. */
function applyEmailTokens_(template, tokens) {
  return String(template).replace(/\{\{\s*(\w+)\s*\}\}/g, function (match, key) {
    return Object.prototype.hasOwnProperty.call(tokens, key) ? String(tokens[key]) : match;
  });
}

/** Minimal HTML-escaping for organizer-authored Config text (and registrant-supplied name) dropped into the HTML email body. */
function escapeHtml_(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
