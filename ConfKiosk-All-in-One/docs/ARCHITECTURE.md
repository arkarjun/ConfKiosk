# Architecture - ConfKiosk-All-in-One

## Why a kernel, not four standalone scripts sharing a Sheet

Apps Script has one global scope per project. Before this build, Certify,
Pulse and Tickets each had their own `Config.gs`, `Auth.gs`, `Web.gs`,
`doGet`, and private helpers of the same name (`escapeHtml_`,
`getSheetOrThrow_`, `getHeaderMap_` all existed twice or three times,
doing almost the same thing). Combining them without a kernel would mean
whichever file loaded last silently wins. The kernel (`src/kernel/`)
is the one copy of everything that was duplicated, plus the one `doGet`
router every module now plugs into.

## The seams a module uses

A module needs the kernel to know about exactly three things, each a
plain top-level function the kernel calls only if it exists
(`typeof fn === 'function'`), so modules are ported in one at a time
with no change to kernel files:

| Seam | Function name | Called from | Purpose |
|---|---|---|---|
| Setup | `<module>Setup_(ss)` | `Setup.gs`'s `setupEverything()` | Create the module's own tabs, seed its Config rows, seed starter data |
| Routing | `<module>DoGet_(e, ss)` | `Web.gs`'s `doGet(e)` | Serve the module's pages for `?module=<module>&page=...`; return null/undefined for an unrecognised page |
| Documentation | `<module>ReadmeRows_()` | `ReadMe.gs`'s `writeReadMe_(ss)` | Return `[Tab, Column, Note]` rows explaining the module's own tabs |

Everything else - `SheetStore.gs`, `Config.gs`'s generic reader/writer,
`Auth.gs`'s `requireAdmin_`/`requireOwner_`,
`Log.gs`'s `log_` - a module calls directly; none of it needs touching
as modules are added. (Check-in authorisation used to live in `Auth.gs`
too, as a shared `requireCheckinPin_`; since 2026-12-15 it is Tickets'
own `ticketsRequireCheckinStaff_` instead - see
`docs/tickets.md`'s "Check-in staff: per-volunteer email+PIN".)

## One Sheet, no EventContext

Certify's old bound/standalone split used an `EventContext` object
(`{ ss, adminsSs, eventId }`) specifically so the same core logic could
run against either one event's own Sheet or a shared registry of many
events. The combined project does not need that: there is exactly one
Spreadsheet for the whole event, resolved once by `getKernelSs_()`
(`Setup.gs`), the same way Pulse's `getPulseSs_()` already worked.
Certify's bound and standalone shells retire in favour of this when
Certify is ported (see the repo root's `docs/OVERVIEW.md`); its "many
events on one script" standalone use case is out of scope for this
project.

## Tab and Config-key prefixing

- Shared tabs, one each for the whole project: `ReadMe`, `Config`,
  `Admins`, `Log`.
- Every other tab a module owns is named `<Module>_<Thing>` or simply
  module-specific (e.g. Tickets' `Registrations`, `Coupons`,
  `TicketTypes`, `Questions`; Certify's `Participants` (a plain default
  sheet since the 2026-12-18 recipient redesign, not special
  infrastructure - see `docs/certify.md`); Pulse's `Questions`,
  `Responses`, `Attendees`, `Outbox`). Two modules sharing a tab name
  (Tickets' and Pulse's `Questions`, for instance) is fine only once
  each module's own `*Setup_` names its tabs distinctly - this is
  flagged per module as it is ported in, since both existing
  `Questions` tabs have different columns.
- Every Config key a module owns starts with `<module>.` (Certify
  already did this: `certify.*`). Kernel-level keys (`EventName`,
  `OrganiserName`, `ReplyToEmail`, `AdminDeploymentUrl`) have no prefix
  and apply across every module. `EventName`/`OrganiserName`/
  `ReplyToEmail` are read and written directly by every module's own
  admin page as of 2026-12-14 - before that date each module kept its
  own prefixed copy of all three, which meant changing one never
  changed the others; see `docs/tickets.md`'s "Config key
  consolidation" note for why that changed, how an already-running
  Sheet's old values migrate across automatically, and (as of
  2026-12-15) how the old per-module rows are then actually removed
  rather than left unused.
- Every function a module owns is prefixed too (`ticketsSubmit_`, not
  `submitRegistration`), so the collisions already on record
  (`escapeHtml_` in Tickets and Pulse; `getSheetOrThrow_` and
  `getHeaderMap_` in Pulse and Certify) do not reappear - those three
  are kernel functions now (all in `SheetStore.gs`), and a module never
  redefines them.

## What each module's Config controls

A quick index of each module's own settings, not a full reference -
each key's exact meaning is commented in that module's own
`*Config.gs`/`CertTypes.gs`, and the admin page exposes most of them as
fields rather than hand-edited Sheet cells:

- **Kernel (shared by every module)**: `EventName`, `OrganiserName`,
  `ReplyToEmail` - one copy, read by every module, not a per-module
  duplicate (see "Tab and Config-key prefixing" above) - plus
  `AdminDeploymentUrl`/`PublicDeploymentUrl`, so a denied visitor, or
  the landing page's Check-in card, can always be pointed at the right
  deployment.
