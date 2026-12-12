/**
 * Setup.gs - ticketsSetup_(ss), called by the kernel's
 * setupEverything() (see ../kernel/Setup.gs), and ticketsReadmeRows_(),
 * called by the kernel's writeReadMe_ (see ../kernel/ReadMe.gs). Safe
 * to run again: never overwrites a row an organiser has already filled
 * in.
 *
 * Tickets' own Config/Admins/Log tabs, its own setup email (the kernel
 * sends one combined email covering every module) and its own
 * Session.getEffectiveUser()-seeded Admins row are gone - the kernel
 * owns all of that now (see ../../docs/ARCHITECTURE.md).
 */

function ticketsSetup_(ss) {
  var ticketTypes = ensureSheet_(ss, SHEET_TICKET_TYPES, ['TicketTypeId', 'Name', 'Price', 'Active']);
  var questions = ensureSheet_(ss, SHEET_TICKETS_QUESTIONS, ['QuestionId', 'Label', 'Type', 'Required', 'ValidationRule', 'Options', 'Order']);
  var coupons = ensureSheet_(ss, SHEET_COUPONS, ['Code', 'Mode', 'DiscountPercent', 'MaxUses', 'UsedCount', 'Status', 'Remaining']);
  ensureSheet_(ss, SHEET_REGISTRATIONS, ['RegistrationId', 'Timestamp', 'TicketTypeId', 'CouponCode', 'Price', 'Status', 'Answers', 'QRCode', 'CheckedIn', 'CheckedInAt', 'CheckedInBy', 'CheckInCode']);
  var dashboard = ensureSheet_(ss, SHEET_DASHBOARD, ['Metric', 'Value']);

  seedTicketsConfig_(ss);

  if (ticketTypes.getLastRow() < 2) {
    ticketTypes.getRange(2, 1, 2, 4).setValues([
      ['early-bird', 'Early Bird', 500, true],
      ['regular', 'Regular', 800, true]
    ]);
  }
  if (questions.getLastRow() < 2) {
    questions.getRange(2, 1, 3, 7).setValues([
      ['name', 'Full name', 'text', true, 'nonempty', '', 1],
      ['email', 'Email address', 'email', true, 'email', '', 2],
      ['phone', 'Mobile number', 'tel', true, 'digits:10', '', 3]
    ]);
  }

  applyTicketsValidations_(ticketTypes, questions, coupons, ss);
  buildTicketsDashboard_(dashboard);

  applyModuleTabColors_(ss, 'tickets', [SHEET_TICKET_TYPES, SHEET_TICKETS_QUESTIONS, SHEET_COUPONS, SHEET_REGISTRATIONS, SHEET_DASHBOARD]);
}

/** Adds any tickets.* Config keys that are missing. Existing values are left alone. */
function seedTicketsConfig_(ss) {
  var raw = getConfigMap_(ss);
  var rows = {};
  TICKETS_CONFIG_KEYS_.forEach(function (k) {
    if (raw['tickets.' + k[0]] === undefined) rows['tickets.' + k[0]] = k[1];
  });
  if (Object.keys(rows).length) setConfigValues_(ss, rows);
}

/**
 * Dropdown / checkbox data validation for columns that only ever hold
 * one of a fixed set of values - applied once at setup so the sheet is
 * self-documenting even without opening the ReadMe tab. Covers a
 * generous row range (2-500) so it still applies as organisers add
 * rows.
 */
function applyTicketsValidations_(ticketTypes, questions, coupons, ss) {
  var LAST_ROW = 500;

  function listRule(values) {
    return SpreadsheetApp.newDataValidation().requireValueInList(values, true).setAllowInvalid(false).build();
  }
  function checkboxRule() {
    return SpreadsheetApp.newDataValidation().requireCheckbox().build();
  }

  questions.getRange(2, 3, LAST_ROW - 1, 1).setDataValidation(listRule(['text', 'email', 'tel', 'dropdown', 'textarea'])); // Type
  questions.getRange(2, 4, LAST_ROW - 1, 1).setDataValidation(checkboxRule()); // Required

  ticketTypes.getRange(2, 4, LAST_ROW - 1, 1).setDataValidation(checkboxRule()); // Active

  coupons.getRange(2, 2, LAST_ROW - 1, 1).setDataValidation(listRule(['shared', 'batch'])); // Mode
  coupons.getRange(2, 6, LAST_ROW - 1, 1).setDataValidation(listRule(['active', 'exhausted', 'disabled'])); // Status

  var registrations = getSheetOrThrow_(ss, SHEET_REGISTRATIONS);
  registrations.getRange(2, 9, LAST_ROW - 1, 1).setDataValidation(checkboxRule()); // CheckedIn
}

