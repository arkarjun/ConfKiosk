/**
 * Web.gs - Tickets' kernel seam (ticketsDoGet_) and every function the
 * Register/AdminPage/CheckInPage pages call through google.script.run,
 * each prefixed "tickets" (see ../../docs/tickets.md for the full list
 * of renames, including the ones that closed an existing "this
 * function has no trailing underscore, so it is already public"
 * concern this port found along the way).
 *
 *   ?module=tickets                    -> the public registration form
 *   ?module=tickets&page=admin         -> the admin page (Admins tab only)
 *   ?module=tickets&page=checkin       -> the check-in page (PIN, not
 *                                          Google sign-in - see CheckIn.gs)
 */

function ticketsDoGet_(e, ss) {
  var page = ((e && e.parameter && e.parameter.page) || 'register').toLowerCase();

  if (page === 'admin') {
    var email = getActiveEmail_();
    if (!isEmailAdmin_(ss, email)) return ticketsDeniedPage_(ss);
    return renderTemplate_('tickets/ui/AdminPage', { adminEmail: email }, ticketsGetConfig_(ss).EventName || 'Registration');
  }

  if (page === 'checkin') {
    // Gated by the check-in PIN inside ticketsCheckInByCode/
    // ticketsCheckInSearch/ticketsCheckInById, not here - see
    // CheckIn.gs's file comment for why. The page itself only
    // collects the PIN and a code/search/scan; it needs no Google
    // sign-in to view. eventDates is [] for a single-day event (see
    // TicketsConfig.gs's ticketsGetEventDateOptions_), in which case
    // the page shows no day selector at all - not sensitive, so
    // computed here rather than behind a further PIN-gated call.
    return renderTemplate_('tickets/ui/CheckInPage', { eventDates: ticketsGetEventDateOptions_(ss) }, ticketsGetConfig_(ss).EventName || 'Registration');
  }

  var config = ticketsGetConfig_(ss);
  return renderTemplate_('tickets/ui/Register', {
    paymentQrImageUrl: ticketsPaymentQrImageUrl_(config.PaymentQrFileId),
    paymentInstructions: config.PaymentInstructions || ''
  }, config.EventName || 'Registration');
}

/**
 * Shown instead of the admin page when the visitor isn't a recognised
 * admin. On the public deployment this is everyone, by design - see
 * ../kernel/Web.gs's own comment on the two-deployment pattern.
 */
function ticketsDeniedPage_(ss) {
  var adminUrl = getConfigMap_(ss).AdminDeploymentUrl;
  var extra = adminUrl
    ? '<p>Organisers: use the admin link instead - <a target="_top" href="' + escapeHtml_(adminUrl) + '">' + escapeHtml_(adminUrl) + '</a></p>'
    : '';
  return simplePage_('Tickets admin', 'You are not authorised to view this page.', extra);
}
