/**
 * Loads the pure parts of src/kernel/*.gs into Node's global scope, the
 * way Apps Script shares one global scope across files. Only functions
 * that do not touch Apps Script services (Session, SpreadsheetApp,
 * DriveApp, PropertiesService...) are exported and tested here - same
 * convention as certify/ and pulse/'s own Node test suites. Auth.gs and
 * Setup.gs are deliberately not loaded this way: they need real Apps
 * Script (or much heavier mocking than this project's other modules
 * use) to test meaningfully - see docs/ARCHITECTURE.md "What is not
 * built yet".
 */
const path = require('path');
['SheetStore', 'Config'].forEach((f) => {
  Object.assign(global, require(path.join(__dirname, '..', 'src', 'kernel', f + '.gs')));
});
