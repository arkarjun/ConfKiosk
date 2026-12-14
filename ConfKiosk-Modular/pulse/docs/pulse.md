# Pulse, as ported into the kernel

Pulse's own design - the form built entirely from the Questions tab,
anonymous responses never linked to a name or email, the Outbox tab
decoupled from Responses so a send can resume safely - is unchanged.
See the original `pulse/docs/DESIGN.md` in the repo for the full
explanation; only the parts below changed when it moved onto the
kernel.

## What changed

- **No own Config/Admins/Log tabs.** Pulse never had an EventContext
  (it was always a single-Sheet script), so this port was simpler than
  Certify's: `getConfigMap_`/`setConfigValues_` (`Config.gs`),
  `getActiveEmail_`/`isEmailAdmin_`/`requireAdmin_` (`Auth.gs`) and
  `log_` (`Log.gs`) are all the kernel's now; Pulse's own `Auth.gs`
  (near-identical to the kernel's) and the Config/Admins/Log parts of
  `SheetStore.gs`/`Setup.gs` are not ported.
- **Config keys are prefixed `pulse.`** in the shared Config tab
  (`pulse.FormTitle`, and so on - see `src/pulse/PulseConfig.gs`), with
  one exception since 2026-12-14: `EventName`, `EmailFromName` and
  `ReplyToEmail` are the kernel's own shared, unprefixed rows
  (`EventName`/`OrganiserName`/`ReplyToEmail`) - the same three rows
  Certify's and Tickets' own admin pages write to, so a change on
  either of those is visible here too. This replaced an earlier choice
  (each module keeping its own copy, independently editable) - see
  `../../docs/ARCHITECTURE.md` "Tab and Config-key prefixing". Pulse's
  own admin page has no field for any of the three, so this only
  changes what they fall back to. `pulseGetConfig_` and
  `pulseSetConfigValue_` are the only two functions that touch the
  Config tab directly; every other file works with a plain
  `{ EventName, FormTitle, ... }` object exactly as before, via the
  kernel's generic `moduleConfig_` helper doing the prefix
  stripping/adding.
- **`fillTemplate_`/`parseBool_` are the kernel's**, not Pulse's own
  copies. The kernel's `fillTemplate_` (upgraded during the Certify
  port to support placeholders with spaces and a case-insensitive
  fallback) is a strict superset of what Pulse's simpler `{{Name}}`-style
  tokens need, so nothing changed in behaviour - `pulse-config.test.js`
  does not re-test `fillTemplate_`/`parseBool_` themselves (the
  kernel's own `config.test.js` already does) but does test
  `pulseBuildEmail_`'s use of it via `pulse-mailer.test.js`.
- **Every public (`google.script.run`-callable) function is prefixed**
  `pulse*` - `formLoad`/`formSubmit`/`adminLoad`/`adminSetFormOpen`/
  `adminImportAttendees`/`adminSendTest`/`adminSendBatch` all became
  `pulseFormLoad` and so on (all now in `Web.gs`).
  `src/pulse/ui/Form.html` and `Admin.html` are otherwise unchanged
  from `pulse/src/ui/` and were machine-renamed
  to match (`Form.html` calls through `google.script.run.pulseX(...)`
  directly; `Admin.html` calls through a shared `call(fnName, ...)`
  helper, so its renames are string-literal changes, not call-site
  changes - both checked, no un-prefixed `form*`/`admin*` calls remain).
- **A handful of generic-sounding private helpers were prefixed too**,
  even though nothing collides with them yet: `getConfig_` ->
  `pulseGetConfig_`, `setConfigValue_` -> `pulseSetConfigValue_`,
  `publicConfig_` -> `pulsePublicConfig_`, `formOpenState_` ->
  `pulseFormOpenState_` (all four now in `PulseConfig.gs`), and every
  function in `Mailer.gs` (`buildEmail_`, `sendProblems_`,
  `planBatch_`, `readOutbox_`, `outboxStatusMap_`, `mailOptions_`,
  `sendTest_`, `sendBatch_`, `sendStatus_`). These are private
  (trailing `_`) but plain enough names that Tickets, when it is ported
  in (build-order step 4), could
  plausibly define the same name for its own purposes - the kernel's
  one global scope means whichever file loads last would silently win,
  so these were prefixed defensively rather than waiting to find out.
  `escapeHtml_`/`simplePage_`/`doGet` are not ported at all - they are
  the kernel's (`escapeHtml_` in `SheetStore.gs`, `simplePage_` in
  `Web.gs`; `pulseDoGet_` is the new seam; `simplePage_`'s kernel
  version takes an extra optional `extraHtml` argument Pulse never
  used, so the call sites needed no change).
- **`Questions.gs`'s names were deliberately left unprefixed** (
  `QUESTION_HEADERS_`, `normalizeQuestions_`, and so on) even though
  Tickets has its own, unrelated `QuestionBank.gs` (registration-form
  questions for ticket buyers, a different feature). This is flagged in
  a comment in the ported `Questions.gs` itself - check there first if
  a naming collision turns up once Tickets is ported in.
- **Node tests**: `attendees`/`questions`/`responses` ported with no
  logic changes (their functions were not renamed), just a corrected
  loader (`test/pulse-load.js`, mirroring the original `pulse/test/load.js`
  but pulling from the kernel + `src/pulse/` instead of one flat `src/`).
  `config`/`mailer` were rewritten (not just path-fixed) to match the
  renamed functions and `pulseConfigFromRaw_`'s (`PulseConfig.gs`) new
  input shape (an already-prefix-stripped flat object, where the original
  `configFromRows_` took raw Key/Value sheet rows).

## Not ported (deliberately out of scope for this pass)

- `templates/starter_config.csv`, `templates/starter_questions.csv`,
  `scripts/make-templates.js` and `test/templates.test.js` - these
  supported a manual "import this CSV into a blank Sheet" onboarding
  path for the standalone script. In the combined build,
  `pulseSetup_(ss)` already seeds the Config and Questions tabs
  programmatically (same approach as every other module's
  `*Setup_`), so the separate CSV-template workflow has no role here.

## Still unverified

Pulse v1 was already flagged as untested on real Apps Script before
this port (per the repo root's `docs/OVERVIEW.md`); that caveat
carries over unchanged.
