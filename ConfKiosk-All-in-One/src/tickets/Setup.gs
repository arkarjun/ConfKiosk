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

// Hoisted to module scope (2026-12-17) so QuestionBank.gs's admin "add
// question" action can run the exact same reserved-name check this
// function already runs at full-setup time, catching a bad QuestionId
// the moment it is typed rather than only at the next setup run.
var REGISTRATIONS_FIXED_HEADERS_ = ['RegistrationId', 'Timestamp', 'TicketTypeId', 'CouponCode', 'Price', 'Status', 'QRCode', 'CheckedIn', 'CheckedInAt', 'CheckedInBy', 'CheckInCode', 'PaymentRef', 'SenderId'];
var RESERVED_HEADERS_ = REGISTRATIONS_FIXED_HEADERS_.concat(['Answers']);

function ticketsSetup_(ss) {
  var ticketTypes = ensureSheet_(ss, SHEET_TICKET_TYPES, ['TicketTypeId', 'Name', 'Price', 'Active']);
  var questions = ensureSheet_(ss, SHEET_TICKETS_QUESTIONS, ['QuestionId', 'Label', 'Type', 'Required', 'ValidationRule', 'Options', 'Order']);
  var coupons = ensureSheet_(ss, SHEET_COUPONS, ['Code', 'Mode', 'DiscountPercent', 'MaxUses', 'UsedCount', 'Status', 'Remaining']);
  var checkinStaff = ensureSheet_(ss, SHEET_CHECKIN_STAFF, ['Email', 'Pin', 'Active', 'CreatedAt']);

  // Default rows and Config migrations run before Registrations' column
  // list is worked out below (2026-12-17 fix): that computation reads
  // Tickets_Questions (for name/email/phone) and Config's CheckinMode/
  // CheckinDates (for the per-day check-in columns), so on a brand-new
  // Sheet both must already be in place by then - otherwise Registrations
  // is built missing those columns, permanently, even though the admin
  // page still shows them as headers (it reads Tickets_Questions and
  // Config fresh on every page load, independent of what actually exists
  // on Registrations). A second run of setup does self-heal this -
  // ensureColumns_ only ever appends what is missing - but putting this
  // first means a brand-new Sheet's first-ever run gets it right straight
  // away.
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
  migrateLegacyCheckinConfig_(ss);
  migratePaymentQrToDrive_(ss);
  seedTicketsConfig_(ss);

  // Registrations' column list is built fresh every run: the fixed
  // columns the app itself owns, then one column per live
  // Tickets_Questions question (named by QuestionId, the stable field
  // name - not the editable Label), then one TRUE/FALSE column per
  // Certify certificate type (if Certify is installed), then - for a
  // multi-day event only (see ticketsGetEventDates_ in
  // TicketsConfig.gs) - a "CheckedIn: <date>"/"CheckedInAt: <date>"
  // pair of columns per event day. ensureColumns_ only ever appends
  // whatever is missing, at the end, so a brand-new question,
  // certificate type or event day lands as a new column without
  // touching anything already there - including a column an organiser
  // has since dragged elsewhere by hand, since every read/write to
  // this tab elsewhere in Tickets looks a column up by this header
  // text, never by a hardcoded position (see src/kernel/SheetStore.gs:
  // findRowByHeader_/setRowByHeader_/appendRowByHeader_/allRowsByHeader_).
  //
  // The legacy Answers column (JSON, one blob per registration) is
  // deliberately left out of this list: registrations from before each
  // question had its own column still have their answers there, and
  // nothing here removes or rewrites that column, but no new
  // registration is written to it any more now every question gets
  // its own column - keeping both would just be the same answer
  // twice. ticketsBackfillQuestionColumns_ below can spread an old
  // row's JSON into the new per-question columns, if wanted.
  // A QuestionId becomes a literal Registrations column header (see
  // above), so a QuestionId that collides with one of Registrations'
  // own reserved names, or with the "Certificate: ..." or
  // "CheckedIn: ..." patterns used for certificate-flag and per-day
  // check-in columns, would silently alias an existing column rather
  // than getting its own - e.g. a QuestionId of "Status" would have
  // its answers written straight into the real Status column,
  // corrupting it. Rejected outright here, with a clear error naming
  // the offending question, so a bad QuestionId can never silently
  // reach that point.
  var questionHeaders = ticketsGetQuestions_(ss).map(function (q) {
    var qid = q.QuestionId;
    if (RESERVED_HEADERS_.indexOf(qid) !== -1) {
      throw new Error('Tickets setup stopped: Tickets_Questions has a question with QuestionId "' + qid + '", which is one of Registrations\' own reserved column names (' + RESERVED_HEADERS_.join(', ') + '). Rename that question\'s QuestionId in Tickets_Questions (e.g. to "' + qid + '_q") and run setup again.');
    }
    if (qid.indexOf('Certificate: ') === 0) {
      throw new Error('Tickets setup stopped: Tickets_Questions has a question with QuestionId "' + qid + '", which collides with the "Certificate: ..." pattern used for certificate-flag columns. Rename that question\'s QuestionId in Tickets_Questions and run setup again.');
    }
    if (qid.indexOf('CheckedIn: ') === 0 || qid.indexOf('CheckedInAt: ') === 0) {
      throw new Error('Tickets setup stopped: Tickets_Questions has a question with QuestionId "' + qid + '", which collides with the "CheckedIn: ..."/"CheckedInAt: ..." pattern used for the per-day check-in columns. Rename that question\'s QuestionId in Tickets_Questions and run setup again.');
    }
    return qid;
  });
  var certHeaders = (typeof certifyGetCertTypesForIntegration_ === 'function')
    ? certifyGetCertTypesForIntegration_(ss).map(function (c) { return 'Certificate: ' + c.id; })
    : [];
  var checkinHeaders = [];
  ticketsGetEventDates_(ss).forEach(function (d) {
    checkinHeaders.push('CheckedIn: ' + d);
    checkinHeaders.push('CheckedInAt: ' + d);
  });
  var registrationsHeaders = REGISTRATIONS_FIXED_HEADERS_.concat(questionHeaders).concat(certHeaders).concat(checkinHeaders);

  var registrations = ensureSheet_(ss, SHEET_REGISTRATIONS, registrationsHeaders);
  ensureColumns_(registrations, registrationsHeaders);
  var dashboard = ensureSheet_(ss, SHEET_DASHBOARD, ['Metric', 'Value']);

  applyTicketsValidations_(ticketTypes, questions, coupons, ss);
  buildTicketsDashboard_(dashboard);

  applyModuleTabColors_(ss, 'tickets', [SHEET_TICKET_TYPES, SHEET_TICKETS_QUESTIONS, SHEET_COUPONS, SHEET_REGISTRATIONS, SHEET_DASHBOARD, SHEET_CHECKIN_STAFF]);
}