- **Tickets**: registration and payment wording (`EmailIntro`/
  `EmailNote`), the Drive-backed payment QR image and its instructions,
  `PaymentDelayHours`/`SupportEmail` for the manual-verification flow,
  and the Single/Multi check-in mode with its list of event dates.
  Ticket types, coupons, questions and check-in staff are each managed
  from their own admin-page section and their own Sheet tab, not as
  Config rows.
- **Certify**: one certificate type's own settings (its template file,
  image size, its field list, its own email subject and body) are
  stored per certificate type, keyed by that type's id, rather than as
  a flat list the way the other modules work - that type's own
  admin-page section is the only place these are edited. `PortalUrl` is
  Certify's one setting outside that per-type set. Since the
  2026-12-18 recipient redesign (see `../docs/certify.md` "Certify
  recipient redesign" and "Old-style Certify retired"), every
  certificate type - there is only one model now, old-style having been
  removed entirely - is frozen at creation with `SourceSheet` and
  `EmailColumn` (both mandatory) and `NameColumn` (optional, for a
  certificate with no personalisation at all), none of which are
  exposed through the generic per-type patch mechanism the other
  settings above use. The field list itself (which pieces of text
  appear on the design, bound to a sheet column or a fixed "static"
  value, each independently ticked and positioned) is a single `Fields`
  Config key, a JSON array - see `../docs/certify.md` "Certify
  field-list redesign" for its shape and `CertTypes.gs`'s
  `normalizeCertField_`/`parseCertFields_` for the parsing.
- **Pulse**: the feedback form's own text (`FormTitle`/`FormIntro`/
  `ThankYouMessage`), when it is open (`FormOpen`/`CloseAt`), where the
  attendee list to email comes from (the local Attendees tab, or
  another Sheet such as Tickets' Registrations, with an optional filter
  column and value so only, for example, checked-in attendees get
  emailed), and the invite email's subject, body and send-batch size.

## Admin identity

Apps Script platform limit: with a deployment set to "Execute as: Me",
`Session.getActiveUser()` only reliably returns the real visitor's
email for the script owner and for visitors on the owner's own Google
Workspace domain - everyone else (a volunteer on personal Gmail) gets
an empty string, so an admin check denies them even if they are listed
in `Admins`, regardless of code. This is the same limit every module's
own docs already named; this project settles it:

- **Admin pages**: the Admin deployment is configured with
  **"Execute as: User accessing the web app"** (not "Me"), so
  `Session.getActiveUser()` resolves correctly for any Google account.
  This is a deployment-configuration decision, not a code change -
  `requireAdmin_()` is written exactly as every module's own
  `requireAdmin_`/`isAdmin_` already was. The trade-off: each admin now
  needs **Sheet edit access** themselves (Share the Sheet with them),
  since the code runs as them, not as the project owner; any email an
  admin action sends would come from their own account, not a
  consistent organiser address (no module currently sends an
  admin-triggered participant-facing email, so this does not bite yet).
  This is new ground - nothing in ConfKiosk has run on real Apps Script
  with this deployment setting before, so it needs verifying there
  before relying on it for a real event.

