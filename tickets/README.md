# Tickets — Registration App (Phase 1)

A standalone Google Apps Script project. It is not bound to any Sheet
— it creates its own on first run and keeps its ID in this project's
Script Properties. That's deliberate: it keeps "who can edit event
data" (Sheet editors) separate from "who can see the code and
secrets" (script editors), and it means copying this script (via
Drive's "Make a copy") is all that's needed to stand up a brand new,
fully independent event.

What's built: registration form driven entirely by the Questions tab,
ticket types, both coupon modes (shared + batch) with hold-then-release
semantics, confirmation email with a self-generated QR code (no
external service — see below) and a short human-typeable check-in
code, a live Dashboard tab, a ReadMe tab explaining every column,
dropdown/checkbox validation on fixed-value columns, an admin page,
and a manual check-in page.

Not built yet (next phases): Razorpay Payment Links + webhook (a
non-zero-price registration currently just parks as "Pending Payment"
with no real payment step), camera-based QR scanning at check-in
(manual code entry is built and described below), the CFP app, and the
speaker-coupon handoff between the two apps.

## Deploy this

1. In Google Drive: New > More > Google Apps Script, to create a
   standalone project (or, to reuse this exact one: copy each file
   below into a new project with matching names — `.gs` files as
   Script files, `.html` files as HTML files. `appsscript.json` is
   edited via the editor's gear icon > "Show appsscript.json manifest
   file").
2. In the Apps Script editor, pick **setupEverything** from the
   function dropdown (top toolbar) and click **Run**. The first run
   asks you to review and approve permissions — that's you granting
   this script the ability to create a Sheet and send you one email,
   nothing more; read it and approve it yourself.
3. Check your inbox: you'll get an email with a link to your new
   event Sheet.
4. Open that Sheet. Your own email is already in the **Admins** tab.
   Start with the **ReadMe** tab (first tab, generated automatically)
   for a plain-language explanation of every tab and column — it's
   especially useful for **Questions**, which is the tab organizers
   find hardest to read at a glance. Then fill in **Config**,
   **TicketTypes**, and **Questions** for your event. `Questions`
   columns: QuestionId, Label, Type (text/email/tel/dropdown/textarea
   — a dropdown in the sheet itself once you're in that column),
   Required (a checkbox), ValidationRule (`nonempty`, `email`,
   `digits:10`, `numeric`, `url`, or blank), Options (pipe-separated,
   for dropdown), Order (number).
5. Back in the Apps Script editor, create **two** deployments
   (Deploy > New deployment, twice):
   - **Public** — Execute as **Me**, who has access **Anyone**. This
     `/exec` URL is your registration link — the only one to share
     publicly.
   - **Admin** — Execute as **Me**, who has access **Anyone with a
     Google account**. This `/exec` URL plus `?page=admin` (admin
     page) or `?page=checkin` (manual check-in, staff type in the
     attendee's 6-character code) is for your organizing team —
     still restricted to Admins-tab emails. Paste this URL into the
     Config tab's `AdminDeploymentUrl` row.

   Both deployments run the same code; only the access setting
   differs. `?page=admin`/`?page=checkin` resolve on the public URL
   too, but always deny — an anonymous deployment never has a real
   signed-in visitor to check.

Running `setupEverything` again later is safe — it checks for an
existing Sheet ID first and does nothing if one is already set.

## QR codes — self-generated, no external service

QR images are generated entirely inside this Apps Script project —
`QrCode.gs` is a straight port of the `qrcode-svg` npm package (MIT
licensed, itself a Node port of Kazuhiko Arase's original "QRCode for
JavaScript"), producing an SVG string in pure JS. Apps Script's
runtime has no canvas, so image *rasterization* (PNG, etc.) genuinely
isn't practical here — but SVG needs none, since it's just XML text.
`Utilities.base64Encode()` turns that SVG into a `data:image/svg+xml;
base64,...` URI, embedded directly as the email's `<img src>`. There's
no api.qrserver.com or any other external call, no network dependency
at send time, and nothing to rate-limit or go down.

That data-URI-as-`<img>` pattern is well supported across email
clients — Apple Mail, Outlook (all platforms), and Yahoo Mail render
it directly, and Gmail auto-rasterizes it to PNG rather than failing
(~98% support per [caniemail.com](https://www.caniemail.com/features/image-svg/)).
The one visible trade-off: the QRCode column in the Registrations tab
now holds that full data URI (a chunk of text a couple KB long)
instead of a short clickable link, by design — see the ReadMe tab.

The QR still encodes the short 6-character check-in code, not the long
internal registration ID, and that same code is shown as plain text in
the email too (e.g. `7F3KXP`, directly under the QR image) — so if a
venue has no camera-based scanning set up, staff can just type the
code into `?page=checkin` instead of scanning anything. The code
itself also lives in its own column (`CheckInCode`) on the
Registrations tab, independent of the QR image.

## Customizing the confirmation email

The QR/check-in-code block, layout, and subject line are fixed in
`Email.gs` on purpose — that's the part with real logic behind it, and
a spreadsheet is a bad place to hand-edit HTML (one stray character
breaks the whole email with no preview to catch it). What *is*
editable without touching code: two Config keys, **EmailIntro** (the
opening line) and **EmailNote** (an optional extra line — parking
info, a sponsor thank-you, whatever's useful; leave blank to omit).
Both are plain text and support `{{name}}` / `{{eventName}}`
placeholders, e.g. `Hi {{name}}, thanks for registering for
{{eventName}}!`. They're HTML-escaped before being inserted into the
email, so typing an `&`, `<`, or `"` won't break the markup — it'll
just show up literally, same as you typed it.

## Files

- `appsscript.json` — Web app manifest (anonymous access, runs as the deploying account)
- `Config.gs` — resolves the provisioned Sheet by ID; Config/Admins/Log helpers
- `Setup.gs` — setupEverything(): creates the Sheet, all tabs, seed data, ReadMe tab, dropdown/checkbox validation, Dashboard formulas
- `QuestionBank.gs` — dynamic form fields + server-side validation
- `Coupons.gs` — shared + batch coupon modes, hold/release/preview
- `Registration.gs` — submitRegistration, ticket types
- `QrCode.gs` — self-contained QR code generator (SVG, MIT-licensed, ported — no external service)
- `Email.gs` — confirmation email + QR generation (short check-in code)
- `CheckIn.gs` — generates each registration's check-in code; manual check-in by code
- `Admin.gs` — admin summary, pending-payment release, batch coupon generation
- `WebApp.gs` — doGet router (query-string based, never pathInfo)
- `Register.html`, `AdminPage.html`, `CheckInPage.html`, `Styles.html` — the pages

## A deliberate change from the original design doc

The design doc said the check-in page needs no login. Building it out,
an ungated public check-in page would let anyone probe which codes are
valid or mark attendees checked in, which works against the
accountability goal. `?page=checkin` is now gated the same way as
admin (Admins tab) — and that gating only actually works when reached
through the admin deployment described above, since that's the only
deployment where Apps Script can resolve who's really signed in
(`Session.getActiveUser()`; the public deployment never can, by
design, which is what makes it deny by default there).
