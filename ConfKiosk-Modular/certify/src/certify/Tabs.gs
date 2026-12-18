/**
 * Tabs.gs - the tabs Certify owns.
 *
 * Config and Admins are the kernel's shared tabs now (see
 * ../kernel/Config.gs, ../kernel/Auth.gs) - Certify's own Config keys
 * all start with "certify." (CERT_PREFIX_ in CertTypes.gs), so the
 * shared Config tab never collides with another module. Nothing else in
 * this module hard-codes a tab name.
 *
 * Participants is a plain default sheet, offered as the "Add
 * certificate type" wizard's default input sheet - it is not special
 * infrastructure any more (see docs/certify.md "Old-style Certify
 * retired"). A certificate type may just as well be pointed at any
 * other sheet instead.
 */

var SHEET_PARTICIPANTS = 'Participants';
