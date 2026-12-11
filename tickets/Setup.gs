/**
 * Tickets — Registration App (standalone script)
 *
 * First run: open this project in the Apps Script editor, pick
 * setupEverything from the function dropdown, click Run, and approve
 * the permissions prompt yourself (it needs to create a Sheet and send
 * you one email — nothing more). It creates a brand-new Google Sheet
 * for your event, wires this script to it via Script Properties, and
 * emails you the link. Safe to run more than once — it won't touch an
 * already-provisioned sheet.
 */

var HEADERS = {
  ReadMe: ['Tab', 'Field', 'Meaning'],
  Config: ['Key', 'Value'],
  TicketTypes: ['TicketTypeId', 'Name', 'Price', 'Active'],
  Questions: ['QuestionId', 'Label', 'Type', 'Required', 'ValidationRule', 'Options', 'Order'],
  Coupons: ['Code', 'Mode', 'DiscountPercent', 'MaxUses', 'UsedCount', 'Status', 'Remaining'],
  Registrations: ['RegistrationId', 'Timestamp', 'TicketTypeId', 'CouponCode', 'Price', 'Status', 'Answers', 'QRCode', 'CheckedIn', 'CheckedInAt', 'CheckedInBy', 'CheckInCode'],
  Log: ['Timestamp', 'Actor', 'Action', 'Detail'],
  Admins: ['Email', 'Role'],
  Dashboard: ['Metric', 'Value']
};

function setupEverything() {
  var existingId = PropertiesService.getScriptProperties().getProperty(SHEET_ID_PROPERTY);
  if (existingId) {
    var msg = 'Already set up: https://docs.google.com/spreadsheets/d/' + existingId;
    Logger.log(msg);
    return msg;
  }

  var ss = SpreadsheetApp.create('Tickets — ' + new Date().toISOString().slice(0, 10));
  PropertiesService.getScriptProperties().setProperty(SHEET_ID_PROPERTY, ss.getId());

  var defaultSheet = ss.getSheets()[0]; // the blank "Sheet1" every new spreadsheet starts with

  Object.keys(HEADERS).forEach(function (tabName) {
    var sheet = ss.insertSheet(tabName);
    var headers = HEADERS[tabName];
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
  });
  ss.deleteSheet(defaultSheet);

  seedDefaults_(ss);
  buildReadme_(ss);
  applyValidations_(ss);
  buildDashboard_(ss);

  var email = Session.getEffectiveUser().getEmail();
  var url = ss.getUrl();
  MailApp.sendEmail({
    to: email,
    subject: 'Tickets: your event sheet is ready',
    body: 'Your Tickets sheet has been created:\n' + url + '\n\n' +
      'Next steps:\n' +
      '1. Open it — start with the ReadMe tab, then fill in Config, TicketTypes, and Questions for your event.\n' +
      '2. Add your own email (already there) and any co-organizers to the Admins tab.\n' +
      '3. Back in the Apps Script editor, create TWO deployments (Deploy > New deployment, twice):\n' +
      '   - Public: Execute as Me, Who has access: Anyone. That /exec URL is your registration link —\n' +
      '     the only one to share publicly.\n' +
      '   - Admin: Execute as Me, Who has access: Anyone with a Google account. That /exec URL plus\n' +
      '     ?page=admin or ?page=checkin is for your organizing team (still Admins-tab only).\n' +
      '   Paste the admin deployment\'s URL into the Config tab\'s AdminDeploymentUrl row.\n'
  });

  Logger.log('Created: ' + url);
  return url;
}

function seedDefaults_(ss) {
  var ownerEmail = Session.getEffectiveUser().getEmail();

  ss.getSheetByName(TABS.CONFIG).getRange(2, 1, 7, 2).setValues([
    ['EventName', 'My Conference'],
    ['SenderName', 'My Conference Registrations'],
    ['ReplyTo', ownerEmail],
    ['MaxRegistrationsShown', '200'],
    ['EmailIntro', 'Your registration for {{eventName}} is confirmed.'],
    ['EmailNote', ''],
    ['AdminDeploymentUrl', '']
  ]);

  ss.getSheetByName(TABS.QUESTIONS).getRange(2, 1, 3, 7).setValues([
    ['name', 'Full name', 'text', true, 'nonempty', '', 1],
    ['email', 'Email address', 'email', true, 'email', '', 2],
    ['phone', 'Mobile number', 'tel', true, 'digits:10', '', 3]
  ]);

  ss.getSheetByName(TABS.TICKET_TYPES).getRange(2, 1, 2, 4).setValues([
    ['early-bird', 'Early Bird', 500, true],
    ['regular', 'Regular', 800, true]
  ]);

  ss.getSheetByName(TABS.ADMINS).getRange(2, 1, 1, 2).setValues([
    [ownerEmail, 'owner']
  ]);
}