/**
 * Live counts an organiser can glance at without opening the admin
 * page. Kept as Tickets' own Dashboard tab, not merged into a single
 * combined Dashboard across modules, by deliberate project decision
 * (see ../../docs/ARCHITECTURE.md "Tab naming, colour and dashboards"
 * and the project decision doc): a module's own Dashboard only
 * references that module's own tabs (Registrations, Coupons below),
 * which keeps Sheets' formula dependency graph small and fast to
 * recalculate as data grows, and keeps this file portable unchanged if
 * Tickets is later derived into its own ConfKiosk-Modular standalone
 * build. A combined Dashboard across Tickets/Certify/Pulse would need
 * wider cross-sheet formula dependencies (slower to recalculate as any
 * one module's data grows) and would need splitting back apart the
 * moment a module is derived standalone - not worth it for what is,
 * today, four COUNTIF formulas.
 */
function buildTicketsDashboard_(dashboard) {
  dashboard.getRange('A2:B5').setValues([
    ['Confirmed registrations', '=COUNTIF(Registrations!F:F,"Confirmed")'],
    ['Pending payment', '=COUNTIF(Registrations!F:F,"Pending Payment")'],
    ['Checked in', '=COUNTIF(Registrations!I:I,TRUE)'],
    ['Active coupons', '=COUNTIF(Coupons!F:F,"active")']
  ]);
}

function ticketsReadmeRows_() {
  var rows = [];
  TICKETS_CONFIG_KEYS_.forEach(function (k) { rows.push(['Config', 'tickets.' + k[0], k[2]]); });
  rows = rows.concat([
    ['TicketTypes', 'TicketTypeId', "A short internal code, no spaces (e.g. early-bird). Referenced by Registrations - don't change it once people have registered."],
    ['TicketTypes', 'Name', 'What registrants see in the dropdown, e.g. "Early Bird".'],
    ['TicketTypes', 'Price', 'Price in your currency. Use 0 for a free ticket type.'],
    ['TicketTypes', 'Active', 'TRUE to show this ticket type on the registration form, FALSE to hide it without deleting the row.'],
    ['Tickets_Questions', 'QuestionId', "A short internal code, no spaces. This becomes the field name inside the Answers column on Registrations - don't change it once people have registered."],
    ['Tickets_Questions', 'Label', 'The question text shown to registrants on the form.'],
    ['Tickets_Questions', 'Type', 'One of: text, email, tel, dropdown, textarea. Controls which input the form shows.'],
    ['Tickets_Questions', 'Required', 'TRUE/FALSE (checkbox) - whether the registrant must fill this in.'],
    ['Tickets_Questions', 'ValidationRule', 'One of: nonempty, email, digits:10 (any digit count, e.g. digits:6), numeric, url - or leave blank for no extra check. Enforced on the server, not just the browser.'],
    ['Tickets_Questions', 'Options', 'Only used when Type = dropdown. The choices, separated by a | character, e.g. Yes|No|Maybe.'],
    ['Tickets_Questions', 'Order', 'A number controlling where this field falls on the form - lower numbers appear first.'],
    ['Coupons', 'Code', 'The code registrants type in at checkout.'],
    ['Coupons', 'Mode', 'shared = one code many people can use (first-come-first-served, capped by MaxUses) - good for bulk sharing in one group/poster. batch = many distinct one-time codes, one per person. Both are generated from the admin page.'],
    ['Coupons', 'DiscountPercent', 'A number 0-100. 100 means a free registration.'],
    ['Coupons', 'MaxUses', 'How many times this code can be used in total. Batch codes are normally 1.'],
    ['Coupons', 'UsedCount', "Maintained automatically by the app - don't hand-edit."],
    ['Coupons', 'Status', 'active, exhausted, or disabled. Exhausted/disabled codes are rejected at checkout. Set to disabled yourself to kill a code early.'],
    ['Coupons', 'Remaining', "Maintained automatically (MaxUses minus UsedCount) - don't hand-edit."],
    ['Registrations', '(all columns)', "Written by the app as people register - don't hand-edit. Use the admin page's Release button for pending-payment cleanup instead of editing Status directly."],
    ['Registrations', 'Status', 'Pending Payment, Confirmed, or Cancelled.'],
    ['Registrations', 'Answers', "The registrant's answers to the Tickets_Questions tab, stored as JSON."],
    ['Registrations', 'QRCode', "A self-generated QR code image (a long data: URI, not a link) encoding CheckInCode, not the full RegistrationId. It's normal for this cell to look like a huge blob of text."],
    ['Registrations', 'CheckedIn', 'TRUE once the registrant has been checked in at the venue.'],
    ['Registrations', 'CheckInCode', 'A short 6-character code (also shown as text in the confirmation email) for typing in at the check-in page when camera scanning is not available.'],
    ['Registrations', 'CheckedInBy', "An admin's email for most modules, but \"checkin-pin\" here - check-in uses the shared check-in PIN rather than a Google sign-in, so no individual volunteer's identity is recorded. See Admins tab note on the kernel's ReadMe page for the trade-off."],
    ['Dashboard', '(all)', "Live formulas reading from Registrations/Coupons. Don't hand-edit; they will be overwritten if setup ever regenerates this tab."]
  ]);
  return rows;
}
