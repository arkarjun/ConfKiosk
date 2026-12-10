# Pulse — design

Status: **v1 built** (2026-12-10), not yet run in a real Google
account. Designed 2026-09-28; this doc was updated during the build
wherever the code settled a detail. For step-by-step setup see
[SETUP.md](./SETUP.md). Read the repo's
[`CONTEXT.md`](../../CONTEXT.md) first for how Pulse fits with the
other ConfKiosk modules.

## What Pulse does (v1)

1. An organizer designs a feedback form in a Sheet: **general questions**
   about the event plus **session questions**, grouped into sections.
2. Attendees fill it in **anonymously** through a web page, with no
   sign-in and no code.
3. The organizer emails the form link to the attendee list from an
   admin page (and/or shares the link manually anywhere).

Out of scope for v1 (planned later): results summary page for
organizers, per-speaker results emails, QR posters per room.

## Decisions so far

| Topic | Decision |
|---|---|
| Deployment | Standalone Apps Script project, **not** bound to a Sheet. Self-provisions its own Sheet and stores the ID in Script Properties, same as Tickets and Certify. |
| Admin UI | Part of the Apps Script web app (a standalone script has no Sheet menu to hang buttons on). |
| Identity | Responses are **anonymous**: no email, name or CheckInCode is stored with a response. |
| Relation to Tickets | Shared **attendee list** only, used to send the link. Not used to identify respondents. |
| Attendee source | Configurable: Pulse's own `Attendees` tab (standalone use, import from any external sheet), **or** an existing Sheet read directly (e.g. Tickets' `Registrations`). |
| Sessions | No separate Sessions tab. Sessions are sections in the `Questions` tab, alongside general sections. |
| Questions | Fully customisable in the `Questions` tab at setup; no question text in code. |
| Duplicates | Soft, browser-side "already submitted" check (see below). |
| Distribution | Email after the event + manually shared link. |

## Sheet layout

Created by `setupPulse()`. Safe to re-run: creates only what's
missing and never overwrites organizer data.

### `ReadMe`
Generated at setup. Explains every tab and column in plain language.

### `Config` (Key / Value)

| Key | Example | Purpose |
|---|---|---|
| `EventName` | SotM Kerala 2026 | Shown on the form and usable as `{{EventName}}` |
| `FormTitle` | Tell us how it went | Heading on the form page |
| `FormIntro` | Takes 3 minutes. Anonymous. | Text under the heading |
| `FormOpen` | TRUE | Master switch; FALSE shows a "closed" message |
| `CloseAt` | 2026-10-15 23:59 | Optional auto-close (script timezone) |
| `ThankYouMessage` | Thanks! | Shown after submitting |
| `FormVersion` | 1 | Bump to reset the duplicate check (see below) |
| `AttendeeSource` | `local` or `external` | Where the email list comes from |
| `ExternalSheetId` | 1AbC… | For `external`: the source Sheet's ID |
| `ExternalTab` | Registrations | For `external`: tab name |
| `EmailColumn` | Email | external only: header of the email column. The local Attendees tab always uses `Email` |
| `NameColumn` | Name | external only, optional: enables `{{Name}}`. The local tab always uses `Name` |
| `FilterColumn` | CheckedIn | Optional; only send to rows where… |
| `FilterValue` | TRUE | …this column equals this value |
| `EmailSubject` | Your feedback on {{EventName}} | `{{token}}` substitution |
| `EmailBody` | Hi {{Name}}, … {{FormLink}} … | `{{token}}` substitution |
| `EmailFromName` | SotM Kerala Team | Sender display name |
| `ReplyToEmail` | team@… | Optional reply-to |
| `FormUrl` | https://script.google.com/…/exec | Public form deployment URL, used as `{{FormLink}}` |
| `SendBatchSize` | 50 | Max emails per "Send" click (quota safety) |

Tokens available in email copy: `{{Name}}`, `{{EventName}}`,
`{{FormLink}}`. A missing `{{Name}}` value falls back to "there".

### `Admins`
One email per row. Checked against the signed-in Google account for the
admin page. The Sheet owner is always an implicit admin (lock-out
safety net, same as the other modules).

### `Questions` — one row per question

