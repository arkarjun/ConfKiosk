# ConfKiosk - cross-module context

Read this before working on ConfKiosk in any session. It is the one
place that explains how the project fits together: the combined
project, the modules within it, and the standalone builds derived from
it. The combined project also has its own docs - read
`ConfKiosk-All-in-One/README.md` and `ConfKiosk-All-in-One/docs/
ARCHITECTURE.md` too, this file is the higher-level glue, not a
replacement. For getting ConfKiosk deployed and configured by an AI
agent rather than by hand, see `docs/AGENT_SETUP.md` instead - a
runbook written for an agent to follow, not an explanation like this
file.

If something here goes stale (a module's status changes, an interface
changes), update this file as part of that change, so the next session
that reads it isn't working from outdated assumptions.

## What ConfKiosk is

A low-tech, modular toolkit for running a conference without an IT
team, aimed at events under ~200 registrants. Built on Google Apps
Script, on top of one shared event Sheet.

**As of 2026-12-11, the project moved from four independent standalone
scripts to one combined project with standalone builds derived from
it**, rather than hand-maintained separately. See "Repo structure"
below for where everything now lives, and
`ConfKiosk-All-in-One/docs/ARCHITECTURE.md` for the full reasoning
(why a kernel, the module seams, tab/Config-key/function prefixing,
admin identity). The architecture summary further down in this file is
historical context for how the four modules independently converged
on the same shape before they were combined; it still describes what
every module actually does, just not how the code is laid out any
more.

## Repo structure

```
ConfKiosk/                         (repo root - this file, LICENSE)
  ConfKiosk-All-in-One/            the combined Apps Script project -
                                    one kernel, one Sheet, every ported
                                    module. Read its own README and
                                    docs/ARCHITECTURE.md first for any
                                    work here.
  ConfKiosk-Modular/
    certify/  pulse/  tickets/     standalone single-module builds,
                                    GENERATED from ConfKiosk-All-in-One
                                    by its scripts/derive-modular.js -
                                    never hand-edit a file under one of
                                    these; change the source in
                                    ConfKiosk-All-in-One/ and re-derive
                                    instead, or the change is silently
                                    overwritten next time someone
                                    re-derives it. talks/ will appear
                                    here too once Talks is built.
```

`talks/`, `tickets/`, `certify/`, `pulse/` as independent top-level
folders (the pre-2026-12-11 layout) and, outside the repo entirely,
`registration-app/`, `Claude outputs/` and
`Conf-Register System Design.pdf` are retired once the combined
project and its derived modular builds pass tests equivalent to what
existed before (see the project decision doc,
`claude/combined-build-plan.md`, on claude.ai, for the retirement
step's exact status - it is a separate, explicitly gated step, not yet
done at the time of this rewrite).

## The modules

