/**
 * Tabs.gs - the tabs Tickets owns. Config, Admins and Log are the
 * kernel's shared tabs now (see ../kernel/SheetStore.gs and
 * ../kernel/Auth.gs); Tickets no longer has its own copies.
 *
 * "Questions" is renamed "Tickets_Questions" here - the one tab-name
 * collision on record with Pulse, which also has a "Questions" tab
 * with different columns (registration-form questions for ticket
 * buyers here, vs Pulse's post-event feedback questions) - see the
 * project decision doc, "Tab naming, colour and dashboards".
 */

var SHEET_TICKET_TYPES = 'TicketTypes';
var SHEET_TICKETS_QUESTIONS = 'Tickets_Questions';
var SHEET_COUPONS = 'Coupons';
var SHEET_REGISTRATIONS = 'Registrations';
var SHEET_DASHBOARD = 'Dashboard';
var SHEET_CHECKIN_STAFF = 'CheckinStaff';