| Column | Values | Notes |
|---|---|---|
| `QuestionId` | `q_overall`, `s1_rating` | Stable key; becomes the `Responses` column header. Must be unique. |
| `Section` | `About the event`, `Keynote: Open maps for all` | Groups questions on the form, in first-appearance order |
| `SectionType` | `General` / `Session` | Session sections are skippable (see form behaviour) |
| `Speaker` | `A. Kumar` | Optional, Session only. Shown under the section title; stored for later speaker results |
| `SpeakerEmail` | `a@…` | Optional, Session only. Not used in v1; kept for the later speaker-results feature |
| `Type` | see below | |
| `Text` | How would you rate…? | The question as shown |
| `Options` | `Yes \| No \| Maybe` | For choice types, pipe-separated |
| `Required` | TRUE / FALSE | Only enforced when the section is answered |
| `Order` | 10, 20, 30 | Sort within the whole form |
| `Active` | TRUE / FALSE | Hide a question without deleting it (keeps old response columns intact) |

Question types for v1:

| Type | Renders as | Stored as |
|---|---|---|
| `rating5` | 1–5 buttons | number |
| `nps` | 0–10 buttons | number |
| `single` | radio buttons from `Options` | chosen text |
| `multi` | checkboxes from `Options` | chosen texts joined by ` \| ` |
| `short` | one-line text | text |
| `long` | paragraph text | text |

Setup seeds a sample set (a few general questions and two example
sessions) so the form works on first deploy; the organizer edits or
replaces them.

### `Responses` — one row per submission

`Timestamp`, `ResponseId` (random, for referencing a row in
discussions), then one column per `QuestionId`. New questions append a
new column on the next submission; columns are never removed or
reordered by the script, so old data stays readable. **No email, name,
IP or code is stored.** Session sections the respondent skipped are left
blank. Text answers starting with `=`, `+`, `-` or `@` get a leading
apostrophe so Sheets never runs them as formulas (the form is public).

### `Attendees` (local source only)
`Email`, `Name`, plus optionally the filter column (e.g. `CheckedIn`).
Filled by paste, or by the admin page's **Import from another Sheet**
action. Import copies **only** email, name and the Config
`FilterColumn` (if set and present in the source), so other personal
data in the source (phone numbers etc.) isn't duplicated. Emails
already in the tab are skipped, so importing twice is harmless.

### `Outbox`
`Email`, `SentAt`, `Status` (`sent` / `error: …`). Records who has been
sent the link so a send can be resumed after a quota stop or re-run
without double-emailing. Not linked to `Responses` in any way, so it
doesn't weaken anonymity.

### `Log`
Append-only: timestamp, actor (admin email or `form`), action, detail.
Covers setup, config changes made via the admin page, sends, imports,
and form open/close. Individual submissions are logged by count only,
never content.

## Attendee source: one seam

All attendee reads go through one module, `Attendees.gs`:

```js
getAttendees_()  // → [{ email, name }] after filter and de-duplication
```

- `local` → reads Pulse's own `Attendees` tab.
- `external` → opens `ExternalSheetId` / `ExternalTab` read-only and
  maps columns by the header names in Config.

Nothing else in Pulse knows which source is active. This is what makes
Pulse usable on its own (feedback-only events) while also reading
Tickets' `Registrations` directly when both run. Pulse never writes to
an external sheet.

Note on the external mode: the script runs as its owner, so the owner's
account must be able to open the external Sheet. Pulse depends only on
the column names set in Config, not on Tickets' internal schema.

## Web app: pages and deployments

One script project, **two deployments**, following Certify's pattern:

| Deployment | Execute as | Access | Serves |
|---|---|---|---|
| Form | Me | Anyone | The feedback form only. No sign-in. |
| Admin | Me | Anyone with a Google account | The admin page, gated by the `Admins` tab |

`doGet` serves the admin page only when `?page=admin` is given **and**
the visitor is an admin; everything else gets the form.

Known Apps Script limit (applies to Certify too): with "Execute as
Me", `Session.getActiveUser()` reliably returns the visitor's email
only for the script owner and for users in the same Google Workspace
domain. Co-admins on personal Gmail accounts may not be recognized.
To be revisited if multiple non-domain admins are needed.

### Form page (`Form.html`)
1. Loads `Config` + active `Questions` in one call.
2. If closed (`FormOpen` FALSE or past `CloseAt`): shows a closed
   message and stops.
3. Renders sections in order. General sections are always shown.
   Session sections have a **"I attended this session"** toggle; their
   questions appear only when switched on, and `Required` applies only
   then.
