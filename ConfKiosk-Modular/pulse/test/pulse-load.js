/**
 * Loads the pure parts of the kernel and Pulse's own .gs files into
 * Node's global scope, the way Apps Script shares one global scope
 * across every file in the project (same technique as pulse/test/load.js
 * in the original standalone project).
 */
const path = require('path');
const root = path.join(__dirname, '..');
[
  path.join(root, 'src', 'kernel', 'SheetStore.gs'),
  path.join(root, 'src', 'kernel', 'Config.gs'),
  path.join(root, 'src', 'pulse', 'PulseConfig.gs'),
  path.join(root, 'src', 'pulse', 'Questions.gs'),
  path.join(root, 'src', 'pulse', 'Responses.gs'),
  path.join(root, 'src', 'pulse', 'Attendees.gs'),
  path.join(root, 'src', 'pulse', 'Mailer.gs'),
  path.join(root, 'src', 'pulse', 'Setup.gs')
].forEach((p) => { Object.assign(global, require(p)); });
