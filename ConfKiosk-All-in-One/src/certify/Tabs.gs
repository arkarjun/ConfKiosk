/**
 * Tabs.gs - the tabs Certify owns.
 *
 * Config and Admins are the kernel's shared tabs now (see
 * ../kernel/Config.gs, ../kernel/Auth.gs) - Certify's own Config keys
 * all start with "certify." (CERT_PREFIX_ in CertTypes.gs), so the
 * shared Config tab never collides with another module. Nothing else in
 * this module hard-codes a tab name.
 */

var SHEET_PARTICIPANTS = 'Participants';
var SHEET_ISSUED = 'Certify_Issued';
