/**
 * Tabs.gs - the tabs Pulse owns. Config, Admins and Log are the
 * kernel's shared tabs now (see ../kernel/SheetStore.gs and
 * ../kernel/Auth.gs); Pulse no longer has its own copies.
 */

var SHEET_QUESTIONS = 'Pulse_Questions'; // renamed from 'Questions' - collides with Tickets' own Tickets_Questions tab in the shared Sheet
var SHEET_RESPONSES = 'Responses';
var SHEET_ATTENDEES = 'Attendees';
var SHEET_OUTBOX = 'Outbox';
