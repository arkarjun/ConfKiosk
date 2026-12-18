/**
 * Setup.gs - certifySetup_(ss), called by the kernel's setupEverything()
 * (see ../kernel/Setup.gs), and certifyReadmeRows_(), called by the
 * kernel's writeReadMe_ (see ../kernel/ReadMe.gs). Safe to run again:
 * never overwrites a row an organiser has already filled in.
 */

function certifySetup_(ss) {
  ensureSheet_(ss, SHEET_PARTICIPANTS, ['Name', 'Email']);
  applyModuleTabColors_(ss, 'certify', [SHEET_PARTICIPANTS]);
}

function certifyReadmeRows_() {
  return [
    ['Participants', '', 'A plain default sheet, offered first in the "Add certificate type" wizard - add Name and Email columns (plus whatever else your certificate needs), or point a certificate type at a different sheet entirely.'],
    ['<your chosen sheet>', 'crtfy_<id>', 'One column per certificate type, added automatically to whichever sheet you pointed it at when you created it. Its one cell carries that person\'s whole status as plain text: False (not sending), True (send, pending), the generated code (sent), or "Downloaded - <code>" (downloaded). Do not hand-edit unless you know what you are doing - see docs/certify.md.'],
    ['Config', 'certify.*', 'Certificate types and event-wide certificate settings (sender name, reply-to, the Participant Portal URL). Manage these from the Admin panel rather than editing the Sheet directly.']
  ];
}