/**
 * One-time migration: before this version, a multi-day event was set
 * up as tickets.EventStartDate (a start date) + tickets.EventDays (a
 * day count). From this version on the admin page's Event settings
 * instead store an explicit, admin-picked list of dates - a Single/
 * Multi check-in toggle (tickets.CheckinMode) plus the dates
 * themselves (tickets.CheckinDates, a JSON array) - see
 * TicketsConfig.gs's ticketsGetEventDates_ and docs/tickets.md. Runs
 * once, before seedTicketsConfig_ seeds CheckinMode/CheckinDates'
 * defaults, so it can tell "never configured" apart from
 * "deliberately single-day": if tickets.CheckinMode is already
 * present (set by an earlier run of this same migration, or because
 * an admin has already used the new Single/Multi toggle), this is a
 * no-op. EventStartDate/EventDays are left in the Sheet exactly as
 * they were, unused from now on - nothing is deleted.
 */
function migrateLegacyCheckinConfig_(ss) {
  var raw = getConfigMap_(ss);
  if (raw['tickets.CheckinMode'] !== undefined) return;
  var startRaw = String(raw['tickets.EventStartDate'] || '').trim();
  var days = Number(raw['tickets.EventDays']) || 1;
  var dates = [];
  if (startRaw && days > 1) {
    var start = new Date(startRaw + 'T00:00:00');
    if (!isNaN(start.getTime())) {
      for (var i = 0; i < days; i++) {
        var d = new Date(start.getTime());
        d.setDate(d.getDate() + i);
        dates.push(Utilities.formatDate(d, 'Asia/Kolkata', 'yyyy-MM-dd'));
      }
    }
  }
  setConfigValues_(ss, {
    'tickets.CheckinMode': dates.length ? 'multi' : 'single',
    'tickets.CheckinDates': JSON.stringify(dates)
  });
}