4. Validates on the client, then submits via `google.script.run`. The
   server validates again against the `Questions` tab (unknown IDs
   dropped, required checks, option values checked, text trimmed and
   length-capped) and appends one row under `LockService`.
5. Shows `ThankYouMessage`.

### Duplicate check (soft)
After a successful submit, the page saves
`pulse:<scriptId>:<FormVersion>` in the browser's `localStorage`. On
the next visit from the same browser it shows "You've already sent
feedback, thank you" with a small "Submit another response" link (for
shared devices at the venue).

This is a courtesy check: it stops accidental double sends, not a
determined repeat (another browser or a private window gets through).
Truly preventing duplicates would mean tying responses to an identity,
which conflicts with anonymity. Bumping `FormVersion` resets it (e.g.
reusing the project for next year's event). If the browser blocks
storage, the check is silently skipped.

### Admin page (`Admin.html`)
v1 is deliberately small:
- **Status:** form open/closed (with a toggle), response count,
  attendee count, sent / not yet sent counts.
- **Attendee source:** shows the active mode and a preview of the
  first rows, so a wrong column name is caught before sending.
  **Import from sheet** for the local mode.
- **Send test to me:** sends the email to the signed-in admin only.
- **Send to remaining:** sends to attendees not yet marked `sent` in
  `Outbox` (failed addresses are retried), up to `SendBatchSize` per
  click, and shows the remaining count and daily quota
  (`MailApp.getRemainingDailyQuota()`). It takes two clicks, so a stray
  click never emails everyone.
- Links to open the Sheet and the public form.

No results or charts in v1 (organizers can read the `Responses` tab
directly; a summary page is planned next).

## Email sending

- `MailApp.sendEmail` with `name` / `replyTo` from Config. No HTML
  templates in v1: plain text with the link.
- Daily quota: roughly 100 recipients/day on a personal Gmail account,
  about 1,500 on Workspace. For a 200-person event on a personal
  account, that's two or three days of clicks; the admin page makes the
  remaining count and quota visible rather than hiding it.
- Each send runs under `LockService` so two admins clicking at once
  can't double-send. Rows are written to `Outbox` as each email goes
  out, so a timeout mid-batch loses nothing.

## Code layout (`pulse/`)

```
pulse/
  README.md
  .clasp.json.example      # rootDir is src/
  package.json             # npm test, npm run templates, npm run push
  docs/
    DESIGN.md              # this file
    SETUP.md               # step-by-step for organizers
  templates/
    starter_questions.csv  # the seeded sample questions
    starter_config.csv     # generated from src by scripts/make-templates.js
  scripts/
    make-templates.js
  src/                     # everything here is pushed to Apps Script
    appsscript.json        # V8, webapp executeAs USER_DEPLOYING
    Setup.gs        # setupPulse(), setupPulseNewSheet(), ReadMe, starter data
    SheetStore.gs   # get sheet by name, header maps, append row
    Config.gs       # read/write Config, {{token}} substitution
    Auth.gs         # Admins check (same rules as the other modules)
    Questions.gs    # load and validate the question set
    Responses.gs    # validate and store a submission
    Attendees.gs    # the local/external seam
    Mailer.gs       # test send, batched send, Outbox
    Log.gs          # append-only log
    Web.gs          # doGet dispatch + google.script.run endpoints
    ui/
      Form.html
      Admin.html
  test/             # Node tests for the pure logic (validation, tokens,
                    # attendee filtering), mocked Apps Script globals
```

Single target, no build step: Pulse has only one (standalone) shell, so
the bound/standalone split Certify needed doesn't apply. `src/` is the
clasp `rootDir`, so the pages are named `ui/Form` and `ui/Admin` in the
Apps Script editor.

Tests (`npm test`) cover question parsing, answer checking, the
formula guard, attendee filtering and import planning, email building,
batch planning, and that the template CSVs match the starter data.

## Settled for v1 (were open in the first draft)

1. **Repeating questions per session:** not in v1. Each session's
   questions are their own rows. A `Template` section type that repeats
   for every Session section is a candidate for later.
2. **Form language:** English-only fixed wording (buttons, "I attended
   this session", the closed message). Could move into Config later.
3. **No name in the attendee list:** the greeting falls back to
   "Hi there".

## Not done yet

- Run it in a real Google account (everything so far was tested against
  in-memory fakes of the Apps Script services).
- Results summary page for organizers; per-speaker results emails.
