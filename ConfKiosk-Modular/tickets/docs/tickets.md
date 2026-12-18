# Tickets, as ported into the kernel

Tickets' own design - the registration form built from the
Tickets_Questions tab, the shared/batch coupon model, the self-
generated QR code (no external service), the typed-check-in-code
fallback - is unchanged. Only the parts below changed when it moved
onto the kernel.

## What changed

- **No own Config/Admins/Log tabs**, and no own `getTab_`/
  `getSpreadsheet_`/`getSheetId_`. Tickets' original style called these
  internally from inside every function rather than taking a Sheet as
  a parameter; every ported function now takes `ss` explicitly instead
  (matching Certify's and Pulse's own pre-existing style, which this
  port makes consistent project-wide), resolved once per request at
  the kernel seam (`ticketsDoGet_`, `Web.gs`) or at the top of each
  public function (the kernel's `getKernelSs_()`, `Setup.gs`).
- **`Questions` is renamed `Tickets_Questions`** - the one genuine tab
  collision with Pulse (see the project decision doc and
  `Tickets_Questions.gs`'s own comment).
- **Config keys are prefixed `tickets.`**, with three exceptions, all
  the kernel's own shared, unprefixed rows: `AdminDeploymentUrl` -
  there is exactly one admin deployment for the whole combined
  project, so one Config row is correct, not a module-owned
  duplicate - see `TicketsConfig.gs`'s own comment for the fuller
  reasoning; and `EventName`/`OrganiserName`/`ReplyToEmail` (read in
  this module as `config.EventName`/`config.SenderName`/
  `config.ReplyTo`, its own field names, unchanged at every call
  site) - see "Config key consolidation" below.
- **Check-in switched from Google sign-in to the kernel's check-in
  PIN.** (Superseded 2026-12-15 - see "Check-in staff: per-volunteer
  email+PIN" below; this bullet is kept as the historical record of
  what this port originally did.) Before this port, `?page=checkin`
  was gated exactly like
  `?page=admin` - `requireAdmin_()` (the kernel's `Auth.gs`), a real
  signed-in Google account checked against the Admins tab - which only
  worked at all because of the same Workspace-domain limitation the
  whole admin/check-in identity decision exists to work around (see
  `../../docs/ARCHITECTURE.md` "Admin identity"). This port applies
  that already-decided project-wide fix to Tickets specifically:
  `ticketsCheckInByCode(code, pin)` (`CheckIn.gs`) now calls the
  kernel's `requireCheckinPin_(pin)`, the check-in page itself needs no
  sign-in at all and can run on the public deployment, and the actor
  recorded in the Log tab and the Registrations sheet's CheckedInBy
  column is the fixed string `"checkin-pin"` rather than an email - the
  documented trade-off (no per-volunteer audit granularity at
  check-in) - closed by the 2026-12-15 redesign below. Every other
  admin action in Tickets (releasing a registration, generating
  coupons) is unaffected and still uses `requireAdmin_(ss)`.
- **Several previously-public functions gained the trailing
  underscore's protection along with the `tickets` prefix.**
  `getConfig()`, `isAdmin(email)`, `logEvent(...)`, `previewCoupon`,
  `releaseCoupon`, `generateBatchCoupons`, `generateSharedCoupon`,
  `getTicketTypes` and `getFormFields` all had no trailing underscore
  in the original project - meaning, by this project's own convention
  (every top-level function without one is callable by anyone through
  `google.script.run`), several of these were already effectively
  public in a way nothing else in Tickets relied on being true. This
  port does not change what is and is not meant to be public (every
  one of these was already *used* as a public entry point from the
  UI), but it does apply the kernel's uniform `requireAdmin_(ss)`
  gating (check-in's own equivalent gate has since moved to
  `ticketsRequireCheckinStaff_` - see "Check-in staff: per-volunteer
  email+PIN" below) and the `tickets` prefix consistently, closing the
  specific `getConfig()`/`isAdmin(email)`/
  `logEvent(...)` naming gap (these three are now the kernel's own
  `getConfigMap_`/`isEmailAdmin_`/`log_` - `Config.gs`, `Auth.gs` and
  `Log.gs` respectively - not reachable from `google.script.run` under
  their old bare names at all).
- **`escapeHtml_` and the `{{token}}` templating (`applyEmailTokens_`)
  are the kernel's** (`escapeHtml_` in `SheetStore.gs`, `fillTemplate_`
  in `Config.gs`) - Tickets' own copies were near-identical and are not
  ported, same as Certify's and Pulse's own copies.
- **`QrCode.gs` is copied unchanged** (it is a vendored third-party MIT
  library, "qrcode-svg" - see the file's own licence header, byte-for-
  byte preserved including the vendored code's own internal names,
  which are not Tickets' own and so are not prefixed). Only the
  one-paragraph wrapper comment above the project's own
  `generateQrDataUri_` was touched (renamed `ticketsGenerateQrDataUri_`,
  and the few em dashes in that paragraph - not the licence text -
  changed to match the project's no-em-dash convention).
- **The Dashboard tab is Tickets' own**, kept separate from any
  combined dashboard, with the full rationale written as a code
  comment on `buildTicketsDashboard_` in `Setup.gs` - the first place
  in this build with an actual Dashboard tab to carry that comment
  (Certify and Pulse have none). See the project decision doc, "Tab
  naming, colour and dashboards".
- **Node tests**: Tickets had none before this port. One new file,
  `tickets-questionbank.test.js`, covers `ticketsValidateAnswer_` (the
  one clearly pure function - everything else touches a live Sheet,
  `MailApp` or `LockService` and is not unit-tested here, matching the
  project's existing convention of only testing pure logic).

## Config key consolidation (2026-12-14)

Before this date, the event name, the sender/organiser name shown on
emails, and the reply-to address were each stored as 3-4 separate
Config rows - `tickets.EventName`/`certify.EventName`/`pulse.EventName`,
`tickets.SenderName`/`certify.EmailFromName`/`pulse.EmailFromName`,
`tickets.ReplyTo`/`certify.ReplyToEmail`/`pulse.ReplyToEmail` - with no
connection between them: changing one never changed the others, so an
organiser running more than one module had to repeat the same values
three times and keep them in sync by hand.

From this date on, every module reads and writes the kernel's one
shared, unprefixed `EventName`/`OrganiserName`/`ReplyToEmail` rows
directly (see `../kernel/Config.gs`'s `KERNEL_CONFIG_KEYS_` and
`migrateSharedConfigKeys_`, and `../../docs/ARCHITECTURE.md` "Tab and
Config-key prefixing"). Each module's admin page still shows its own
Event name/Sender name/Reply-to fields - they just all write to the
same three Config rows now, so a change on one module's admin page is
visible on every other's too. A Sheet already running the old,
per-module values gets them copied up into the shared rows
automatically the next time `setupEverything()` runs, checking
Tickets, then Certify, then Pulse, for the first non-blank value.

**Updated 2026-12-15: the old per-module rows are now actually removed,
not just left unused.** Until this date, `tickets.EventName`/
`tickets.SenderName`/`tickets.ReplyTo` (and Certify's and Pulse's own
equivalents) were left sitting in the Config tab after migration,
unread but still visible - a source of confusion, since the Sheet
looked like it held several different event names at once when only
one was ever live. From this date, `TICKETS_CONFIG_KEYS_` (and Pulse's
`PULSE_CONFIG_KEYS_`) no longer seed these three keys at all, so a
fresh install never writes them, and the kernel's new
`cleanupLegacySharedConfigKeys_` (`../kernel/Config.gs`), called from
`setupEverything()` straight after `migrateSharedConfigKeys_`, deletes
the old rows outright on a Sheet that already has them - always after
migration has had its chance to copy a value in, never before. Certify
never seeded its own copies in the first place (its `CertTypes.gs`
reads the kernel's rows directly), but an older Sheet set up before
that design can still have them, so Certify's three keys are covered
by the same cleanup too.

## Check-in staff: per-volunteer email+PIN (2026-12-15)

Before this date, every check-in desk volunteer shared one check-in
PIN for the whole event (`kernel/Auth.gs`'s `requireCheckinPin_`/
`setCheckinPin_`, a single Script Property) - simple, but with no way
to tell which volunteer actually recorded a given check-in: the
Registrations sheet's `CheckedInBy` column and the Log tab always read
`"checkin-pin"`, or `"<typed name> (checkin-pin)"` if the volunteer
bothered to type an optional name, which nothing checked was accurate.

From this date, each check-in desk volunteer gets their own email +
auto-generated 4-character PIN instead, managed from the admin page's
new "Check-in staff" section (add, deactivate, regenerate PIN -
`CheckinStaff.gs`'s `ticketsAdminAddCheckinStaff`/
`ticketsAdminRemoveCheckinStaff`/`ticketsAdminRegenerateCheckinStaffPin`)
and stored on a new `CheckinStaff` tab (`Email`, `Pin`, `Active`,
`CreatedAt` - add/deactivate only, no hard delete, the same convention
`TicketTypes` already uses, since a deactivated volunteer's past
check-ins should keep a meaningful `CheckedInBy` value). The check-in
page (`CheckInPage.html`) now asks for email + PIN on its own login
screen before showing the scan/type/search tabs, calling the new
`ticketsCheckinLogin(email, pin)` for a friendly pass/fail message;
every check-in action itself
(`ticketsCheckInByCode`/`ticketsCheckInSearch`/`ticketsCheckInById`,
all in `CheckIn.gs`) still independently re-validates the same pair via
`ticketsRequireCheckinStaff_` (`CheckinStaff.gs`), rather than trusting
a client-side "already logged in" flag, exactly as the old single-PIN
code re-checked `requireCheckinPin_` on every call rather than just at
login. The authenticated email is now the actor written to
`CheckedInBy`/the Log tab directly - the old shared PIN mechanism
(`requireCheckinPin_`, `setCheckinPin_`, `PROP_CHECKIN_PIN` in
`kernel/Auth.gs`, and the optional typed-name field) has been removed
outright rather than left to coexist, so there is only one check-in
auth mechanism in the codebase at a time.

PINs are plain 4-character codes from the same no-ambiguous-characters
alphabet already used for check-in codes (`TICKETS_CODE_ALPHABET_`),
stored and shown in plain text to the admin managing the list - not a
change in the project's overall security model, since nothing else in
this codebase hashes or encrypts a Config/Sheet value either. Two
volunteers ending up with the same PIN is harmless: a login always
checks email first, PIN second, never PIN alone.

`resetConfKiosk_`/`runResetConfKiosk` (`kernel/Setup.gs`) now wipes the
`CheckinStaff` tab along with every other tab, since check-in
credentials are ordinary Sheet data now rather than a Script Property
that reset used to leave alone - re-add staff from the admin page after
a reset if check-in is wanted again.

The landing page (`kernel/Web.gs`'s `landingPage_`) also gained a
direct, always-public "Check-in" card linking straight to
`?module=tickets&page=checkin`, so desk volunteers no longer need to
be handed a raw URL, and the Sheet-link card on that same page is now
admin-only - previously visible to any public visitor, flagged as a
known exposure during the multi-day check-in build (2026-12-13) and
fixed here rather than left as a caveat.

## Multi-day check-in redesign (2026-12-14)

Before this date, a multi-day event was configured as
`tickets.EventStartDate` (a start date) plus `tickets.EventDays` (a
day count) - the admin page computed each day of the event from that
range. From this date on the admin page's Event settings instead show
a Single/Multi check-in toggle and, in Multi mode, an explicit list of
date pickers ("Add another day" to add more, a Remove button on each
row to take one away) - stored as `tickets.CheckinMode`
(`single`/`multi`) and `tickets.CheckinDates` (the dates themselves, as
a JSON array). This matters for an event with a gap day, or whose days
are not consecutive, which the old start-date-plus-count model could
not express at all. The dates are always read back deduplicated and
sorted (`ticketsNormalizeCheckinDates_`/`ticketsParseCheckinDatesJson_`
in `TicketsConfig.gs`, unit-tested under Node in
`test/tickets-checkin-dates.test.js`), so filling the pickers in out of
order, or twice for the same day, is harmless. Nothing about the
underlying per-day columns changed - the `CheckedIn: <date>`/
`CheckedInAt: <date>` pair of columns is still keyed by the date
string itself, not a day index, so `ticketsApplyCheckIn_` (`CheckIn.gs`)
and the check-in page's day selector needed no change at all. A Sheet
already running the old `EventStartDate`/`EventDays` fields gets them
converted into the new `CheckinMode`/`CheckinDates` automatically the
next time `setupEverything()` runs (`migrateLegacyCheckinConfig_` in
`Setup.gs`); the old fields are left in the Sheet afterwards, unused,
not deleted.

## Payment QR image storage (2026-12-14, superseded same day - see below)

The payment QR image an admin uploads was briefly stored as a `data:`
URI in one Config cell (`tickets.PaymentQrDataUri`) - the same
self-contained pattern already used for check-in QR codes. A Google
Sheets cell cannot hold more than 50,000 characters, a hard platform
ceiling this project cannot raise; `ticketsAdminSavePaymentQr`
(`Admin.gs`) rejected anything over 48,000 characters to stay safely
under that, which worked out to roughly 35KB of actual image once the
~33% base64 encoding overhead was accounted for - short of the ~100KB
originally asked for. **Replaced the same day by the Drive-based
design directly below**, which removes this ceiling entirely.

## Payment QR image storage, Drive-backed (2026-12-14, afternoon)

The cell-size ceiling above could not be raised from within this
project's code, so the image is no longer stored in the Sheet at all:
`ticketsAdminSavePaymentQr` (`Admin.gs`) now uploads it to Google Drive
and keeps only the resulting file's ID
(`tickets.PaymentQrFileId`) in Config. The upload itself is unchanged
from the registrant/admin's point of view - still the same file picker
and "Upload QR image" button on the admin page - only where the image
actually ends up differs.

- **Upload path**: `ticketsExtractDataUriParts_`
  (`TicketsConfig.gs`, pure, unit-tested) parses the browser's
  `data:image/<type>;base64,<data>` string into a mime type, base64
  payload and file extension; `Admin.gs` decodes it, checks it against
  a generous 5MB sanity cap (a safeguard against an accidental huge
  upload, not a platform ceiling like the old one), and hands the blob
  to `ticketsUploadPaymentQrBlob_` (`Admin.gs`). That function finds
  or creates a dedicated Drive folder
  (`ticketsFindOrCreateUploadsFolder_`, also in `Admin.gs`, its ID
  remembered in `tickets.DriveUploadsFolderId` so later uploads reuse
  the same folder), trashes whichever file the previous
  `tickets.PaymentQrFileId` pointed at (replacing an old upload rather
  than leaving it behind each time an admin changes the image), creates
  the new file, and shares it "Anyone with the link can view".
- **Why "Anyone with the link"**: the registration page is public -
  anyone can open it without a Google sign-in - so the image has to be
  fetchable the same way. This is not a sensitive file (just a payment
  QR code), so sharing it this broadly carries no real privacy
  downside in itself.
- **Display URL**: `ticketsPaymentQrImageUrl_` (`TicketsConfig.gs`,
  pure, unit-tested) turns a file ID into
  `https://drive.google.com/uc?export=view&id=<id>` - the standard way
  to hotlink a publicly-shared Drive image directly into an `<img>`
  tag without needing Apps Script's advanced Drive service. If Google
  ever changes how that URL pattern behaves, the fallback is the Drive
  advanced service's `thumbnailLink` field instead - not built, since
  it is not needed today and would mean enabling that service in the
  manifest.
- **Two things worth knowing, both a direct consequence of this
  project's existing "admin pages run as the accessing user" decision
  (see `ARCHITECTURE.md`'s "Admin identity"), not anything new this
  feature introduces on its own**:
  1. The uploaded file lands in whichever admin's own Drive account
     saved it, not a shared organisational Drive - a different admin
     later re-uploading a replacement image creates the new file under
     their own account instead (the old one still gets trashed either
     way). If that admin later loses Drive access, or manually deletes
     the file from their own Drive, the image on the registration page
     would break until a current admin re-uploads it from the admin
     page.
  2. The first time any admin clicks "Upload QR image", Google will
     show that admin a one-time authorisation prompt for Drive access,
     since this is the first feature in the project to need it.
- **OAuth scope note**: this project has never explicitly declared
  `oauthScopes` in `appsscript.json`, relying on Apps Script's
  automatic scope detection throughout; `DriveApp` calls bring in the
  broad `.../auth/drive` scope that way, rather than the narrower
  `.../auth/drive.file` scope (limited to files the app itself
  created) that this feature's actual Drive usage would in principle
  allow. Narrowing that would mean explicitly listing every scope the
  whole combined project needs (Sheets, Gmail/MailApp, etc.) in the
  manifest, which risks breaking something else if any scope is missed
  and cannot be verified without a live deployment - left as a possible
  future hardening step rather than done blind as part of this change.
- **Migration**: `migratePaymentQrToDrive_` (`Setup.gs`) runs once from
  `ticketsSetup_`, before `seedTicketsConfig_` (both also in
  `Setup.gs`): if `tickets.PaymentQrFileId` is already set, it is a
  no-op; otherwise,
  if the legacy `tickets.PaymentQrDataUri` cell still holds an image,
  it is uploaded to Drive the same way a fresh admin upload would be.
  Wrapped in a try/catch that logs rather than throws, so a Drive
  failure here cannot block the rest of setup. The legacy cell itself
  is left in the Sheet afterwards, unused, not deleted.

## Gmail/MailApp daily quota and multi-admin failover (2026-12-17)

Every email this project sends (Tickets confirmations, Certify
certificates, Pulse feedback invites) goes through MailApp, and
MailApp's daily sending quota belongs to whichever Google account is
executing the script at that moment, not to this Sheet or to the
Admins list. For a deployment set to "Execute as: Me", that is
whoever created that particular deployment.

If one admin's quota runs out partway through an event:

- **Admin-triggered sends** (Pulse's "Send test"/"Send to remaining",
  Certify's certificate batch, confirming a Tickets payment) can be
  handed off today, with no code change: add a second admin as an
  editor on the Apps Script project and as an editor on this Sheet,
  have them create their own deployment ("Execute as: Me"), add them
  to the Admins tab, and have them use their own Admin URL for
  whichever send is blocked. That send then draws from their quota,
  not the original admin's.
- **Automatic sends** (a free ticket confirming itself instantly from
  the public registration page) are not covered by the above - that
  email always runs under whichever account owns the Public
  deployment, since that is what the registrant is using. Failing
  that over means re-pointing the Public URL at a deployment owned by
  someone else, which is disruptive (it is the link already handed
  out) and not something to do mid-event without good reason.

Two trade-offs worth knowing before relying on this: emails will
arrive from a different "from" address depending on which admin's
quota handled them, and the simpler fix if an account's quota is just
too small is usually to use a Google Workspace account instead of a
free Gmail one - most paid tiers get a daily quota in the thousands
rather than roughly a hundred.

**Possible future feature**: automatic failover between admin
accounts (detecting an exhausted quota and switching which deployment
handles a send without a person doing it by hand) was discussed but
not built - see the Claude Project's `combined-build-plan.md` for the
fuller reasoning.

## Next priority: third-party payment gateway integration (2026-12-17)

The manual payment-verification flow (QR code, payment reference,
sender ID, admin confirms by hand - see "Tickets manual
payment-verification flow" above) was always meant as the interim
design. A real payment gateway such as Razorpay is now the next
priority for Tickets, not just a forward-looking note in the "Not
ported" section below.

What that piece of work would involve, at a first look, not yet scoped
in detail or built:

- A Razorpay Payment Link (or Orders API) created at registration time,
  in place of simply parking the row as Pending Payment with nothing
  further to do.
- A webhook endpoint (`doPost`, which this project has never needed
  before - every module today only handles `doGet`) to receive
  Razorpay's payment-confirmation callback, verify its signature, and
  flip the registration straight to Confirmed without an admin checking
  anything by hand.
- A decision on what happens to the existing manual flow: kept as a
  fallback (cash or bank-transfer payers, or if the gateway is down), or
  retired once the gateway is live.
- New `tickets.*` Config keys for the gateway's API key and secret.
  Apps Script has no secrets-manager service, so these would sit in
  Config like everything else, visible to any Sheet editor - worth
  flagging as a trade-off before building, not something decided here.
- Changes to `Payment.gs`, `Register.html`'s payment step, and the
  Registrations `Status` values, broadly parallel to what the manual
  flow already built, rather than a clean-sheet redesign.

Not scoped or estimated beyond this list - a placeholder for the next
build pass, not a spec.

## Certify's own flag column retired (2026-12-18)

Tickets used to grow one `"Certificate: <id>"` TRUE/FALSE column on
`Registrations` per live Certify certificate type (via
`certifyGetCertTypesForIntegration_`), purely so an admin could flag a
registrant for a certificate by hand. This is now retired entirely,
not just left unused: `ticketsSetup_` no longer builds those columns,
`ticketsAdminListRegistrations` no longer returns a `certificates` map,
and the admin page's "All registrations" table no longer shows them.

The reason is Certify's own recipient redesign (see
`../../docs/certify.md` "Certify recipient redesign"): a certificate
type can now be pointed at `Registrations` directly and write its own
`crtfy_<id>` column there itself, owned and found by Certify alone -
making Tickets' own flag column pure duplication of the same idea, one
step removed. Tickets' QuestionId reserved-header guard (`Setup.gs`,
`QuestionBank.gs`) now rejects the `crtfy_` prefix in the old
`"Certificate: "` guard's place, so a question can never collide with
whichever certificate flag column Certify adds.

## Not ported (deliberately out of scope for this pass)

- Razorpay payment-link creation - this was already unwired in the
  original (`ticketsSubmitRegistration`'s own comment, in
  `Registration.gs`, says so). A
  non-zero price does not go straight to Pending Payment any more,
  though: this project's own manual payment-verification flow (a QR
  code the registrant pays into, then a payment reference and sender ID
  for an admin to check against a bank/UPI statement) has replaced it,
  rather than restoring Razorpay itself. **Now the next priority** - see
  "Next priority: third-party payment gateway integration" above.

## Still unverified

Tickets' underlying registration/coupon/check-in logic has been live
and fixed (the `requireAdmin_()`/`getActiveUser()` auth bypass, see
the repo root's `docs/OVERVIEW.md`), but the check-in PIN model, the
`ss`-threading refactor, and the kernel integration as a whole are new
in this port and, like every other module in this build, untested on
real Apps Script so far.
