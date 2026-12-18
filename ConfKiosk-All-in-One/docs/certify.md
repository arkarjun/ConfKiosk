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
  beyond `ctx.ss` becoming `ss`. `Issued.gs` and `Participants.gs` were
  themselves deleted on 2026-12-18 when the model they served was
  retired - see "Old-style Certify retired" below.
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
  so on for every function the Admin and Participant pages call (all
  live in `Web.gs`). `src/certify/ui/AdminPanel.html`
  and `ParticipantPortal.html` are otherwise unchanged from
  `certify/src/ui/` and were machine-renamed to match (every call site
  checked - see the port's own working notes). `certifyDoGet_(e, ss)`
  (`Web.gs`) replaces the old `doGet`/`adminCtx_` pair; it still decides
  Admin vs Participant purely by whether the
  visitor is a recognised admin, exactly as before.
- **Tabs**: `Participants` is a plain default sheet, offered as the
  "Add certificate type" wizard's default input sheet - it is not
  special infrastructure (see "Old-style Certify retired" below for why
  this changed from the original port). `Certify_Issued` no longer
  exists - see the same section.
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
design, as first built:

- **New flow when adding a certificate type**: Add certificate type ->
  choose the input sheet -> map which column is Name and which is
  Email (`Code` is never expected to pre-exist - Certify always
  generates it) -> set the design -> save -> email settings ->
  recipients.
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
  there is no separate "Generate codes" step, since a code only ever
  needs to exist once something has actually been sent. If sending a
  particular row fails, its cell is left at `True`, so the row is safe
  to retry on the next run.
- **Manually overwriting the cell is a documented, accepted
  limitation**, not guarded against - the same trust model this
  project already applies to `Status`, `CheckedIn` and check-in PINs.
- **Send and download events are logged through the kernel's shared
  `log_()`** instead of a dedicated bookkeeping tab - this is the
  replacement for the original `Certify_Issued` tab's audit trail (see
  "Old-style Certify retired" below).
- **Tickets' old `"Certificate: <id>"` flag-column feature is retired
  entirely**, not just left unused - see `../../docs/tickets.md`'s own
  note on this. Tickets' QuestionId reserved-header guard now rejects
  the `crtfy_` prefix in its place.

This section originally went on to say that every certificate type made
before 2026-12-18 would keep working exactly as before, unchanged, on
the original fixed-`Participants` model, coexisting with this one. That
has since changed, the same day it was written - see the next section.

## Old-style Certify retired (2026-12-18)

The redesign above was built to coexist with the original, fixed-
`Participants`-tab model (what this document had called "old-style"):
one shared `Participants` tab with required `Name`/`Email`/`Code`
headers, a `certify.<id>` TRUE/FALSE Sheets checkbox per certificate
type, a shared `Code` column covering every type a person was due, and
a separate `Certify_Issued` bookkeeping tab recording sends and
downloads.

