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
  ['EmailNote', '', 'Optional extra line shown right after EmailIntro - parking info, a sponsor thank-you, whatever is useful. Leave blank to omit it entirely. Same tokens as EmailIntro.']
];

function ticketsGetConfig_(ss) {
  var config = {};
  TICKETS_CONFIG_KEYS_.forEach(function (k) { config[k[0]] = k[1]; });
  var raw = moduleConfig_(getConfigMap_(ss), 'tickets.');
  Object.keys(raw).forEach(function (key) { config[key] = raw[key]; });
  config.AdminDeploymentUrl = getConfigMap_(ss).AdminDeploymentUrl || '';
  return config;
}
