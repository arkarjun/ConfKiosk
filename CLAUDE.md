# CLAUDE.md

This file gives Claude Code (or any Claude session) working in this repo the context and rules established for the ConfKiosk project, discussed and agreed with Arjun across prior sessions.

## What this repo is

ConfKiosk is a suite of Google Apps Script tools for running a conference: Tickets (registration, payments, check-in), Certify (certificates), Pulse (feedback), and Talks (deprioritised, not yet built). The project is being combined from four separate standalone Apps Script projects into one project with a shared kernel.

## Repo structure

- `ConfKiosk-All-in-One/` - the combined Apps Script project (kernel plus all modules sharing one Sheet). This is the active, maintained codebase.
- `ConfKiosk-Modular/` - standalone single-module builds, mechanically generated from `ConfKiosk-All-in-One` by `scripts/derive-modular.js`. Never hand-edit files here; they get overwritten on the next derive.
- `talks/`, `tickets/`, `certify/`, `pulse/` (top-level) - the older, pre-consolidation standalone projects. Superseded by `ConfKiosk-All-in-One/src/`. Scheduled for retirement (a separate, explicit deletion step) once the combined project is confirmed stable.
- `registration-app/`, `Claude outputs/`, `Conf-Register System Design.pdf` (outside the repo, sibling folders) - also superseded, also scheduled for retirement.
- `docs/OVERVIEW.md` - read this first; it explains how the modules fit together.
- `docs/AGENT_SETUP.md` - a deployment runbook written for an AI agent (not necessarily Claude) to follow directly, rather than a person working through the steps by hand.

## Standing rules (from Arjun, apply in every session)

1. No edits or artefact/file creation without confirmation. Ask first, wait for an explicit go ahead, before writing or changing any code, doc, or artefact.
2. Never assume. If a request is ambiguous, ask a clarifying question rather than picking an interpretation.
3. The one working location is `/Users/arjun/Documents/Claude/Projects/ConfKiosk/ConfKiosk` (this repo clone).
4. All documentation and artefacts: British English, no em dashes, and run through the `anthropic-skills:humanize-text` skill before delivering.
5. "Push it to git" means: commit locally via a shell as normal, then push via GitHub Desktop (through computer-use), not `git push` from a shell - shell-initiated pushes are blocked by the platform. See the fuller note in the project's `claude/standing-instructions.md` doc.

## Where the fuller history lives

This file is deliberately short. The full decision record and feature-by-feature build log for the combined-project work lives in the Claude Project's own docs, not in this repo:

- `claude/combined-build-plan.md` - the complete, dated log of every design decision and feature built during the combined-project session (kernel, Certify/Pulse/Tickets ports, the shared design system, the payment-verification flow, the header-based Registrations redesign, the certificate flag, the QuestionId collision guard, multi-day check-in).
- `claude/standing-instructions.md` - the standing rules above, in full, with the git-push-via-GitHub-Desktop procedure spelled out.

Read those two docs before picking up any combined-project work.

## Current status (as of 2026-12-14)

- Kernel, Certify, Pulse, and Tickets are all ported into `ConfKiosk-All-in-One/` and have been run successfully on real Apps Script.
- Latest Tickets work: a manual payment-verification flow, Registrations rebuilt around one real column per question (found by header, not position), a per-certificate-type flag column read live from Certify, a QuestionId collision guard, and multi-day check-in (per-day columns, admin-configurable event dates, three check-in modes including camera QR scanning and name/ID search).
- Talks is not yet built, deprioritised for this phase.
- Arjun is setting up a fresh Apps Script project and a fresh Google Sheet for testing (clasp project `ConfKioskV2`), rather than reusing the earlier test deployment.
- All of the above (except the fresh-deployment setup, which is operational, not code) is committed to `origin/main` as of commit `f37e2ce`.
