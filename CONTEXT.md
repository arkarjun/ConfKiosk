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
| **Tickets** (`tickets/`) | Register attendees, coupons, confirmation email + QR/check-in code, manual check-in | Built, testing locally in a working copy — not yet pushed here |
| **Certify** (`certify/`) | Generate certificates, client-rendered, bound or standalone+registry deployment | Built, being refined in its own session |
| **Pulse** (`pulse/`) | Collect post-event/session feedback from attendees | v1 built (2026-12-10), not yet tested in a real Google account |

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
accepted-submission action should call this (once Tickets' code is
actually pushed into this repo) rather than inventing its own coupon
path. Talks doesn't need to know how coupons are stored internally,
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

**Tickets ↔ Certify (attendee data).** Currently *not* connected.
Certify has its own `Participants` tab, deliberately decoupled from
Tickets — Certify is usable standalone for certificate-only programs
that have nothing to do with a ConfKiosk conference, so it shouldn't
hard-depend on Tickets' `Registrations` schema. If we want "checked-in
Tickets attendees auto-populate Certify's Participants sheet" later,
that should be an optional sync/import, not a shared sheet. Open
question, not committed to either way yet.

## Working conventions for Claude across these sessions

- **Standing instruction from Arjun:** no edits, file/artifact
  creation, or commits without explicit confirmation first; never
  assume — ask, then proceed. This applies in every session working on
  any ConfKiosk module.
- **Repo:** https://github.com/arkarjun/ConfKiosk — cloned locally at
  `.../Claude/Projects/ConfKiosk/ConfKiosk`. The desktop sandbox shell
  has no GitHub credentials configured, so commit locally (repo-local
  git identity is set to `ark Arjun <arkarjun@gmail.com>` to match
  existing history) and leave the actual `git push` to Arjun via
  GitHub Desktop, unless he provides a token for that session.
- **Don't push a module's real Apps Script code until Arjun says
  testing is done.** A placeholder folder + stub README is fine before
  that (see Talks/Pulse). Tickets' actual code is intentionally still
  local-only, not in this repo yet.
- **Each module is built in its own session** — Tickets so far in this
  one, Certify in a separate session already underway. Talks and Pulse
  should each start fresh, reading this file and their own module's
  README first.

## License

MIT — see [LICENSE](./LICENSE).
