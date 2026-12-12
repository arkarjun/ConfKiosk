/**
 * ReadMe.gs - regenerates the "ReadMe" tab's kernel-level section
 * (shared tabs: Config, Admins, Log, ReadMe itself) and then appends
 * each present module's own section.
 *
 * A module contributes its section by defining a top-level function
 * named "<module>ReadmeRows_" returning an array of [Tab, Column, Note]
 * rows, e.g. ticketsReadmeRows_(). The kernel calls it only if it
 * exists, so this file needs no change as modules are ported in one at
 * a time - see docs/ARCHITECTURE.md. (Apps Script runs every .gs file
 * in one shared global scope, so a top-level function is reachable off
 * the global object by name - this[fnName] - without needing eval.)
 */

var README_MODULE_FNS_ = ['talksReadmeRows_', 'ticketsReadmeRows_', 'certifyReadmeRows_', 'pulseReadmeRows_'];

function writeReadMe_(ss) {
  var sheet = getSheetOrThrow_(ss, 'ReadMe');
  var rows = [
    ['ConfKiosk', '', 'This Sheet is shared by every ConfKiosk module you have set up. Config, Admins, Log and this ReadMe tab are shared; each module keeps its own tabs and its own Config.-prefixed keys.'],
    ['', '', ''],
    ['Tab', 'Column / key', 'What it is'],
    ['ReadMe', '', 'This page. Rewritten every time setupEverything runs - do not keep notes here.'],
    ['Config', 'Key / Value / Notes', 'Settings. Change the Value column only. Unprefixed keys apply to every module; a "<module>." prefix (e.g. tickets.EventName) is owned by that module only.']
  ];
  KERNEL_CONFIG_KEYS_.forEach(function (k) { rows.push(['Config', k[0], k[2]]); });
  rows = rows.concat([
    ['Admins', 'Email', 'Google accounts that may open any module\'s admin page, once that account also has edit access to the Sheet for the admin deployment. The Sheet owner always can.'],
    ['Admins', 'Role', 'Informational only - not enforced.'],
    ['Log', 'Timestamp, Module, Actor, Action, Detail', 'An append-only audit trail of what every module did and who did it. Do not hand-edit. Module says which module\'s action a row records.']
  ]);

  var globalScope = this;
  README_MODULE_FNS_.forEach(function (fnName) {
    var fn = globalScope[fnName];
    if (typeof fn === 'function') {
      rows.push(['', '', '']);
      rows = rows.concat(fn());
    }
  });

  sheet.clear();
  sheet.getRange(1, 1, rows.length, 3).setValues(rows);
  sheet.getRange(1, 1).setFontWeight('bold').setFontSize(14);
  sheet.getRange(3, 1, 1, 3).setFontWeight('bold');
  sheet.setColumnWidth(1, 120);
  sheet.setColumnWidth(2, 220);
  sheet.setColumnWidth(3, 620);
  sheet.getRange(1, 3, rows.length, 1).setWrap(true);
}