/**
 * One-time migration: before this version, the payment QR code image
 * was stored directly in a Config cell as a data: URI
 * (tickets.PaymentQrDataUri), capped at roughly 35KB by a hard Google
 * Sheets cell-size limit. From this version on it is uploaded to
 * Google Drive instead and only the file's ID is kept in Config
 * (tickets.PaymentQrFileId) - see TicketsConfig.gs's
 * ticketsPaymentQrImageUrl_ and docs/tickets.md's "Payment QR image
 * storage" note. Runs once, before seedTicketsConfig_ seeds
 * PaymentQrFileId's blank default: if tickets.PaymentQrFileId is
 * already present (set by an earlier run of this same migration, or
 * because an admin has already re-uploaded via the new Drive-backed
 * flow), this is a no-op. tickets.PaymentQrDataUri is left in the
 * Sheet exactly as it was, unused from now on - nothing is deleted.
 * Wrapped in a try/catch: a Drive failure here (for example, this
 * runs in a context with no Drive authorisation yet) is logged rather
 * than thrown, so it cannot block the rest of setup - an admin can
 * always just re-upload the QR image from the admin page afterwards.
 */
function migratePaymentQrToDrive_(ss) {
  var raw = getConfigMap_(ss);
  if (raw['tickets.PaymentQrFileId'] !== undefined && raw['tickets.PaymentQrFileId'] !== '') return;
  var legacy = String(raw['tickets.PaymentQrDataUri'] || '').trim();
  if (!legacy) return;
  try {
    var parts = ticketsExtractDataUriParts_(legacy);
    if (!parts) return;
    var blob = Utilities.newBlob(Utilities.base64Decode(parts.base64), parts.mimeType, 'payment-qr.' + parts.extension);
    ticketsUploadPaymentQrBlob_(ss, blob);
  } catch (err) {
    log_(ss, 'tickets', 'setup', 'payment_qr_migration_failed', String(err));
  }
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
 * rows. Registrations columns are found by header text (see
 * ticketsSetup_'s own comment on why), not a hardcoded position, and
 * every "Certificate: ..." or "CheckedIn: ..." column found gets the
 * same checkbox rule as the original CheckedIn column, whatever
 * certificate types or event days happen to exist right now.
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
  var map = getHeaderMap_(registrations);
  if ('CheckedIn' in map) {
    registrations.getRange(2, map['CheckedIn'] + 1, LAST_ROW - 1, 1).setDataValidation(checkboxRule());
  }
  if ('Status' in map) {
    registrations.getRange(2, map['Status'] + 1, LAST_ROW - 1, 1).setDataValidation(listRule(['Pending Payment', 'Payment Submitted', 'Confirmed', 'Cancelled']));
  }
  Object.keys(map).forEach(function (h) {
    if (h.indexOf('Certificate: ') === 0 || h.indexOf('CheckedIn: ') === 0) {
      registrations.getRange(2, map[h] + 1, LAST_ROW - 1, 1).setDataValidation(checkboxRule());
    }
  });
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
 *
 * These formulas still name Registrations' Status/CheckedIn columns by
 * their Sheets letter (F/I), unlike the rest of this module - a Sheets
 * formula has no way to look a column up by header text, so this is
 * the one place position still matters. Status and CheckedIn are both
 * the first two fixed headers in REGISTRATIONS_FIXED_HEADERS_'s own
 * run (after RegistrationId/Timestamp/TicketTypeId/CouponCode/Price),
 * so they land at F/I on a brand-new Sheet; if an organiser ever drags
 * either column elsewhere, these two formulas (only these two) would
 * need updating by hand to match. "Checked in" here still means
 * "checked in on at least one day" even on a multi-day event: every
 * check-in action (see CheckIn.gs's ticketsApplyCheckIn_) always
 * updates this original CheckedIn column alongside whichever per-day
 * column it actually recorded, so this formula keeps meaning the same
 * thing without needing a per-day breakdown here.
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
    ['Tickets_Questions', 'QuestionId', "A short internal code, no spaces. This becomes the name of that question's own column on Registrations - don't change it once people have registered. Must not be one of Registrations' other column names (RegistrationId, Timestamp, TicketTypeId, CouponCode, Price, Status, QRCode, CheckedIn, CheckedInAt, CheckedInBy, CheckInCode, PaymentRef, SenderId, Answers) and must not start with \"Certificate: \", \"CheckedIn: \" or \"CheckedInAt: \" - setup will refuse to run and show a clear error naming the offending question until it is renamed."],
    ['Tickets_Questions', 'Label', 'The question text shown to registrants on the form. Safe to reword any time - unlike QuestionId, this is never used as a column name.'],
    ['Tickets_Questions', 'Type', 'One of: text, email, tel, dropdown, textarea. Controls which input the form shows.'],
    ['Tickets_Questions', 'Required', 'TRUE/FALSE (checkbox) - whether the registrant must fill this in.'],
    ['Tickets_Questions', 'ValidationRule', 'One of: nonempty, email, digits:10 (any digit count, e.g. digits:6), numeric, url - or leave blank for no extra check. Enforced on the server, not just the browser.'],
    ['Tickets_Questions', 'Options', 'Only used when Type = dropdown. The choices, separated by a | character, e.g. Yes|No|Maybe.'],
    ['Tickets_Questions', 'Order', 'A number controlling where this field falls on the form - lower numbers appear first. Does not control where its column falls on Registrations - a new question is always added as a new column at the end; move it by hand afterwards if you would rather it sat next to a related one.'],
    ['Coupons', 'Code', 'The code registrants type in at checkout.'],
    ['Coupons', 'Mode', 'shared = one code many people can use (first-come-first-served, capped by MaxUses) - good for bulk sharing in one group/poster. batch = many distinct one-time codes, one per person. Both are generated from the admin page.'],
    ['Coupons', 'DiscountPercent', 'A number 0-100. 100 means a free registration.'],
    ['Coupons', 'MaxUses', 'How many times this code can be used in total. Batch codes are normally 1.'],
    ['Coupons', 'UsedCount', "Maintained automatically by the app - don't hand-edit."],
    ['Coupons', 'Status', 'active, exhausted, or disabled. Exhausted/disabled codes are rejected at checkout. Set to disabled yourself to kill a code early.'],
    ['Coupons', 'Remaining', "Maintained automatically (MaxUses minus UsedCount) - don't hand-edit."],
    ['Registrations', '(all columns)', "Written by the app as people register - don't hand-edit. Use the admin page's Cancel/Confirm buttons instead of editing Status directly. Columns are found by this header row's text, not by position, so you can safely drag a column elsewhere on this sheet (e.g. to sit a question next to a related one) without breaking anything."],
    ['Registrations', 'Status', 'Pending Payment (free/100%-off tickets skip straight to Confirmed), Payment Submitted (registrant has entered a payment reference and sender ID, awaiting admin verification), Confirmed, or Cancelled.'],
    ['Registrations', 'PaymentRef', 'The payment reference number (UTR) the registrant typed in, for an admin to cross-check against a bank/UPI statement. Blank until a non-zero-price registrant reaches the payment step.'],
    ['Registrations', 'SenderId', 'The UPI ID or phone number the registrant says they paid from. Same timing as PaymentRef.'],
    ['Registrations', '(one column per question)', "Every Tickets_Questions question gets its own column here, named by QuestionId (e.g. name, email, phone, or a custom one you add) - added automatically as a new column at the end the next time setup runs after a question is added. This is the complete, current record of what a registrant answered."],
    ['Registrations', 'Answers', "Historical only. Registrations made before every question had its own column stored all their answers here as one JSON blob - that data is untouched and still readable, but no new registration writes to this column any more. See ticketsBackfillQuestionColumns_ in Setup.gs if you want an old registration's answers copied into the newer per-question columns too."],
    ['Registrations', '(one "Certificate: ..." column per certificate type)', "TRUE/FALSE, one column per certificate type currently configured in Certify (only appears if Certify is set up on this Sheet). Tick TRUE yourself to mark a registrant for that certificate - this is purely a flag for you to track manually; nothing here sends a certificate or changes anything in Certify automatically."],
    ['Registrations', 'QRCode', "A self-generated QR code image (a long data: URI, not a link) encoding CheckInCode, not the full RegistrationId. It's normal for this cell to look like a huge blob of text."],
    ['Registrations', 'CheckedIn', 'TRUE once the registrant has been checked in at the venue on at least one day. On a multi-day event (see CheckinMode/CheckinDates above) this is set the first time any day is checked in, and CheckedInAt/CheckedInBy then track the most recent check-in across any day - the separate per-day columns below hold each day\'s own status.'],
    ['Registrations', 'CheckInCode', 'A short 6-character code (also shown as text in the confirmation email, and encoded into the QRCode image) for typing in, searching by, or scanning at the check-in page.'],
    ['Registrations', 'CheckedInBy', "Who recorded the most recent check-in: the check-in desk staff member's own email, verified against the CheckinStaff tab when they logged in to the check-in page (see CheckinStaff below) - not a Google sign-in, but a real, attributable identity rather than a shared PIN."],
    ['Registrations', '(one "CheckedIn: <date>"/"CheckedInAt: <date>" pair per event day)', 'Only appears once CheckinMode is set to multi and at least one date is listed in CheckinDates - see those two rows above, set from the admin page\'s Event settings, not hand-edited here. One TRUE/FALSE + timestamp pair per event day, so the same registrant can be checked in separately on each day rather than just once overall. A registration already checked in for one day can still be checked in for a different day; it is only rejected as "already checked in" for the same day twice.'],
    ['CheckinStaff', 'Email', 'A check-in desk volunteer\'s email, used to log in to the check-in page (together with Pin) instead of a Google sign-in. Added/deactivated from the admin page\'s Check-in staff section, not hand-edited here.'],
    ['CheckinStaff', 'Pin', 'A 4-character PIN auto-generated when this person was added, shown once to the admin to relay to them. Regenerate it from the admin page if it needs to change.'],
    ['CheckinStaff', 'Active', 'TRUE to allow this email+PIN pair to log in at check-in, FALSE to revoke it without deleting the row (so their past CheckedInBy entries stay meaningful).'],
    ['CheckinStaff', 'CreatedAt', 'When this check-in staff member was added - maintained automatically.'],
    ['Dashboard', '(all)', "Live formulas reading from Registrations/Coupons. Don't hand-edit; they will be overwritten if setup ever regenerates this tab."]
  ]);
  return rows;
}

