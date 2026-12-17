# ConfKiosk

A low-tech, modular toolkit for running a conference without an IT
team. Built on Google Apps Script, aimed at events under ~200
registrants where standing up Salesforce- or Eventbrite-grade
infrastructure isn't worth it, but a spreadsheet alone isn't enough
either.

Read [`docs/OVERVIEW.md`](./docs/OVERVIEW.md) first - it explains how the project
fits together, including the move (2026-12-11) from four independent
standalone scripts to one combined project with standalone builds
generated from it.

## Where things live

- [`ConfKiosk-All-in-One/`](./ConfKiosk-All-in-One) - the combined
  project: one kernel, one shared Sheet, every module ported in so
  far (Certify, Pulse, Tickets). Build and change modules here.
- [`ConfKiosk-Modular/`](./ConfKiosk-Modular) - a standalone
  single-module build of each module, **generated** from
  `ConfKiosk-All-in-One/` by its `scripts/derive-modular.js` rather
  than hand-maintained. Copy just one module from here if you don't
  need the rest - never hand-edit anything under a module's own
  folder there, or the edit is lost the next time someone re-derives
  it. Each module has its own separate guide: a full "Deploy this"
  walkthrough in that module's own `README.md`
  (`ConfKiosk-Modular/tickets/README.md`, `certify/README.md`,
  `pulse/README.md`) and its own `docs/<module>.md` - read that
  module's own guide, not this file, if you only want to run it on its
  own.

| Module | What it does | Status |
|---|---|---|
| **Talks** | Collect and manage CFP submissions | Not started |
| **Tickets** | Register attendees, coupons, confirmation email + QR/check-in code, manual check-in | Ported into the combined project |
| **Certify** | Generate certificates, several types per event, each with its own design, email and recipients | Ported into the combined project |
| **Pulse** | Collect post-event/session feedback from attendees | Ported into the combined project |

Nothing above is tested on real Apps Script yet - see `docs/OVERVIEW.md`'s
Known issues for the detail.

## Want an AI agent to set this up?

Point it at [`docs/AGENT_SETUP.md`](./docs/AGENT_SETUP.md) and give it a
shell (for `npm` and `clasp`) and a browser for the few steps that need
clicking. It is a runbook written for an agent to follow directly, not
prose for a person to interpret.

## Feedback and bugs

Found a bug, or have an idea for a feature? Please open an issue on
this repository's GitHub page rather than getting in touch directly -
it keeps a public record other users can search, add to, or pick up
themselves.

## Credits

Built with the help of Claude (Anthropic).

## License

MIT - see [LICENSE](./LICENSE).
