# Changelog

All notable changes to this project are documented here. Format loosely
follows [Keep a Changelog](https://keepachangelog.com/).

## [Unreleased]

## [0.3.0] - 2026-12-11

### Added
- **Multiple certificate types per event** (Participation, Talk,
  Volunteer, and so on). Each type has its own background image, field
  positions, email subject and body, and recipients. The Admin panel has a
  row of type buttons, an **Add certificate type** box and a **Remove this
  type** button; steps 1 to 4 then work on the selected type.
- One checkbox column per type on the Participants tab, headed
  `certify.<type>`: TRUE issues that certificate, FALSE or empty does not.
  Adding a type creates its column for you.
- New `Certify_Issued` tab (CertId, Email, EmailStatus, SentDate,
  Downloaded, FirstDownloadDate) holding email and download status per type
  and person. Created automatically.
- Participant portal: a person due several certificates gets a list to
  choose from; a link with `cert=<type>` opens that certificate directly.
- `{{CertificateName}}` email placeholder.
- Sending stops cleanly when the daily email limit is reached and says how
  many were left; run it again later to continue.
- Tests for certificate ids, Config keys and the per-type flags
  (`test/cert-types.test.js`).

### Changed
- **Breaking, no migration** (only test installs existed): all Config keys
  now start with `certify.` and the per-type ones with `certify.<type>.`.
  `ParticipantPortalUrl`, `DefaultEventName`, `EmailFromName`,
  `ReplyToEmail` became `certify.PortalUrl`, `certify.EventName`,
  `certify.EmailFromName`, `certify.ReplyToEmail`; design and email keys
  moved under the type. Re-import `templates/starter_config.csv` and
  `templates/starter_participants.csv` into a fresh Sheet.
- The `SendEmail`, `EmailStatus`, `SentDate`, `Downloaded` and
  `FirstDownloadDate` columns are no longer used on the Participants tab.
  Required columns are now just `Name`, `Email` and `Code`.
- Tab names live in one file, `src/core/Tabs.gs`, ready for a per-type
  recipient source in a later version.
- Participant portal functions renamed: `participantListCerts`,
  `participantGetCertData` (replacing `participantValidateAndGetCertData`);
  `participantConfirmDownload` takes the certificate type.

### Fixed
- The Admin panel's participants list could fail to load when a sheet held
  real date cells, because a Date cannot be returned through
  `google.script.run`. Dates are now sent as text.
- The result of **Send emails** was immediately replaced by "N loaded";
  it now stays visible.
- The pages no longer print the `event` and `cert` URL parameters into
  their scripts unescaped.

## [0.2.1] - 2026-12-10

### Fixed
- `npm run build:*` no longer deletes `build/<mode>/.clasp.json`, so
  `npm run push:bound` / `push:standalone` keep working after the first
  `clasp create`.
- Docs: setup commands now say to run from inside the `certify` folder
  (running `npm` from elsewhere fails with `ENOENT ... package.json`),
  use `npx clasp` (clasp is a project-local dependency), list the
  prerequisites (Node.js, the Apps Script API switch, clone), and put
  each command in its own code block.

## [0.2.0] - 2026-12-10

### Added
- Admin panel step 1: shows the sheet's column headers and lets the admin
  choose which ones appear on the certificate (`Config.SelectedFields`).
- Two-column designer: style controls on the left, live sample on the
  right showing each field's column header in the chosen style.
- Font dropdown (Chilanka, Inter, Merriweather via Google Fonts) and a
  colour swatch next to the hex code. Fonts are loaded before the
  participant's canvas is drawn.
- Select all / Clear all for the Send? column (one batched write).
- Drag-to-position now uses pointer events (works with touch).

### Changed
- Email placeholders are no longer a fixed list: every column header is
  available as `{{Header}}` (spaces and any letter case allowed).
  `DefaultEventName` is now actually used when a row has no `EventName`.
- Docs: appsscript.json linked, the file holding `setupAddMeAsAdmin`
  named, HTML file naming spelled out, and the standalone registry step
  fixed (the editor cannot pass arguments - use a Script Property).

## [0.1.0] - 2026-09-27

Initial open-source restructure.

### Added
- Shared core modules (`src/core/`): Auth, Config, Fields, Codes, Email,
  Participants, Render, Web - all operating on an `EventContext` rather
  than assuming a single global Spreadsheet.
- Two deployment shells: `src/bound/` (default, one event per Sheet) and
  `src/standalone/` (registry-based, one script for many events).
- Data-driven fields: any non-reserved column in the Participants tab is
  automatically offered as a positionable certificate field.
- `clasp`-based build/deploy workflow (`scripts/build.js` +
  `npm run build:bound` / `build:standalone` / `push:bound` /
  `push:standalone`).
- Dependency-free Node test suite for the pure logic (`test/`).
- Setup guides for both modes, an architecture doc, and standard OSS
  scaffolding (LICENSE, CONTRIBUTING.md).

### Changed
- Field positions used to be a hardcoded list of 6 fields; they're now
  discovered from the sheet at runtime.

### Known limitations (tracked, not yet fixed)
- Access codes don't expire and aren't one-time-use.
- No automated tests for the Apps Script–specific code paths (anything
  touching `SpreadsheetApp`/`DriveApp`/`MailApp`) - only the pure logic is
  covered.