/**
 * One-time manual utility: for any registration that still only has
 * its answers in the legacy Answers JSON column (written before this
 * build moved to one column per question), copies each answer across
 * into its own question column, matched by QuestionId. Never
 * overwrites a cell that already has a value, and never touches the
 * legacy Answers column itself - that stays exactly as it was, a
 * frozen historical record. Not called by ticketsSetup_ or any kernel
 * seam - run it by hand from the Apps Script editor (pick
 * ticketsBackfillQuestionColumns_ from the function dropdown, then
 * Run) only if you want old registrations to show these columns too;
 * every new registration gets them automatically from this build
 * onward.
 */
function ticketsBackfillQuestionColumns_() {
  var ss = getKernelSs_();
  var sheet = getSheetOrThrow_(ss, SHEET_REGISTRATIONS);
  var map = getHeaderMap_(sheet);
  if (!('Answers' in map)) return; // nothing to migrate from
  var answersCol = map['Answers'];
  var rows = sheet.getDataRange().getValues();
  var updated = 0;
  for (var i = 1; i < rows.length; i++) {
    if (!rows[i][0]) continue; // blank/validation-only row, not a real registration
    var raw = rows[i][answersCol];
    if (!raw) continue;
    var answers = {};
    try { answers = JSON.parse(raw); } catch (e) { continue; }
    var changed = false;
    Object.keys(answers).forEach(function (qid) {
      if (qid in map && !rows[i][map[qid]]) {
        sheet.getRange(i + 1, map[qid] + 1).setValue(answers[qid]);
        changed = true;
      }
    });
    if (changed) updated++;
  }
  Logger.log('ticketsBackfillQuestionColumns_: updated ' + updated + ' row(s).');
}

/**
 * Same no-arguments wrapper pattern as the kernel's
 * runResetConfKiosk() (see ../kernel/Setup.gs for the full
 * explanation): ticketsBackfillQuestionColumns_ ends in an underscore,
 * so the Apps Script editor's "select function to run" dropdown hides
 * it, even though its own doc comment above says to run it from
 * there. Select and run THIS function from the dropdown instead; it
 * does nothing but call ticketsBackfillQuestionColumns_().
 */
function runTicketsBackfillQuestionColumns() {
  ticketsBackfillQuestionColumns_();
}
