# ConfKiosk-All-in-One

The combined ConfKiosk project: one Apps Script project, one Google
Sheet, every module (Tickets, Certify, Pulse, and later Talks) sharing
a kernel instead of each being its own standalone script. Read
[`../docs/OVERVIEW.md`](../docs/OVERVIEW.md) first for how the modules fit
together, then [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for how
this specific project is put together.

## Why ConfKiosk

I have organised and volunteered at a fair few conferences over the
years, State of the Map among them, usually on a budget that would
make most event planners wince. Registration running off a shared
spreadsheet. Check-in done by scanning a printed list with a
highlighter. Certificates sent out a week late because nobody had the
time to generate them properly.

Somewhere in the middle of one of those events, the thought stuck: a
small conference does not need an expensive ticketing platform or a
dedicated ops team behind it. It needs something low tech, built on
tools people already have open anyway, Google Sheets and a bit of
Apps Script.

That thought is where ConfKiosk started. It is built for the kind of
event I kept finding myself running: limited budget, small team, big
enough that doing registration and check-in by hand stops working.

Open data and open source are not an afterthought here, they are
where I come from. I have been living inside that philosophy for
years, so open-sourcing ConfKiosk was never really a decision. Anyone
running a conference on a shoestring should be able to pick this up,
set it up on their own Sheet, and use it without asking anyone's
permission.

Running something similar? I would like to hear how it goes. Find me
@arkarjun.

`ConfKiosk-Modular/` (a sibling folder) holds a standalone single-module
build of each module, generated from this project by
`scripts/derive-modular.js` rather than hand-maintained separately -
run `node scripts/derive-modular.js <certify|pulse|tickets>` (or
`--all`) after any change here, and never hand-edit anything under a
derived module's own `src/`/`test/` - it is silently overwritten the
next time someone re-derives it. See that folder's own README for its
deploy steps (the same as this project's, just with a fixed `?module=`).

## Status

- **Kernel** - router, shared Config/Admins/Log/ReadMe tabs, tab
  colours, admin and check-in authorisation - built and running on
  real Apps Script.
- **Certify** - ported and running on real Apps Script. Used in
  production to generate and send certificates for State of the Map
  Kerala 2026. See [`docs/certify.md`](docs/certify.md).
- **Pulse** - ported and running on real Apps Script. See
  [`docs/pulse.md`](docs/pulse.md).
- **Tickets** - ported and running on real Apps Script, including
  moving check-in from Google sign-in to a per-staff email+PIN pair.
  See [`docs/tickets.md`](docs/tickets.md).
- **Talks** - deprioritised for this pass, not started.

Every module above has been deployed and exercised on a real Apps
Script project at least once - see each module's own docs for what was
found and fixed along the way, and the "Known limitation" note in
`docs/ARCHITECTURE.md`'s "Admin identity" section for what this
project does not cover.

## Deploy this

Prefer to have an AI agent do this for you? Point it at
[`../docs/AGENT_SETUP.md`](../docs/AGENT_SETUP.md) instead of the steps
below - that file is written for an agent to follow directly.

1. In Google Drive: New > More > Google Apps Script, to create a
   standalone project (or copy each file below into a new project with
   matching names - `.gs` files as Script files, `.html` files as HTML
   files; `appsscript.json` via the editor's gear icon > "Show
   appsscript.json manifest file").
2. In the Apps Script editor, pick **setupEverything** from the
   function dropdown and click **Run**. Approve the permissions prompt
   yourself. You'll get an email with a link to your new event Sheet.
3. Open that Sheet. Your own email is already in the **Admins** tab.
   Start with the **ReadMe** tab, then fill in **Config** and each
   module's own tabs for your event.
4. Back in the Apps Script editor, create **two** deployments
   (Deploy > New deployment, twice):
   - **Public** - Execute as **Me**, access **Anyone**. This is your
     participant-facing link (registration, feedback, certificate
     download, check-in).
   - **Admin** - Execute as **User accessing the web app**, access
     **Anyone with a Google account**. Every admin page. Each admin
     additionally needs **Sheet edit access** (Share the Sheet with
     them), since the code now runs as them, not as you. Paste this
     deployment's URL into the Config tab's `AdminDeploymentUrl` row.
5. If you plan to use check-in: add each desk volunteer from the
   admin page's "Check-in staff" section (an email + an auto-generated
   PIN - see `docs/tickets.md` "Check-in staff: per-volunteer
   email+PIN"). They log in with that email and PIN on the check-in
   page instead of signing in to Google - see `docs/ARCHITECTURE.md`
   "Admin identity" for why.

Running `setupEverything` again later is safe - it checks for an
existing Sheet ID first and never overwrites organiser data.

## Files

Kernel (`src/kernel/`):

- `SheetStore.gs` - low-level Sheet helpers shared by every module
- `Config.gs` - the shared Config tab; kernel-level keys, the module-prefix convention, and the shared `fillTemplate_`/`parseBool_`
- `Auth.gs` - admin authorisation (`requireAdmin_`, `isEmailAdmin_`), the owner-only setup guard (`requireOwner_`); check-in authorisation is Tickets' own (`tickets/CheckinStaff.gs`'s `ticketsRequireCheckinStaff_`), not the kernel's
- `Log.gs` - the shared, append-only Log tab
- `TabColor.gs` - one tab colour per module, applied by each module's own setup
- `ReadMe.gs` - regenerates the ReadMe tab from the kernel section plus each present module's own section
- `Setup.gs` - `setupEverything()`, which hands off to each present module's own setup
- `Web.gs` - the one `doGet` router, dispatching by `?module=`

Certify (`src/certify/`) - see [`docs/certify.md`](docs/certify.md) for
what changed from `certify/` in the repo:

- `Tabs.gs`, `CertTypes.gs`, `CertConfig.gs`, `Codes.gs`, `Fields.gs`, `Issued.gs`, `Participants.gs`, `Render.gs`, `Email.gs` - certificate logic, unchanged bar `ctx.ss` becoming `ss`
- `Setup.gs` - `certifySetup_(ss)`, `certifyReadmeRows_()`
- `Web.gs` - `certifyDoGet_(e, ss)` and every `certifyAdmin*`/`certifyParticipant*` function the UI calls
- `ui/AdminPanel.html`, `ui/ParticipantPortal.html` - unchanged bar the renamed call sites

Pulse (`src/pulse/`) - see [`docs/pulse.md`](docs/pulse.md) for what
changed from `pulse/` in the repo:

- `Tabs.gs` - the tabs Pulse owns (Questions, Responses, Attendees, Outbox)
- `PulseConfig.gs` - Pulse's own `pulse.*` settings, built on the kernel's shared Config tab
- `Questions.gs`, `Responses.gs`, `Attendees.gs` - the form, submissions and attendee list; unchanged logic from the standalone project
- `Mailer.gs` - the feedback-link email send, with every function prefixed `pulse*` (see docs/pulse.md for why)
- `Setup.gs` - `pulseSetup_(ss)`, `pulseReadmeRows_()`, the starter question set
- `Web.gs` - `pulseDoGet_(e, ss)` and every `pulseForm*`/`pulseAdmin*` function the UI calls
- `ui/Form.html`, `ui/Admin.html` - unchanged bar the renamed call sites

Tickets (`src/tickets/`) - see [`docs/tickets.md`](docs/tickets.md) for
what changed from `tickets/` in the repo:

- `Tabs.gs` - the tabs Tickets owns (TicketTypes, Tickets_Questions, Coupons, Registrations, Dashboard)
- `TicketsConfig.gs` - Tickets' own `tickets.*` settings (`AdminDeploymentUrl` is the kernel's shared key instead)
- `QuestionBank.gs`, `Registration.gs`, `Coupons.gs`, `Email.gs`, `CheckIn.gs`, `Admin.gs` - the registration form, coupon system, confirmation email and check-in, every function taking `ss` directly and prefixed `tickets*`
- `CheckIn.gs` - check-in now uses the kernel's check-in PIN, not Google sign-in (see docs/tickets.md)
- `QrCode.gs` - the vendored QR-code library, unchanged, plus Tickets' own `ticketsGenerateQrDataUri_` wrapper
- `Setup.gs` - `ticketsSetup_(ss)`, `ticketsReadmeRows_()`, and the Dashboard tab (the first module in this build with one - see its own code comment for why dashboards stay per-module)
- `Web.gs` - `ticketsDoGet_(e, ss)` and every `ticketsAdmin*`/public entry point the UI calls
- `ui/Register.html`, `ui/AdminPage.html`, `ui/CheckInPage.html`, `ui/Styles.html` - unchanged bar the renamed call sites; `CheckInPage.html` gained a PIN field

`appsscript.json` - manifest (see "Deploy this" for the two real deployments). `test/` - Node tests for every pure-logic function (kernel's and each ported module's); `npm test` runs them all.