| Module | Scope | Status |
|---|---|---|
| **Talks** | Collect and manage CFP submissions | Not started. Deprioritised during the 2026-12-11 combined build; see Tickets' cross-module interface note below for what it needs to call once built |
| **Tickets** | Register attendees, coupons, confirmation email + QR/check-in code, manual check-in | Ported into the combined project 2026-12-11. Check-in now uses a shared PIN rather than Google sign-in (see "Admin and check-in identity" below). See `ConfKiosk-All-in-One/docs/tickets.md` |
| **Certify** | Generate certificates, client-rendered. Several certificate types per event (Participation, Talk, Volunteer, ...), each with its own design, email and recipients | Ported into the combined project 2026-12-11. The per-certificate-type recipient-source feature (reading another module's attendee list) is still deferred - see `ConfKiosk-All-in-One/docs/certify.md` |
| **Pulse** | Collect post-event/session feedback from attendees | Ported into the combined project 2026-12-11. See `ConfKiosk-All-in-One/docs/pulse.md` |

None of the above is tested on real Apps Script yet - every module's
Node test suite passes, but nothing here has been run from the Apps
Script editor or a live deployment. Treat every module, and the kernel
itself, as unverified in that sense until someone runs `setupEverything`
on a real Google account and exercises each page.

## Conventions every module has converged on

Every module (and now the kernel, for the shared parts) follows this
shape:

- **Self-provisioning**: a `setupEverything`-style function creates the
  Sheet (or, for the combined project, ensures the one shared Sheet's
  tabs exist), safe to re-run, never overwriting an organiser's data.
- **Admins tab** gates any admin/staff page - checked by email against
  that tab; the sheet owner is always an implicit admin so no one can
  lock themselves out.
- **Config tab** holds organiser-editable settings (event name, sender
  name, customisable email copy) rather than anything hardcoded, with
  `{{token}}`-style substitution where free text gets inserted into
  emails or pages.
- **ReadMe tab**, generated at setup, explains every tab/column in
  plain language - the sheet is meant to be usable without opening the
  code.
- **Log tab** - append-only audit trail of what the app did, for
  tracing disputes later.
- **LockService** around any read-modify-write on shared state (coupon
  counts, registration rows) so concurrent submissions don't race.

## Security rules

Every module, and the kernel, follows these:

- Any top-level function whose name does not end in `_` can be called
  by anyone on any deployment through `google.script.run`, whatever
  page they are on. So everything not meant for a public page ends in
  `_`, and every function an admin page calls checks the caller itself,
  as its first step.
- Identify the caller only with `Session.getActiveUser().getEmail()`,
  never `getEffectiveUser()` (always the deployer when the app runs as
  the deployer). Empty means deny.
- Never accept the actor's email from the browser. The kernel's
  `requireAdmin_(ss)` (`ConfKiosk-All-in-One/src/kernel/Auth.gs`) works
  out the email itself, checks `Admins` (the owner is always allowed)
  and returns it; that returned email is what gets logged.
- Setup functions are owner-only: the kernel's `requireOwner_()`
  (`ConfKiosk-All-in-One/src/kernel/Auth.gs`) compares
  `Session.getActiveUser()` to `Session.getEffectiveUser()`
  (not Drive ownership, which may not exist before the Sheet is
  created), so they only work from the Apps Script editor or a
  deployment the owner themself is using.
- Public pages get a whitelisted subset of Config, never the whole tab.
  Text from public forms written to a Sheet is prefixed with `'` when it
  starts with `=`, `+`, `-` or `@`, so it can never run as a formula.

## Admin and check-in identity

Google Apps Script limit: with a deployment set to "Execute as: Me",
`Session.getActiveUser()` only reliably resolves for the script owner
and for visitors on the owner's own Google Workspace domain - a
co-organiser or volunteer on personal Gmail gets an empty email and is
denied, regardless of code. **This was an open decision as of the last
rewrite of this file; it is now decided and built** (see
`ConfKiosk-All-in-One/docs/ARCHITECTURE.md` "Admin identity" for the
full detail):

- **Admin pages**: the Admin deployment is configured as **"Execute as:
  User accessing the web app"**, access **"Anyone with a Google
  account"**, so any Google account resolves correctly - trade-off:
  each admin needs Sheet edit access themself, not just an `Admins`-tab
  row, since the code now runs as them.
- **Check-in only**: as of 2026-12-11, a Script-Properties PIN
  (`requireCheckinPin_`/`setCheckinPin_` in the kernel's `Auth.gs`),
  checked server-side, so check-in desk staff need no Google sign-in at
  all and can use the Public deployment, at the cost of the Log
  recording the fixed actor `"checkin-pin"` rather than which volunteer
  checked someone in. **Superseded 2026-12-15**: replaced by a
  per-staff email+PIN pair (Tickets' own
  `CheckinStaff.gs`/`ticketsRequireCheckinStaff_`, Sheet data rather
  than a Script Property), closing that trade-off - see
  `ConfKiosk-All-in-One/docs/tickets.md` "Check-in staff: per-volunteer
  email+PIN".
- Time zone: `Asia/Kolkata` (the kernel's `appsscript.json`), settling
  the drift between Tickets (`Asia/Kolkata`) and Certify (`Etc/UTC`)
  that existed before combining them.

## Cross-module interfaces

The pieces that actually need to agree with each other across module
boundaries, since each module is otherwise independent. Function names
below are the kernel-era, `tickets`-prefixed ones; see
`ConfKiosk-All-in-One/docs/tickets.md` if porting old references.

**Talks -> Tickets (speaker comp registration).** Tickets has
`ticketsCreateSpeakerCoupon_(ss, email)` in `Coupons.gs`, written to be
called by Talks' decision handler once Talks exists - it mints a
single-use 100%-off coupon and logs who it's for. **Note the signature
changed during the 2026-12-11 port**: it now takes `ss` as well as
`email` (every Tickets function does, post-port - see
`docs/tickets.md`), where the pre-combined version took only `email`
and resolved the Spreadsheet internally. When Talks is built, call it
with the kernel's `ss` (e.g. `getKernelSs_()` in
`ConfKiosk-All-in-One/src/kernel/Setup.gs`), not the old one-argument
form.

**Tickets -> Pulse (attendee list).** Pulse feedback is **anonymous**.
Responses are not tied to a `CheckInCode` or to any attendee. The link
to Tickets is the attendee list only: Pulse uses the same attendees to
email the feedback link after the event (the link can also be shared
manually). Pulse supports both ways of getting that list, chosen by
`AttendeeSource` in its own `pulse.*` Config: `local` (its own
`Attendees` tab, filled by paste or a one-time import) or `external`
(reads Tickets' `Registrations` tab, or any Sheet, directly and
read-only, by column names set in Config). That keeps Pulse usable
without Tickets, the way Certify is, and it depends only on column
names, not on Tickets' internal schema. (Pulse's own question tab is
now `Pulse_Questions`, renamed from `Questions` during the port to
avoid colliding with Tickets' own `Tickets_Questions` tab in the one
shared Sheet - see `docs/ARCHITECTURE.md` "Tab naming, colour and
dashboards".)

**Tickets <-> Certify (attendee data).** Certify has its own
`Participants` tab and is usable on its own for certificate-only
programmes. **Still deferred** (not built in the 2026-12-11 port, see
`docs/certify.md`): a later Certify version letting each certificate
type choose its recipient source - the Tickets `Registrations` tab (so
volunteers can simply be a free ticket type), a Talks speaker list, or
a different Sheet. Certify never writes into another module's tab. For
those sources it would keep its own recipients tab (the source row key
plus one tick per certificate type); its sent and download status
already live in its own `Certify_Issued` tab. Certify must keep working
without Tickets present.

## Known issues

- **Co-organisers on personal Gmail - resolved.** This was the open
  decision in the previous version of this file (three options put to
  Arjun: accept the limitation, run the admin deployment as the
  accessing user, or a check-in PIN). **Both of the latter two were
  chosen and built** - see "Admin and check-in identity" above. Not yet
  verified on a real Apps Script deployment.
- **Tickets admin protection - fixed, ported.** The historical bug
  (`?page=admin`/`?page=checkin` gated on `Session.getEffectiveUser()`,
  always the deployer under anonymous access, so anyone with the URL
  got in; `getAdminSummary` had no check at all) was fixed in commit
  `8243f92` (pushed to `tickets/` before this rewrite) and carried
  forward into the combined project's port, now using the kernel's
  shared `requireAdmin_(ss)` and (at the time) `requireCheckinPin_(pin)`
  rather than Tickets' own former copies - check-in's own gate has
  since moved again, to Tickets' `ticketsRequireCheckinStaff_` (see
  "Admin and check-in identity" above).
- **Tickets' other previously-public functions - closed in the port.**
  `logEvent`, `isAdmin`, `getConfig` and `includeFile` had no trailing
  underscore in the pre-combined code (callable by anyone through
  `google.script.run`, even though none were meant to be public). The
  2026-12-11 port replaces all four with the kernel's own `log_`
  (`Log.gs`), `isEmailAdmin_` (`Auth.gs`), `getConfigMap_` (`Config.gs`)
  and `includeFile_` (`Web.gs`), none reachable under the old bare names
  at all. See `docs/tickets.md`.
- **Pulse and Certify setup functions were public - fixed by
  construction.** Both modules' own setup functions
  (`setupPulse`/`setupPulseNewSheet`, `setupSetRegistrySheetId`) were
  callable from a public page before the combined build. In the
  combined project, every module's setup only runs through the
  kernel's single, `requireOwner_()`-gated `setupEverything()`
  (`Setup.gs`) - there is no longer a separate per-module public entry
  point to close.
  (Certify's standalone shell, where `setupSetRegistrySheetId` lived,
  is retired entirely rather than fixed - see `docs/certify.md`.)
- **Certify's and Pulse's own `EventName` do not fall back to the
  kernel's shared one.** The kernel's `Config.gs` comment describes
  `EventName` as meant to be shared across every module, but Certify's
  `certify.EventName` and Pulse's `pulse.EventName` are both fully
  independent, module-prefixed values with no link to the kernel's own
  key (each module's own text, by design - "each module's email text is
  its own Config row" predates the kernel). Left as a known, minor
  inconsistency rather than reworked mid-port; see `docs/tickets.md`
  for the one place this was handled differently (Tickets'
  `AdminDeploymentUrl` uses the kernel's shared key directly, since
  there is genuinely only one admin deployment for the whole project).
- **Nothing in the combined project or its modular derivations is
  tested on real Apps Script yet.** Every module's Node test suite
  passes; none has been run from the Apps Script editor or a live
  deployment.

## Working conventions for Claude across these sessions

- **Standing instruction from Arjun:** no edits, file/artifact
  creation, or commits without explicit confirmation first; never
  assume - ask, then proceed. This applies in every session working on
  ConfKiosk.
- **Repo:** https://github.com/arkarjun/ConfKiosk - cloned locally at
  `.../Claude/Projects/ConfKiosk/ConfKiosk`. The desktop sandbox shell
  has no GitHub credentials configured, so commit locally (repo-local
  git identity is set to `ark Arjun <arkarjun@gmail.com>` to match
  existing history). Pushes go through GitHub Desktop (driven by
  computer use when the session has it, otherwise left to Arjun),
  unless he provides a token for that session. The sandbox cannot
  delete files in the clone until Arjun approves deletion for that
  session (the delete-permission prompt). Git commands there leave
  `.git/*.lock` files behind, so either get that permission and remove
  them, or rename them aside. Pushing from a Claude cloud workspace is
  refused until the Claude GitHub App has access to the repo.
  Commit messages end with a `Co-Authored-By` line and the session
  link.
- **Work on the combined project in `ConfKiosk-All-in-One/`**, not a
  module's old standalone folder - those are retired once the new
  structure passes tests (see "Repo structure" above). Never hand-edit
  a file under `ConfKiosk-Modular/<module>/`; it is regenerated by
  `ConfKiosk-All-in-One/scripts/derive-modular.js` and any manual
  change there is silently overwritten on the next derive.
- **Documents and code written for the repo use British English and no
  em dashes** (Arjun's preference).

## License

MIT - see [LICENSE](./LICENSE).
