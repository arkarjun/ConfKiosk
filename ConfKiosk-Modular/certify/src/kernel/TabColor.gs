/**
 * TabColor.gs - one tab colour per module, purely so the Sheet's tab bar
 * stays scannable once several modules' tabs sit side by side (a fully
 * ported build runs to roughly fifteen tabs - see docs/ARCHITECTURE.md
 * "Tab naming, colour and dashboards"). Shared tabs (ReadMe, Config,
 * Admins, Log) are deliberately left uncoloured, so "no colour" itself
 * reads as "shared infrastructure, not one module's data".
 *
 * A module applies its own colour to its own tabs from its *Setup_,
 * once, after creating them - e.g.
 *   applyModuleTabColors_(ss, 'tickets', ['Registrations', 'Coupons', 'TicketTypes', 'Tickets_Questions', 'Dashboard']);
 */

var MODULE_TAB_COLORS_ = {
  talks: '#EA4335',   // Google red
  tickets: '#4285F4', // Google blue
  certify: '#34A853', // Google green
  pulse: '#FBBC05'    // Google yellow
};

function applyModuleTabColor_(sheet, moduleName) {
  var color = MODULE_TAB_COLORS_[moduleName];
  if (sheet && color) sheet.setTabColor(color);
}

function applyModuleTabColors_(ss, moduleName, tabNames) {
  (tabNames || []).forEach(function (name) {
    applyModuleTabColor_(ss.getSheetByName(name), moduleName);
  });
}
