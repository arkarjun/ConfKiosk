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
  the kernel seam (`ticketsDoGet_`) or at the top of each public
  function (`getKernelSs_()`).
- **`Questions` is renamed `Tickets_Questions`** - the one genuine tab
  collision with Pulse (see the project decision doc and
  `Tickets_Questions.gs`'s own comment).
- **Config keys are prefixed `tickets.`**, with one exception:
  **`AdminDeploymentUrl` is the kernel's own shared, unprefixed key**,
  not `tickets.AdminDeploymentUrl`. There is exactly one admin
  deployment for the whole combined project, so one Config row is
  correct, not a module-owned duplicate - see `TicketsConfig.gs`'s own
  comment for the fuller reasoning, including the
  EventName/SenderName/ReplyTo duplication this still leaves across
  modules (left as-is for this pass, each module's own text,
  consistent with Certify's and Pulse's already-built pattern).
- **Check-in switched from Google sign-in to the kernel's check-in
  PIN.** Before this port, `?page=checkin` was gated exactly like
  `?page=admin` - `requireAdmin_()`, a real signed-in Google account
  checked against the Admins tab - which only worked at all because of
  the same Workspace-domain limitation the whole admin/check-in
  identity decision exists to work around (see
  `../../docs/ARCHITECTURE.md` "Admin identity"). This port applies
  that already-decided project-wide fix to Tickets specifically:
  `ticketsCheckInByCode(code, pin)` now calls the kernel's
  `requireCheckinPin_(pin)`, the check-in page itself needs no sign-in
  at all and can run on the public deployment, and the actor recorded
  in the Log tab and the Registrations sheet's CheckedInBy column is
  the fixed string `"checkin-pin"` rather than an email - the
  documented trade-off (no per-volunteer audit granularity at
  check-in). Every other admin action in Tickets (releasing a
  registration, generating coupons) is unaffected and still uses
  `requireAdmin_(ss)`. `CheckInPage.html` now has its own PIN field,
  remembered in the browser's `sessionStorage` after the first
  successful check-in so staff do not retype it every scan.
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
  UI), but it does apply the kernel's uniform `requireAdmin_(ss)` /
  `requireCheckinPin_(pin)` gating and the `tickets` prefix
  consistently, closing the specific `getConfig()`/`isAdmin(email)`/
  `logEvent(...)` naming gap (these three are now the kernel's own
  `getConfigMap_`/`isEmailAdmin_`/`log_`, not reachable from
  `google.script.run` under their old bare names at all).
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

## Not ported (deliberately out of scope for this pass)

- Razorpay payment-link creation - this was already unwired in the
  original (`ticketsSubmitRegistration`'s own comment says so); a
  non-zero price still just parks the registration as Pending Payment.
- Camera-based QR scanning at check-in - the original's own comment
  already flagged this as a future follow-up; only the typed-code path
  exists.

## Still unverified

Tickets' underlying registration/coupon/check-in logic has been live
and fixed (the `requireAdmin_()`/`getActiveUser()` auth bypass, see
the repo root's `docs/OVERVIEW.md`), but the check-in PIN model, the
`ss`-threading
refactor, and the kernel integration as a whole are new in this port
and, like every other module in this build, untested on real Apps
Script so far.
