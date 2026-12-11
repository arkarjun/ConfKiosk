# ConfKiosk — cross-module context

Read this before working on any single module (Talks, Tickets,
Certify, Pulse) in its own session. It's the one place that explains
how the four fit together, so a session that only has one module's
folder open still knows what the others look like and where they'll
eventually connect. Each module also has its own README with its own
setup/technical detail — read that too, this doc is the glue between
them, not a replacement.

If something here goes stale (a module's status changes, an interface
changes), update this file as part of that change, so the next
session that reads it isn't working from outdated assumptions.

## What ConfKiosk is

A low-tech, modular toolkit for running a conference without an IT
team, aimed at events under ~200 registrants. Built on Google Apps
Script. Each module is a **standalone** script project — not bound to
a Sheet — that provisions its own Sheet on first run and keeps the
Sheet's ID in that script's Script Properties. That keeps "who can
edit event data" (Sheet editors) separate from "who can see the code
and secrets" (script editors), and it means distributing a module is
just Drive's "Make a copy."

## The four modules

| Module | Scope | Status |
|---|---|---|
| **Talks** (`talks/`) | Collect and manage CFP submissions | Not started |
| **Tickets** (`tickets/`) | Register attendees, coupons, confirmation email + QR/check-in code, manual check-in | Pushed (`318a4cb`) still has the admin/check-in auth bug (see Known issues). Fixed in the local `registration-app/` working copy on 2026-12-11 — tested with a Node harness, not yet re-synced/pushed to `tickets/`. The combined build should port from the fixed working copy, not from `318a4cb` |
| **Certify** (`certify/`) | Generate certificates, client-rendered. Several certificate types per event (Participation, Talk, Volunteer, ...), each with its own design, email and recipients | **v0.3.0** pushed (`92b21a1`, tag `certify-v0.3.0`). Unit-tested; not yet tested on real Apps Script |
| **Pulse** (`pulse/`) | Collect post-event/session feedback from attendees | v1 pushed (`2ce42a7`), not yet tested in a real Google account |

Status last updated 2026-12-11 (Tickets auth fix added same day, see above).

## Conventions every module has converged on so far

Tickets and Certify were built independently but landed on the same
shape, worth keeping deliberate for Talks and Pulse too:

- **Self-provisioning, standalone script** — `setupEverything`-style
  function creates the Sheet, stores its ID in Script Properties, safe
  to re-run.
- **Admins tab** gates any admin/staff page — checked by email against
  that tab, sheet owner is always an implicit admin so no one can lock
  themselves out.
- **Config tab** holds organizer-editable settings (event name, sender
  name, customizable email copy) rather than anything hardcoded, with
  `{{token}}`-style substitution where free text gets inserted into
  emails or pages.
- **ReadMe tab**, generated at setup, explains every tab/column in
  plain language — the sheet is meant to be usable without opening the
  code.
- **Log tab** — append-only audit trail of what the app did, for
  tracing disputes later.
- **LockService** around any read-modify-write on shared state (coupon
  counts, registration rows) so concurrent submissions don't race.

**Security rules** (from the 2026-12-11 review of Tickets, Pulse and
Certify; every module and the combined build must follow them):

- Any top-level function whose name does not end in `_` can be called
  by anyone on any deployment through `google.script.run`, whatever
  page they are on. So everything not meant for a public page ends in
  `_`, and every function an admin page calls checks the caller itself,
  as its first step.
- Identify the caller only with `Session.getActiveUser().getEmail()`,
  never `getEffectiveUser()` (always the deployer when the app runs as
  the deployer). Empty means deny.
- Never accept the actor's email from the browser. `requireAdmin_()`
  works out the email, checks Admins (the owner is always allowed) and
  returns it; that returned email is what gets logged.
- Setup functions (`setupEverything`, `setupPulse`,
  `setupSetRegistrySheetId` and the like) refuse to run unless the caller
  is the script owner, so they only work from the Apps Script editor.
- Two deployments: public (Execute as Me, access Anyone) for
  registration, feedback and certificate download; admin (Execute as Me,
  access Anyone with a Google account) for every page that edits data.
- Google limit: with "Execute as Me", `getActiveUser()` returns an email
  only for the script owner and for users in the same Google Workspace
  domain. Co-organisers on personal Gmail get an empty email and are
  denied. See the open decision under Known issues.