/**
 * Fills the ReadMe tab with a plain-language explanation of every tab
 * and column — especially Questions, which is the one organizers find
 * hardest to read at a glance. Regenerated fresh each setup; if you've
 * added your own tabs or columns, this won't know about them.
 */
function buildReadme_(ss) {
  var rows = [
    ['Config', 'Key', 'The setting name — do not rename these.'],
    ['Config', 'Value', 'The value for that setting. EventName appears in emails and the page title; SenderName is the "from name" on confirmation emails; ReplyTo is where replies go; MaxRegistrationsShown is a soft cap shown on the admin page (not enforced yet).'],
    ['Config', 'EmailIntro', "The confirmation email's opening line. Plain text only (no HTML tags — they'll show up as literal text, not formatting). {{name}} and {{eventName}} are replaced automatically."],
    ['Config', 'EmailNote', "Optional extra line shown right after EmailIntro — parking info, a sponsor thank-you, whatever's useful. Leave blank to omit it entirely. Same rules as EmailIntro: plain text, {{name}}/{{eventName}} supported."],
    ['Config', 'AdminDeploymentUrl', "The URL of your admin-only deployment (see README.md 'Deploy this' — you need two deployments, one public and one admin-only). Paste it here once that second deployment exists, so the public page's \"not authorised\" message can point people to it. Leave blank until then."],
    ['', '', ''],
    ['TicketTypes', 'TicketTypeId', "A short internal code, no spaces (e.g. early-bird). Referenced by Registrations — don't change it once people have registered."],
    ['TicketTypes', 'Name', 'What registrants see in the dropdown, e.g. "Early Bird".'],
    ['TicketTypes', 'Price', 'Price in your currency. Use 0 for a free ticket type.'],
    ['TicketTypes', 'Active', 'TRUE to show this ticket type on the registration form, FALSE to hide it without deleting the row.'],
    ['', '', ''],
    ['Questions', 'QuestionId', "A short internal code, no spaces. This becomes the field name inside the Answers column on Registrations — don't change it once people have registered."],
    ['Questions', 'Label', 'The question text shown to registrants on the form.'],
    ['Questions', 'Type', 'One of: text, email, tel, dropdown, textarea. Controls which input the form shows.'],
    ['Questions', 'Required', 'TRUE/FALSE (checkbox) — whether the registrant must fill this in.'],
    ['Questions', 'ValidationRule', 'One of: nonempty, email, digits:10 (any digit count, e.g. digits:6), numeric, url — or leave blank for no extra check. This is enforced on the server, not just the browser.'],
    ['Questions', 'Options', 'Only used when Type = dropdown. The choices, separated by a | character, e.g. Yes|No|Maybe.'],
    ['Questions', 'Order', 'A number controlling where this field falls on the form — lower numbers appear first.'],
    ['', '', ''],
    ['Coupons', 'Code', 'The code registrants type in at checkout.'],
    ['Coupons', 'Mode', 'shared = one code many people can use (first-come-first-served, capped by MaxUses) — good for bulk sharing in one group/poster. batch = many distinct one-time codes, one per person. Both are generated from the admin page.'],
    ['Coupons', 'DiscountPercent', 'A number 0-100. 100 means a free registration.'],
    ['Coupons', 'MaxUses', 'How many times this code can be used in total. Batch codes are normally 1.'],
    ['Coupons', 'UsedCount', "Maintained automatically by the app — don't hand-edit."],
    ['Coupons', 'Status', 'active, exhausted, or disabled. Exhausted/disabled codes are rejected at checkout. Set to disabled yourself to kill a code early.'],
    ['Coupons', 'Remaining', "Maintained automatically (MaxUses minus UsedCount) — don't hand-edit."],
    ['', '', ''],
    ['Registrations', '(all columns)', "Written by the app as people register — don't hand-edit. Use the admin page's Release button for pending-payment cleanup instead of editing Status directly."],
    ['Registrations', 'Status', 'Pending Payment, Confirmed, or Cancelled.'],
    ['Registrations', 'Answers', "The registrant's answers to the Questions tab, stored as JSON."],
    ['Registrations', 'QRCode', "A self-generated QR code image (a long data: URI, not a link — generated in-app, no external service) encoding CheckInCode, not the full RegistrationId. It's normal for this cell to look like a huge blob of text."],
    ['Registrations', 'CheckedIn', 'TRUE once the registrant has been checked in at the venue.'],
    ['Registrations', 'CheckInCode', "A short 6-character code (also shown as text in the confirmation email) for typing in at ?page=checkin when camera scanning isn't available."],
    ['', '', ''],
    ['Log', '(all columns)', "An append-only audit trail of everything the app does — registrations, coupon holds/releases, check-ins. Useful for tracing a dispute; don't hand-edit."],
    ['', '', ''],
    ['Admins', 'Email', 'Must match the Google account the person signs in with on the admin deployment (see Config!AdminDeploymentUrl) — that\'s what lets them open ?page=admin and ?page=checkin there.'],
    ['Admins', 'Role', 'Informational only right now — not enforced.'],
    ['', '', ''],
    ['Dashboard', '(all)', "Live formulas reading from Registrations/Coupons. Don't hand-edit; they'll be overwritten if setup ever regenerates this tab."]
  ];

  var sheet = ss.getSheetByName(TABS.README);
  sheet.getRange(2, 1, rows.length, 3).setValues(rows);
  sheet.setColumnWidth(1, 110);
  sheet.setColumnWidth(2, 130);
  sheet.setColumnWidth(3, 560);
  sheet.getRange(2, 1, rows.length, 3).setWrap(true);
}

