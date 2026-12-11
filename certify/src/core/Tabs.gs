/**
 * Tabs.gs - the one place that names every tab Certify reads or writes.
 *
 * Each shell hands the core a Spreadsheet; the core then looks tabs up by
 * these names only. When Certify later runs inside the shared ConfKiosk
 * Sheet, this is the file that changes (for example Participants mapping
 * to the Tickets Registrations tab). Nothing else hard-codes a tab name.
 *
 * Tabs Certify owns:    Certify_Issued
 * Tabs Certify shares:  Config (keys are prefixed "certify."), Admins
 * Tab Certify reads:    Participants (one extra checkbox column per
 *                       certificate type, headed "certify.<id>")
 */

var SHEET_PARTICIPANTS = 'Participants';
var SHEET_CONFIG = 'Config';
var SHEET_ADMINS = 'Admins';
var SHEET_ISSUED = 'Certify_Issued';

// Every Config key and every per-certificate Participants column starts
// with "certify." (see CERT_PREFIX_ in CertTypes.gs), so Certify never
// collides with another module sharing the same Sheet.