**Known limitation: a Google account is the only option for admin
access today.** Every admin action - creating ticket types, verifying
payments, managing questions and certificates, sending Pulse's feedback
invites - needs a Google account with edit access to the Sheet; there
is no separate login system, and Apps Script's own identity model is
the whole authentication layer this project has. This is a platform
constraint, not a design choice made lightly, and no alternative (an
email-and-password login of its own, say) has been built or is
planned. Where the dependency could be dropped without losing
anything, it has been: check-in desk staff need no Google account at
all, only an email+PIN pair checked server-side (see "Check-in only"
below) - the one role in this project not tied to a Google sign-in.
- **Check-in only**: a per-staff email+PIN pair (Tickets'
  `CheckinStaff.gs`, a Sheet tab rather than a Script Property since
  2026-12-15 - see `docs/tickets.md`'s "Check-in staff: per-volunteer
  email+PIN"), checked server-side, instead of a Google sign-in.
  Check-in can therefore run through the **public** deployment - no
  admin sign-in needed at the desk. The Log records the authenticated
  staff member's own email, closing the earlier single-shared-PIN
  design's "PIN used, not which volunteer" gap. Admin pages never
  accept a check-in email+PIN pair as a substitute for
  `requireAdmin_()`.
- **Setup functions**: gated by `requireOwner_()`, which compares
  `Session.getActiveUser()` to `Session.getEffectiveUser()` rather than
  checking Drive ownership of a Sheet (which may not exist on first
  run) - see the comment in `Auth.gs` for why `getEffectiveUser()` alone
  cannot be used for this check. This fixes the "setup functions are
  public" issue recorded against both Pulse and Certify in the repo
  root's `docs/OVERVIEW.md`.

## Time zone

`Asia/Kolkata`, by default, settling the drift between Tickets
(`Asia/Kolkata`) and Certify (`Etc/UTC`) recorded in the repo root's
`docs/OVERVIEW.md`.

## Resetting for a clean test (resetConfKiosk_, 2026-12-14)

`Setup.gs` also has `resetConfKiosk_()`, a developer-only helper for
testing: it deletes every tab in the live Sheet (Config, Admins, Log,
ReadMe, and every module's own tabs, with all their data), trashes any
Drive files or folders a module created on an admin's behalf (the
Tickets payment-QR uploads folder, Certify's `certificate_templates`
folder), and then calls `setupEverything()` again so the result is a
blank first-time install.

The point of doing it this way rather than deleting the Spreadsheet (or
the whole Apps Script project) and starting again by hand: the Sheet's
file ID, URL and sharing settings never change, so there is nothing to
re-point, no redeploy, and no re-sharing with testers. Only the tabs
and their data are wiped. A Spreadsheet can never be left with zero
sheets, so the function holds a throwaway placeholder tab open while
every real tab is deleted, then drops the placeholder once
`setupEverything()` has rebuilt everything.

Also wipes Tickets' `CheckinStaff` tab, so every check-in staff
email+PIN pair is gone after a reset too - re-add staff from the admin
page afterwards if check-in is wanted again. (Before 2026-12-15 the
check-in PIN lived in a separate Script Property and was deliberately
left out of scope here; it is ordinary Sheet data now, so it is wiped
along with everything else.) Owner-only
(`requireOwner_`, the same gate `setupEverything` itself uses), not
reachable from any web page, and irreversible beyond the Sheet's own
version history. Run it by hand from the Apps Script editor's function
dropdown.

## What is not built yet

- **Talks** is the only module not yet ported in (deprioritised for
  this build pass - see the repo root's `docs/OVERVIEW.md`). Certify,
  Pulse and Tickets are all ported; see `docs/certify.md`,
  `docs/pulse.md`, `docs/tickets.md` for what changed in each.
- Nothing in this project has run on real Apps Script yet. Every
  module's own "not yet tested on real Apps Script" caveat applies to
  the kernel too, and doubly to the Admin-identity change above (the
  "Execute as: User accessing the web app" deployment setting and the
  check-in PIN are both new ground, never exercised outside this
  project's Node tests).
- The `ConfKiosk-Modular/` build step exists now
  (`scripts/derive-modular.js`) and has generated `certify/`, `pulse/`
  and `tickets/` - each passes its own Node test suite independently
  of this project's. It copies the kernel unmodified alongside just one
  module's own files, rather than needing any kernel change per module
  (every kernel seam is a list of function names, skipped at runtime if
  absent) - see that script's own header comment for the full
  reasoning. `talks/` will appear the same way once Talks exists.

## Tab naming, colour and dashboards

Decided 2026-12-11, once the fully-ported tab count (roughly fifteen,
across four shared tabs plus Tickets/Certify/Pulse's own) turned out
large enough to need a deliberate answer rather than an accident:

- **Naming**: a module's tab keeps its existing bare name (e.g.
  `Registrations`, `Coupons`, `TicketTypes`, `Dashboard`, `Participants`,
  `Responses`, `Attendees`, `Outbox`) unless two modules would otherwise
  collide. The only collision on record is `Questions` (Tickets and
  Pulse both have one, with different columns), so those two become
  `Tickets_Questions` and `Pulse_Questions` specifically - not every
  tab, prefixed on principle. Certify's own `Certify_Issued` tab
  predated this decision (it never collided with anything) and was kept
  as-is when Certify was first ported, rather than renamed to a bare
  `Issued` purely for consistency; it was removed outright on
  2026-12-18, along with the rest of old-style Certify, so the naming
  question for it no longer applies - see `docs/certify.md` "Old-style
  Certify retired".
- **Colour**: `TabColor.gs` gives each module one consistent tab colour
  (`MODULE_TAB_COLORS_`), applied once by that module's own `*Setup_`
  via `applyModuleTabColors_(ss, '<module>', [...tab names...])`.
  Shared tabs (`ReadMe`, `Config`, `Admins`, `Log`) are deliberately
  left uncoloured, so "no colour" itself reads as "shared
  infrastructure", and a crowded tab bar still groups by colour even
  before anyone reads a single label.
- **Dashboards stay per-module, not combined into one.** A module that
  wants a live-formula overview tab (Tickets already has one) keeps its
  own, rather than every module's stats landing in one shared tab.
  Reasoning, kept here so a future pass does not "simplify" this
  without knowing the trade-off: a module's own Dashboard only ever
  references that module's own tabs, so its formulas stay a small,
  self-contained dependency graph that Sheets recalculates quickly and
  that keeps working unchanged in that module's `ConfKiosk-Modular`
  standalone build. One combined Dashboard would instead need formulas
  reaching across every module's tabs from a single sheet, which is a
  wider dependency graph for Sheets to track and recalculate as data
  grows (more rows, more modules), and would need its aggregation logic
  split back out again the moment a module is derived into its own
  standalone build. Each module's `*Setup_` that builds a Dashboard
  tab should repeat this reasoning briefly in its own comment, pointing
  back here for the full version.