/**
 * Dropdown / checkbox data validation for columns that only ever hold
 * one of a fixed set of values — applied once at setup so the sheet is
 * self-documenting even without opening the ReadMe tab. Covers a
 * generous row range (2-500) so it still applies as organizers add rows.
 */
function applyValidations_(ss) {
  var LAST_ROW = 500;

  function listRule(values) {
    return SpreadsheetApp.newDataValidation().requireValueInList(values, true).setAllowInvalid(false).build();
  }
  function checkboxRule() {
    return SpreadsheetApp.newDataValidation().requireCheckbox().build();
  }

  var questions = ss.getSheetByName(TABS.QUESTIONS);
  questions.getRange(2, 3, LAST_ROW - 1, 1).setDataValidation(listRule(['text', 'email', 'tel', 'dropdown', 'textarea'])); // Type
  questions.getRange(2, 4, LAST_ROW - 1, 1).setDataValidation(checkboxRule()); // Required

  var ticketTypes = ss.getSheetByName(TABS.TICKET_TYPES);
  ticketTypes.getRange(2, 4, LAST_ROW - 1, 1).setDataValidation(checkboxRule()); // Active

  var coupons = ss.getSheetByName(TABS.COUPONS);
  coupons.getRange(2, 2, LAST_ROW - 1, 1).setDataValidation(listRule(['shared', 'batch'])); // Mode
  coupons.getRange(2, 6, LAST_ROW - 1, 1).setDataValidation(listRule(['active', 'exhausted', 'disabled'])); // Status

  var registrations = ss.getSheetByName(TABS.REGISTRATIONS);
  registrations.getRange(2, 9, LAST_ROW - 1, 1).setDataValidation(checkboxRule()); // CheckedIn
}

/** Live counts an organizer can glance at without opening the admin page. */
function buildDashboard_(ss) {
  ss.getSheetByName(TABS.DASHBOARD).getRange('A2:B5').setValues([
    ['Confirmed registrations', '=COUNTIF(Registrations!F:F,"Confirmed")'],
    ['Pending payment', '=COUNTIF(Registrations!F:F,"Pending Payment")'],
    ['Checked in', '=COUNTIF(Registrations!I:I,TRUE)'],
    ['Active coupons', '=COUNTIF(Coupons!F:F,"active")']
  ]);
}