- Public pages get a whitelisted subset of Config, never the whole tab.
  Text from public forms written to a Sheet is prefixed with `'` when it
  starts with `=`, `+`, `-` or `@`, so it can never run as a formula
  (Pulse's `safeCell_` does this).

New modules (Talks, Pulse) should default to this shape unless there's
a specific reason not to — it's what makes the sheets feel like one
family of tools to an organizer moving between them.

## Cross-module interfaces

The pieces that actually need to agree with each other across module
boundaries, since each module is otherwise independent:

**Talks → Tickets (speaker comp registration).** Tickets already has a
`createSpeakerCoupon_(email)` function in `Coupons.gs`, written to be
called by "the CFP app's decision handler" — it mints a single-use
100%-off coupon and logs who it's for. When Talks is built, an
accepted-submission action should call this (Tickets' code is now in
this repo) rather than inventing its own coupon path. Talks doesn't need to know how coupons are stored internally,
just that this one function exists and what it returns.

**Tickets → Pulse (attendee list).** Decided 2026-09-28: Pulse
feedback is **anonymous**. Responses are not tied to a `CheckInCode` or
to any attendee. The link to Tickets is the attendee list only: Pulse
uses the same attendees to email the feedback link after the event
(the link can also be shared manually). The one feedback form covers
the overall event plus individual sessions. Pulse supports both ways of
getting that list, chosen by `AttendeeSource` in its Config: `local`
(its own Attendees tab, filled by paste or a one-time import that
copies only email, name and a filter column) or `external` (reads
Tickets' `Registrations`, or any Sheet, directly and read-only, by
column names set in Config). That keeps Pulse usable without Tickets,
the way Certify is, and it depends only on column names, not on
Tickets' internal schema.

**Tickets ↔ Certify (attendee data).** Certify has its own
`Participants` tab today and is usable on its own for certificate-only
programmes. Decided 2026-12-11: a later Certify version lets each
certificate type choose its recipient source: the Tickets `Registrations`
tab (so volunteers can simply be a free ticket type), a Talks speaker
list, or a different Sheet. Certify never writes into another module's
tab. For those sources it keeps its own recipients tab (the source row key
plus one tick per certificate type), and its sent and download status
already live in its own `Certify_Issued` tab. Certify must keep working
without Tickets present.

## Direction: a combined ConfKiosk project

Decided 2026-12-11, starting now in a new session (this file is that
session's onboarding input — see "Moving to a combined build" below).
Build one combined ConfKiosk project
holding all modules around one interlinked event Sheet, then derive the
single-module standalone builds from it as build outputs (kernel plus the
chosen modules), so there is one codebase and nothing to drift. Agreed
rules:

- Prefix every module's tabs and Config keys with the module name
  (Certify already does: `certify.*`).
- Reuse the shared tabs (Config, Admins, Log, ReadMe). Each module's
  email text is its own Config row.
- Maximum modularity: share only data and what is strictly necessary. A
  module never writes into another module's tab.
- Apps Script has one global scope, so the combined project needs a router
  (one `doGet`) and a naming rule. Today Certify, Pulse and Tickets all
  have `Config.gs`, `Email.gs` and their own `doGet`, and private helpers
  clash too (Tickets and Pulse both define `escapeHtml_`; Pulse and
  Certify both define `getSheetOrThrow_` and `getHeaderMap_`). Page files
  need distinct, module-prefixed names as well. Prefix functions per
  module and keep shared helpers in the kernel.
- Pulse's docs and UI text use American spelling ("organizer"); convert
  to British English when porting.
- Two deployments are needed: a public one (anonymous, for registration,
  feedback and certificate download) and a Google sign-in one (for every
  admin or editing page).
- Planned order: kernel and router, then port Certify, Pulse and Tickets
  (Tickets' sign-in fix is done as of 2026-12-11, so it's no longer
  blocked, but still port it last since it's the most-tested module and
  the router's admin-gating pattern should be proven on Certify/Pulse
  first), then build Talks natively, then the one-step installer and
  release bundle.
- Keep the existing module folders until the combined build passes the
  same tests. Certify's bound and registry shells are likely to be
  retired.

This work is meant to be done in one session that has all modules in
scope, not in a single module's session.

### Moving to a combined build

Arjun is starting that session now, with this file as its input
context. For that session:

- Read this whole file first, then each module's own README.
- Pull Tickets' code from the local `registration-app/` working copy
  (has the 2026-12-11 auth fix), not from `tickets/` in this repo —
  `318a4cb` predates the fix and still has the bug it describes below.
- The `requireAdmin_()` + two-deployment pattern under Known issues is
  meant to generalize into the combined project's router: every
  module's admin/staff pages should use it, identity derived fresh
  from `Session.getActiveUser()` inside each function, never trusted
  from a parameter.
- This supersedes "each module in its own session" below for the
  duration of this build; resume per-module sessions afterward if
  that's still how work continues.

## Known issues

- **Tickets admin protection — fixed, not yet synced to the repo.**
  `?page=admin`/`?page=checkin` gated on `Session.getEffectiveUser()`,
  which is always the deployer under anonymous access, so anyone with
  the URL got in; `getAdminSummary` had no check at all. Fixed 2026-12-11
  in the local `registration-app/` copy: `doGet` now uses
  `Session.getActiveUser()` and shows a `deniedPage_()` (links to
  `Config!AdminDeploymentUrl` when set); every admin/staff function
  (`getAdminSummary`, `releaseRegistration`, `releaseCoupon`,
  `generateBatchCoupons`, `generateSharedCoupon`, `checkInByCode`) now
  calls a shared `requireAdmin_()` (in `Config.gs`) instead of trusting a
  client-supplied `adminEmail` parameter for either the access check or
  the audit-log actor — that parameter was spoofable from browser JS.
  Needs two deployments: Public (`Anyone`) and Admin (`Anyone with a
  Google account`), same code, only access differs. This pattern
  (`requireAdmin_()` + two deployments + never trust a client-supplied
  identity) is the template the combined build's router should use for
  every module's admin/staff pages, not just Tickets'. Tickets also uses
  time zone `Asia/Kolkata` where Certify uses UTC; unify.
- **Tickets: check the fix also covers these.** In the pushed code
  (`318a4cb`) these were also callable by anyone through
  `google.script.run`: `logEvent` (writes arbitrary Log rows), `isAdmin`
  (probes admin emails), `getConfig` (returns the whole Config tab),
  `includeFile` (returns any page's source) and `setupEverything`
  (harmless while a Sheet exists, but should be owner-only). Also update
  the `setupEverything` email, README "Deploy this" step 5, the Admins
  row of the ReadMe tab and the README note on `appsscript.json` for the
  two deployments (the manifest's `access` is only a default; each
  deployment sets its own).
- **Open decision: co-organisers on personal Gmail.** Because of the
  Google limit in the Security rules, check-in volunteers on their own
  Gmail would be denied. Options put to Arjun, none chosen yet:
  (a) accept it: only the owner, or one Workspace domain, can use admin
  and check-in;
  (b) the admin deployment runs as the user accessing it: any Google
  account is recognised, but each admin needs edit access to the Sheet
  and emails sent from admin pages go from their account;
  (c) a staff PIN for check-in only, kept in Script Properties, entered on
  the check-in page and checked on the server; admin pages stay
  owner-only.
- **Pulse setup functions are public.** `setupPulse` and
  `setupPulseNewSheet` can be called from the public form, and
  `setupPulseNewSheet` would detach the live Sheet and break the form.
  Fix: owner-only guard. Pulse's admin functions already use
  `getActiveUser()` and check Admins on the server.
- **Certify setup function is public.** `setupSetRegistrySheetId(id)` in
  `certify/src/standalone/Standalone.gs` can be called anonymously and
  would repoint Certify at another registry Sheet. Same guard (moot if
  the standalone and registry shells are retired).
- **Certify v0.3.0** is not tested on real Apps Script (Google Fonts,
  Drive image handling, `insertCheckboxes`, the two deployments).
- **Pulse v1** is not tested in a real Google account.

## Working conventions for Claude across these sessions

- **Standing instruction from Arjun:** no edits, file/artifact
  creation, or commits without explicit confirmation first; never
  assume — ask, then proceed. This applies in every session working on
  any ConfKiosk module.
- **Repo:** https://github.com/arkarjun/ConfKiosk — cloned locally at
  `.../Claude/Projects/ConfKiosk/ConfKiosk`. The desktop sandbox shell
  has no GitHub credentials configured, so commit locally (repo-local
  git identity is set to `ark Arjun <arkarjun@gmail.com>` to match
  existing history). Pushes go through GitHub Desktop (driven by computer
  use when the session has it, otherwise left to Arjun), unless he
  provides a token for that session. The sandbox cannot delete files in
  the clone until Arjun approves deletion for that session (the
  delete-permission prompt). Git commands there leave `.git/*.lock` files
  behind, so either get that permission and remove them, or rename them
  aside. Pushing from a Claude cloud workspace is refused until the
  Claude GitHub App has access to the repo.
  Commit messages end with a `Co-Authored-By` line and the session link.
- **Don't push a module's real Apps Script code until Arjun says
  testing is done.** A placeholder folder + stub README is fine before
  that (see Talks).
- **Each module is built in its own session**, reading this file and the
  module's own README first. The exception is the combined-project work
  above, which needs one session with every module in scope.
- **Documents and code written for the repo use British English and no
  em dashes** (Arjun's preference).

## License

MIT — see [LICENSE](./LICENSE).
