/**
 * Setup.gs - certifySetup_(ss), called by the kernel's setupEverything()
 * (see ../kernel/Setup.gs), and certifyReadmeRows_(), called by the
 * kernel's writeReadMe_ (see ../kernel/ReadMe.gs). Safe to run again:
 * never overwrites a row an organiser has already filled in.
 */

function certifySetup_(ss) {
  ensureSheet_(ss, SHEET_PARTICIPANTS, REQUIRED_PARTICIPANT_HEADERS);
  getIssuedSheet_(ss); // creates Certify_Issued with its header row if missing

  applyModuleTabColors_(ss, 'certify', [SHEET_PARTICIPANTS, SHEET_ISSUED]);
}

function certifyReadmeRows_() {
  return [
    ['Participants', '', 'Certify\'s own list of people, independent of any other module (see the project\'s docs/OVERVIEW.md on why Certify keeps its own tab rather than reading Tickets\' directly, for now). Name, Email and Code are required; add any other column you like (Designation, Team, Hours...) - every column becomes a {{Placeholder}} in certificate emails and a positionable field on the certificate itself.'],
    ['Participants', 'Code', 'A unique access code per person. Generate these from the Admin panel once your list is in.'],
    ['Participants', 'certify.<id>', 'One checkbox column per certificate type (added automatically when you create a type from the Admin panel). TRUE issues that certificate to that row.'],
    ['Certify_Issued', '', 'One row per certificate type and person: whether it has been emailed and downloaded. Do not hand-edit - a person with no row here simply has not been emailed or downloaded anything yet.'],
    ['Config', 'certify.*', 'Certificate types and event-wide certificate settings (sender name, reply-to, the Participant Portal URL). Manage these from the Admin panel rather than editing the Sheet directly.']
  ];
}
