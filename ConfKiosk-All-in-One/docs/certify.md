# Certify, as ported into the kernel

Certify's own design - certificate types, data-driven fields, the
base64-data-URL image trick so a participant's `<canvas>` never taints,
nothing ever generated or stored server-side - is unchanged. See the
original `certify/docs/ARCHITECTURE.md` in the repo for the full
explanation; only the parts below changed when it moved onto the
kernel.

## What changed

- **No EventContext, no shells.** Every function now takes the one
  combined Spreadsheet (`ss`) directly instead of
  `{ ss, adminsSs, eventId }`. `src/bound/Bound.gs` and
  `src/standalone/Standalone.gs` - whose only job was producing that
  object - are not ported; `resolveEventContext_` has no equivalent
  because there is exactly one Sheet. See
  `../docs/ARCHITECTURE.md` "One Sheet, no EventContext".
- **Config and Admins are the kernel's.** `getConfigMap_`/
  `setConfigValues_` (now in the kernel's `Config.gs`) are identical to
  Certify's originals (copied near-verbatim into the kernel), so
  `CertTypes.gs`, `CertConfig.gs` (the certificate-specific settings
  read/write that used to live in Certify's own `Config.gs`),
  `Issued.gs`, `Participants.gs`, `Render.gs` needed no logic changes
  beyond `ctx.ss` becoming `ss`.
  `requireAdmin_`/`isEmailAdmin_` (the kernel's `Auth.gs`) check the
  one shared `Admins` tab now - Certify no longer has its own.
- **fillTemplate_ moved to the kernel** (`../kernel/Config.gs`), since
  Certify's version (placeholders with spaces, e.g. `{{Team Name}}`,
  case-insensitive fallback) was a strict superset of what Pulse's
  convention needed - see the kernel's own comment there. Certify's
  `Email.gs` now calls the kernel's copy; behaviour is unchanged
  (`test/email-template.test.js` tests it against the same cases).
- **Every public (`google.script.run`-callable) function is prefixed**
  `certify*` - `adminGetState` is now `certifyAdminGetState`, and
  so on for all fifteen functions the Admin and Participant pages
  call (all fifteen live in `Web.gs`). `src/certify/ui/AdminPanel.html`
  and `ParticipantPortal.html` are otherwise unchanged from
  `certify/src/ui/` and were machine-renamed to match (every call site
  checked - see the port's own working notes). `certifyDoGet_(e, ss)`
  (`Web.gs`) replaces the old `doGet`/`adminCtx_` pair; it still decides
  Admin vs Participant purely by whether the
  visitor is a recognised admin, exactly as before.
- **Tabs**: `Participants` and `Certify_Issued` are unchanged in name
  (see `../docs/ARCHITECTURE.md` "Tab naming, colour and dashboards"
  for why `Certify_Issued` keeps its existing prefixed name rather than
  being renamed for consistency). Both get Certify's tab colour via
  `applyModuleTabColors_` in `certifySetup_`.
- **Config keys**: every key already started `certify.`, exactly the
  convention the kernel's shared Config tab needs, with one change
  since 2026-12-14: the event-wide `eventName`/`emailFromName`/
  `replyToEmail` settings now read and write the kernel's own shared,
  unprefixed `EventName`/`OrganiserName`/`ReplyToEmail` rows instead of
  `certify.EventName`/`certify.EmailFromName`/`certify.ReplyToEmail` -
  the same three rows Tickets' and Pulse's own settings now use too,
  so a change on one module's admin page is visible on every other's.
  `portalUrl` has no kernel equivalent and stays Certify's own
  `certify.PortalUrl` row. See `../../docs/tickets.md`'s "Config key
  consolidation" note and `../../docs/ARCHITECTURE.md` "Tab and
  Config-key prefixing".
- **Dead-code cleanup (2026-12-15).** `CertTypes.gs` had two
  test-only, never-called functions: `isCertColumn_` (a strict subset
  of `isSystemColumn_` in `Fields.gs`, which is what the Admin panel's
  field picker actually uses) and `uniqueCertId_` (a slug
  disambiguator that `addCert_` never called, throwing an error on a
  colliding id instead). `isCertColumn_` is deleted. `uniqueCertId_` is
  now wired into `addCert_`: a label that slugifies to an id already
  in use gets a numeric suffix (`team`, `team-2`, `team-3`, ...)
  instead of stopping the admin with an error. This does not change
  how a removed certificate type's old id is restored, since that path
  never reaches the collision check.

## Certify recipient redesign: a chosen sheet per certificate type (2026-12-18)

Before this, every certificate type read the one fixed `Participants`
tab, with a shared `Code` column covering every type a person was due.
Arjun asked for the recipient data to live wherever it already is -
Tickets' `Registrations`, a one-off pasted sheet, whatever - instead of
always being re-entered into `Participants`, and designed the new flow
across several rounds of discussion before it was built. The agreed
design, now implemented:

- **New flow when adding a certificate type**: Add certificate type ->
  choose the input sheet (any tab in the Spreadsheet, with a prompt to
  paste fresh data into `Participants` or a new tab first if needed) ->
  map which column is Name and which is Email (`Code` is never expected
  to pre-exist - Certify always generates it) -> set the design -> save
  -> email settings -> recipients. See `src/certify/ui/AdminPanel.html`'s
  "Add certificate type" wizard.
- **The sheet and column mapping are frozen at creation**, never
  editable afterwards (`CertTypes.gs`'s `certSourceToRaw_`, only ever
  called from `CertConfig.gs`'s `addCert_`). To point a certificate
  type at a different sheet, make a new certificate type - this is the
  deliberate fix for the orphaned-column risk of a sheet changing under
  an already-issued type.
- **Certify writes and exclusively owns a `crtfy_<id>` column** on
  whichever sheet was chosen, found by header text only, never by
  position, even when that sheet belongs to another module (e.g.
  Tickets' `Registrations`). No other module's code reads or writes
  this column - see `src/certify/CertifyRecipients.gs`.
- **The cell carries its whole lifecycle as plain text**, never a real
  Sheets checkbox control: `False` (don't send) -> `True` (send,
  pending) -> a generated code (sent) -> `Downloaded - <code>`
  (downloaded). `True`/`False` are matched case-insensitively and
  whitespace-trimmed (`TRUE`, `True`, `true` are all equivalent); the
  code and `Downloaded - <code>` states are matched exactly, since both
  are always written by Certify itself, never hand-typed. See
  `CertTypes.gs`'s `parseCertCellState_`.
- **A code is generated only once a certificate is actually sent** -
  there is no separate "Generate codes" step for a new-style type the
  way there still is for an old-style one, since a code only ever needs
  to exist once something has actually been sent. If sending a
  particular row fails, its cell is left at `True`, so the row is safe
  to retry on the next run, exactly like the old-style send path.
- **Manually overwriting the cell is a documented, accepted
  limitation**, not guarded against - the same trust model this
  project already applies to `Status`, `CheckedIn` and check-in PINs.
- **Send and download events are logged through the kernel's shared
  `log_()`** instead of a dedicated bookkeeping tab - the new-style
  replacement for the old-style `Certify_Issued` tab's audit trail.
- **Tickets' old `"Certificate: <id>"` flag-column feature is retired
  entirely**, not just left unused - see `../../docs/tickets.md`'s own
  note on this. Tickets' QuestionId reserved-header guard now rejects
  the `crtfy_` prefix in its place.
- **Every certificate type made before 2026-12-18 keeps working
  exactly as before, unchanged** - the original fixed-`Participants`-
  tab model (`isNewStyleCert_` returns `false` whenever no source sheet
  was ever frozen in). This is additive, not a forced migration: the
  real certificates issued for State of the Map Kerala 2026 (see "Used
  in production" below) were made under the old model and are
  untouched by this redesign. The two models can coexist on the exact
  same Spreadsheet, even the same sheet, without colliding - the
  `certify.<id>` and `crtfy_<id>` naming schemes are deliberately
  different so they never clash.
- **One known UX difference worth naming**: a new-style type's code is
  scoped to that one (person, certificate type) pair, not shared across
  every type the way the old `Participants` Code column was. A
  participant almost always reaches their certificate through the
  direct link Certify emails them, which already names the certificate
  id (`buildPortalLink_`), so this is invisible in the normal case.
  Manually entering just an email and a code on the bare portal still
  works and now checks every new-style type's own sheet too, not only
  the shared old-style one (`listCertsForPerson_`).
- **Not yet confirmed on real Apps Script** - this entire redesign was
  built and verified the same way as every other GS/HTML change in this
  project (Node unit tests for the pure logic in `CertTypes.gs`/
  `Fields.gs`, a syntax check and an em-dash/curly-quote sweep for the
  rest, modular re-derivation), but, like any UI change, has not yet
  had a live test on a real deployment.

## Not ported (deliberately out of scope for this pass)

- `src/bound/`, `src/standalone/` shells and their own SETUP_BOUND.md /
  SETUP_STANDALONE.md guides - retired, per the repo root's `docs/OVERVIEW.md`.

## Used in production: State of the Map Kerala 2026 (2026-12-17)

Certify was used to generate and send certificates for a real
conference, State of the Map Kerala 2026 - the first real-world use of
any module in this project, not a test deployment. This confirms the
certificate-generation and sending path works end to end on a live
event. It does not by itself confirm every feature below, though -
Google Fonts rendering, Drive image handling, `insertCheckboxes`, and
the two-deployment admin-identity setup may or may not have been
exercised by that particular event's own certificate design and
settings. See "Still unverified" below for what is still unconfirmed.

## Still unverified

**Updated 2026-12-17**: the certificate-generation and send path
itself is now confirmed working in production (see "Used in
production" above). The caveats below are about what specifically has
not been separately confirmed, not a blanket "nothing here has run".

Certify v0.3.0 was already flagged as untested on real Apps Script
(Google Fonts, Drive image handling, `insertCheckboxes`, two
deployments) before this port; that caveat carries over unchanged, now
compounded by the kernel's own "Execute as: User accessing the web app"
admin-deployment change being untested too.
