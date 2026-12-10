# Pulse

Collect post-event and per-session feedback from attendees.

**Status:** v1 built, not yet tested in a real Google account. Setup:
[docs/SETUP.md](./docs/SETUP.md). Design:
[docs/DESIGN.md](./docs/DESIGN.md).

## What it does

- **Custom feedback form.** You write your own questions in a Sheet:
  general questions about the event and questions for each session,
  grouped into sections. Attendees tick "I attended this session" to
  answer a session's questions. Question types: 1–5 rating, 0–10,
  single choice, multiple choice, short text and long text.
- **Anonymous responses.** Attendees don't sign in or enter a code, and
  no email or name is stored with a response. A light browser-side
  check stops accidental double submissions.
- **Email the link.** An admin page sends the form link to the attendee
  list in batches that stay inside Gmail's daily limit, and remembers
  who has already been sent it. You can also share the link yourself.
- **Works alone or with Tickets.** The attendee list is either Pulse's
  own tab (paste, or import from any Sheet) or an existing Sheet read
  directly, such as Tickets' `Registrations`. You choose in Config.

Like the other ConfKiosk modules, Pulse is a standalone Google Apps
Script project. It creates its own Sheet on first run, and the admin
page runs inside the script's web app. No external services are needed.

Planned next: a results summary for organizers and per-session results
emailed to speakers.

## Files

- `src/`: the Apps Script project (`.gs` server code, `ui/` pages,
  `appsscript.json`)
- `docs/`: setup guide and design
- `templates/`: starter Questions and Config as CSV
- `test/`: `npm test`, no dependencies needed
