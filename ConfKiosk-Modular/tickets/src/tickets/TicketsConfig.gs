/**
 * TicketsConfig.gs - Tickets' own settings, stored as "tickets.<Key>"
 * rows in the kernel's shared Config tab (see ../kernel/Config.gs's
 * moduleConfig_), matching the pattern already used for Certify and
 * Pulse (see ../../docs/certify.md, ../../docs/pulse.md).
 *
 * One exception: AdminDeploymentUrl is NOT duplicated as
 * "tickets.AdminDeploymentUrl". There is exactly one admin deployment
 * for the whole combined project (see ../../docs/ARCHITECTURE.md
 * "Admin identity"), so it is the kernel's own shared, unprefixed
 * AdminDeploymentUrl (../kernel/Config.gs's KERNEL_CONFIG_KEYS_) -
 * the same URL Tickets' denial page already needed to show a visitor
 * who isn't an admin. Certify and Pulse don't surface this in their
 * own denial messages today, so this is Tickets' own use of it; see
 * docs/tickets.md for the EventName/SenderName/ReplyTo duplication
 * this still leaves across modules, left as-is for this pass.
 */

/** Every Config key Tickets understands, with its starting value and a plain-language note. */
var TICKETS_CONFIG_KEYS_ = [
  ['EventName', 'My Conference', 'Event name. Shown on the registration form, the page title, and in {{eventName}} email tokens.'],
  ['SenderName', 'My Conference Registrations', 'The "from name" on confirmation emails.'],
  ['ReplyTo', '', 'Where replies to confirmation emails go. Blank falls back to your Google account.'],
  ['MaxRegistrationsShown', 200, 'A soft cap shown on the admin page (not enforced).'],
  ['EmailIntro', 'Your registration for {{eventName}} is confirmed.', "The confirmation email's opening line. Plain text only. {{name}} and {{eventName}} are replaced automatically."],
  ['EmailNote', '', 'Optional extra line shown right after EmailIntro - parking info, a sponsor thank-you, whatever is useful. Leave blank to omit it entirely. Same tokens as EmailIntro.'],
  ['PaymentQrDataUri', '', 'The payment QR code image, uploaded from the admin page (Event settings). Shown to anyone registering for a ticket type with a price above zero. Holds the image itself, encoded as text - do not hand-edit this cell.'],
  ['PaymentInstructions', 'Scan this QR code with any UPI app to pay the amount shown, then enter the payment reference number and the UPI ID or phone number you paid from below.', 'Plain-text instructions shown above the payment QR code on the registration page.'],
  ['PaymentDelayHours', 24, 'How many hours after an admin verifies a payment a registrant should expect their ticket email. Shown on the "payment submitted" confirmation screen.'],
  ['SupportEmail', '', 'Contact email shown to registrants if they do not receive their ticket within PaymentDelayHours. Blank falls back to ReplyTo.'],
  ['EventStartDate', '', "First day of the event (yyyy-mm-dd, e.g. 2026-12-13). Leave blank for a single-day event - check-in then uses one shared CheckedIn column, exactly as before this feature existed. Used together with EventDays to generate both the check-in page's day selector and Registrations' per-day check-in columns."],
  ['EventDays', 1, 'How many days the event runs, starting from EventStartDate. 1 (or EventStartDate left blank, or not a recognisable date) means a single-day event - no day selector on the check-in page, no extra Registrations columns, nothing about check-in changes. 2 or more adds a "CheckedIn: <date>" / "CheckedInAt: <date>" pair of columns per day, so each day is checked in separately.']
];

function ticketsGetConfig_(ss) {
  var config = {};
  TICKETS_CONFIG_KEYS_.forEach(function (k) { config[k[0]] = k[1]; });
  var raw = moduleConfig_(getConfigMap_(ss), 'tickets.');
  Object.keys(raw).forEach(function (key) { config[key] = raw[key]; });
  config.AdminDeploymentUrl = getConfigMap_(ss).AdminDeploymentUrl || '';
  return config;
}

/**
 * The configured list of event dates (yyyy-MM-dd strings, in order),
 * derived from EventStartDate + EventDays. Returns [] for a
 * single-day event - EventStartDate blank, EventDays 1 or less, or
 * EventStartDate not a recognisable date - which is the signal every
 * other multi-day check-in helper (ticketsSetup_, CheckIn.gs,
 * ticketsAdminListRegistrations) uses to fall back to the original
 * single CheckedIn/CheckedInAt/CheckedInBy columns, so an organiser
 * who never touches these two settings sees no change at all.
 */
function ticketsGetEventDates_(ss) {
  var config = ticketsGetConfig_(ss);
  var startRaw = String(config.EventStartDate || '').trim();
  var days = Number(config.EventDays) || 1;
  if (!startRaw || days <= 1) return [];
  var start = new Date(startRaw + 'T00:00:00');
  if (isNaN(start.getTime())) return [];
  var dates = [];
  for (var i = 0; i < days; i++) {
    var d = new Date(start.getTime());
    d.setDate(d.getDate() + i);
    dates.push(Utilities.formatDate(d, 'Asia/Kolkata', 'yyyy-MM-dd'));
  }
  return dates;
}

/**
 * Same list as ticketsGetEventDates_, but each entry paired with a
 * short human label ("Day 1 - 13 Dec") for the check-in page's day
 * selector and the admin page's per-day columns - computed
 * server-side (not left to client-side Date parsing) so the label
 * always matches the project's Asia/Kolkata timezone regardless of
 * the visitor's own device/browser timezone.
 */
function ticketsGetEventDateOptions_(ss) {
  return ticketsGetEventDates_(ss).map(function (iso, i) {
    var d = new Date(iso + 'T00:00:00');
    return { date: iso, label: 'Day ' + (i + 1) + ' - ' + Utilities.formatDate(d, 'Asia/Kolkata', 'd MMM') };
  });
}
