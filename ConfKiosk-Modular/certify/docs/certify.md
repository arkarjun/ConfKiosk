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
  beyond `ctx.ss` becoming `ss`.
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
  so on for all fifteen functions the Admin and Participant pages
  call (all fifteen live in `Web.gs`). `src/certify/ui/AdminPanel.html`
  and `ParticipantPortal.html` are otherwise unchanged from
  `certify/src/ui/` and were machine-renamed to match (every call site
  checked - see the port's own working notes). `certifyDoGet_(e, ss)`
  (`Web.gs`) replaces the old `doGet`/`adminCtx_` pair; it still decides
  Admin vs Participant purely by whether the
  visitor is a recognised admin, exactly as before.
- **Tabs**: `Participants` and `Certify_Issued` are unchanged in name
  (see `../docs/ARCHITECTURE.md` "Tab naming, colour and dashboards"
  for why `Certify_Issued` keeps its existing prefixed name rather than
  being renamed for consistency). Both get Certify's tab colour via
  `applyModuleTabColors_` in `certifySetup_`.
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

## Not ported (deliberately out of scope for this pass)

- `src/bound/`, `src/standalone/` shells and their own SETUP_BOUND.md /
  SETUP_STANDALONE.md guides - retired, per the repo root's `docs/OVERVIEW.md`.
- The planned "each certificate type picks its own recipient source"
  feature (reading Tickets' Registrations or a Talks speaker list) -
  Arjun asked to reverify this decision before it's built; Certify
  still reads only its own `Participants` tab.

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

## Still unverified

**Updated 2026-12-17**: the certificate-generation and send path
itself is now confirmed working in production (see "Used in
production" above). The caveats below are about what specifically has
not been separately confirmed, not a blanket "nothing here has run".

Certify v0.3.0 was already flagged as untested on real Apps Script
(Google Fonts, Drive image handling, `insertCheckboxes`, two
deployments) before this port; that caveat carries over unchanged, now
compounded by the kernel's own "Execute as: User accessing the web app"
admin-deployment change being untested too.