Arjun asked, the same day the redesign above shipped, why that
coexistence was needed at all given the new design is strictly better.
The honest answer at the time was that State of the Map Kerala 2026 - a
real conference already using Certify in production (see "Used in
production" below) - had real certificate data in the old shape, and
that old-style's shared-code-across-types model behaves differently
from new-style's per-(person, type) code, so collapsing the two isn't
purely a code change, it changes behaviour for anyone already holding
an old code. Arjun's reply: there are no old users to worry about, so
what gets built today can simply be made the one stable model. On that
basis, old-style Certify was removed entirely, not just left
unmaintained:

- `Participants.gs` and `Issued.gs` are deleted outright - the
  `Participants` tab's required `Name`/`Email`/`Code` headers, the
  `certify.<id>` checkbox mechanism, and the separate `Certify_Issued`
  tab and its `withLock_`/`recordSent_`/`recordDownload_`/`readIssued_`
  bookkeeping no longer exist anywhere in this module.
- Every `isNewStyleCert_`/old-vs-new branch across `CertTypes.gs`,
  `CertConfig.gs`, `Email.gs`, `Render.gs`, `Fields.gs` and `Web.gs` is
  gone - there is exactly one model now, described throughout this
  document and in `CertTypes.gs`'s own header comment.
- `SourceSheet` and `EmailColumn` are now **mandatory** for every
  certificate type (there is no more "classic Participants tab, no
  source needed" fallback to drop into); `NameColumn` stays optional,
  for a certificate with no personalisation at all (for example, a
  single thank-you card sent to everyone with no name merged in -
  `certifySendCertificateEmails_` already handled a blank Name column
  gracefully before this change, so nothing needed to change there).
- `src/certify/CertifyRecipients.gs`'s functions keep their original
  `...NewStyle...` naming (`newStyleSheet_`, `ensureNewStyleFlagColumn_`
  and so on) even though there is only one style left - renaming eight-
  plus call sites for a purely cosmetic reason was judged not worth the
  churn for this pass. Only the file's comments were rewritten to stop
  contrasting old-style against new-style.
- **The one real consequence**: any certificate link already emailed
  under the old scheme - including real links sent for State of the
  Map Kerala 2026 - stops resolving once this lands, since the
  `Participants`/`Certify_Issued` machinery that validated them no
  longer exists. This was accepted knowingly, not an oversight.
- **Recipients-table and portal display for a blank Name were checked,
  not assumed.** Before this retirement it looked like the admin
  Recipients table and the participant portal might need a fallback
  display when a certificate type has no Name column mapped. On
  inspection neither needed a change: the admin Recipients table
  already shows every raw sheet column directly, so there was never a
  dedicated "Name" slot to begin with; and `ParticipantPortal.html`'s
  greeting already omits itself entirely when the name is blank
  (`res.name ? 'Hello ' + res.name + '. ' : ''`), with no "Hi ," left
  behind. The one place a blank name could look odd is a certificate
  type's *default* email body text (`Hi {{Name}},`), which would render
  as `Hi ,`, but the email body is fully admin-editable per type, so an
  admin sending a certificate with no personalisation simply edits that
  line out or writes different text - this is self-serve, not a bug.

## Certify field-list redesign (2026-12-18)

Alongside retiring old-style, the certificate-design field model was
rebuilt from a two-stage "available headers, then a selected subset
with separate positions" model into one explicit, data-driven list.
Each certificate type now stores a single `Fields` Config key (JSON
array); the earlier `SelectedFields`/`FieldPositions` pair no longer
exists.

Each entry in the list (see `CertTypes.gs`'s `normalizeCertField_`/
`parseCertFields_`) is:

```
{ id, kind: 'column' | 'static', column (if kind=column), text (if
  kind=static), used: boolean, and - only while used is true -
  x, y, fontSize, color, fontFamily, align }
```

The design, agreed with Arjun over two rounds of "thoughts?" before it
was built:

- **The admin builds the list explicitly**: an "Add new field" button,
  plus a dropdown offering either "Static Field" (which reveals a plain
  text input for a constant value printed on every certificate of that
  type) or one of the certificate type's own sheet columns. "Add new
  field" can be pressed any number of times, including for the same
  column more than once - useful when one value needs to appear in two
  places on the design.
- **Every entry has its own tick**, independent of being in the list at
  all, controlling only whether it is placed on the design canvas right
  now. The whole list, ticked or not, is always editable - nothing is
  deleted by unticking.
- **A retick is treated as placing a brand new field, not restoring the
  old spot.** Position and style fields (`x`/`y`/`fontSize`/`color`/
  `fontFamily`/`align`) only exist on an entry while it is ticked;
  unticking drops them, so re-ticking the same entry later asks for a
  fresh position rather than silently reusing wherever it used to sit.
  This was a deliberate choice, not a limitation: a field that was
  untracked for a while may no longer belong in the same spot once
  other fields have moved around it.
- **Ticking controls the design canvas only.** The email body is a
  separate template space (the existing subject/body text boxes,
  unchanged by this redesign); a Static Field's fixed text is not wired
  into the email merge context - if an admin wants fixed text in the
  email too, they simply type it directly into the email body box.
- **Name is not mandatory on the field list either** (consistent with
  `NameColumn` being an optional source mapping, see "Old-style Certify
  retired" above) - a certificate type can be built entirely from
  Static fields, for a single thank-you card with no personalisation.
- **Applies uniformly to every certificate type**, old or new, not just
  ones created from this point on - there is only one certificate model
  now (see "Old-style Certify retired" above), so there is only one
  field model too.
- **Field ids are generated client-side**, in `AdminPanel.html`'s own
  JavaScript (`genFieldId()`, a time-plus-random string), since they
  only ever need to be unique within one browser tab's working copy of
  one certificate type - never sent anywhere else, never trusted as an
  identifier by the server beyond "keep whatever id you were given"
  (`normalizeCertField_` drops an entry outright if it has no id at
  all, rather than inventing one).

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

Note that this event's own certificates were issued under the
old-style model, which was retired the next day (see "Old-style
Certify retired" above) - any links already emailed to its attendees
stop resolving once that retirement is deployed, a known and accepted
consequence.

## Still unverified

**Updated 2026-12-17**: the certificate-generation and send path
itself is now confirmed working in production (see "Used in
production" above). The caveats below are about what specifically has
not been separately confirmed, not a blanket "nothing here has run".

Certify v0.3.0 was already flagged as untested on real Apps Script
(Google Fonts, Drive image handling, `insertCheckboxes`, two
deployments) before this port; that caveat carries over unchanged, now
compounded by the kernel's own "Execute as: User accessing the web app"
admin-deployment change being untested too. The 2026-12-18 old-style
retirement and field-list redesign add to this list: both were built
and verified the same way as every other GS/HTML change in this project
(Node unit tests for the pure logic in `CertTypes.gs`/`Fields.gs`, a
syntax check and an em-dash/curly-quote sweep for the rest, modular
re-derivation and the modular build's own standalone test run), but,
like any UI change, neither has yet had a live test on a real
deployment.
