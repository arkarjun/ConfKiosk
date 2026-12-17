# Agent setup: deploying ConfKiosk with an AI agent

This file is for an AI agent (Claude, ChatGPT, Gemini, or similar) acting on
behalf of someone who wants ConfKiosk running for their event. It is a
runbook, not an explanation: follow the numbered steps in order. For what
ConfKiosk actually is and how its modules fit together, read
[`OVERVIEW.md`](./OVERVIEW.md) first; this file only covers getting it
deployed and configured.

If you don't have the tool access this file assumes (a shell that can run
`clasp` and `npm`, and a browser for the few steps that need clicking),
say so and ask the person to do those specific steps themselves, rather
than skipping them silently.

## Before you start

- Node.js and npm, for `npm install`/`npm test` and running `clasp`.
  How to get these installed differs by platform, mentioned here since
  this is the one genuinely OS-specific step in this file - every
  command after this point (`npm`, `npx`, `clasp`, `git`) is the same
  on every platform:
  - **macOS**: `brew install node` (Homebrew), or the installer from
    [nodejs.org](https://nodejs.org).
  - **Linux**: your distribution's own package (`apt install nodejs
    npm` on Debian/Ubuntu, `dnf install nodejs` on Fedora, etc.), or
    [nodejs.org](https://nodejs.org)'s installer if your distribution's
    version is too old.
  - **Windows**: the installer from [nodejs.org](https://nodejs.org),
    or `winget install OpenJS.NodeJS`. Run the commands in this file
    from PowerShell or Command Prompt - no change to any command
    itself is needed.
- `@google/clasp` (`npm install -g @google/clasp`, or run it via `npx`).
- The Google account that will own the Apps Script project and the event
  Sheet. `clasp login` opens a browser for that account's own OAuth
  consent - this step needs the person themselves, or a browser tool
  acting with their own sign-in; it is not something you can complete
  with their credentials typed in on their behalf.
- This repository, cloned or already present on disk.

## What you're setting up

One Apps Script project (`ConfKiosk-All-in-One/`), one Google Sheet it
creates for itself, and two web app deployments from that one project:
a **Public** one (registration, feedback, certificate download,
check-in) and an **Admin** one (every admin page).

## Steps

1. **Install dependencies and run the existing tests first**, so you know
   the code you're about to deploy is sound before you touch Apps Script:
   ```
   cd ConfKiosk-All-in-One
   npm install
   npm test
   ```
   All tests should pass. If they don't, stop and report that rather than
   deploying anyway.

2. **Link a clasp project.** Do not run `clasp create` here - it refuses
   with "Project file already exists" because `appsscript.json` is already
   in this folder. Instead:
   - Ask the person to create a new, empty Apps Script project (Google
     Drive > New > More > Google Apps Script) and give you its script ID
     (Project Settings > Script ID in the Apps Script editor), or tell you
     they want to reuse an existing one.
   - Write `ConfKiosk-All-in-One/src/.clasp.json` yourself:
     ```json
     {
       "scriptId": "PASTE_THE_SCRIPT_ID_HERE"
     }
     ```
     Put this file inside `src/`, not at the project root, and do **not**
     add a `rootDir` key. See "Known gotchas" below for why.

3. **Push from inside `src/`:**
   ```
   cd ConfKiosk-All-in-One/src
   npx @google/clasp push -f
   ```
   Check the output: every pushed file name should be unprefixed
   (`kernel/Web.gs`, not `src/kernel/Web.gs`). If you see a `src/` prefix
   anywhere, stop and re-read "Known gotchas" below before going further -
   the app will throw `No HTML file named ... was found` at runtime if you
   don't fix this first.

4. **Run first-time setup.** In the Apps Script editor, open `Setup.gs`,
   pick `setupEverything` (defined in that same file) from the function
   dropdown, and run it (the person approves the permissions prompt,
   since this has to run as the project owner). This creates the event
   Sheet.

5. **Find the new Sheet.** There is no setup email; look in the Apps
   Script editor's Executions log (left sidebar) for the most recent run
   of `setupEverything` and open the Sheet it links to, or check the
   owner's Google Drive for a recently created file with the event's
   name.

6. **Confirm the Admins tab was seeded** with the owner's own email. Add
   any other admins' emails as additional rows now if you have them.

7. **Create two deployments** (Deploy > New deployment, twice, from the
   Apps Script editor):
   - **Public**: Execute as **Me**, access **Anyone**.
   - **Admin**: Execute as **User accessing the web app**, access
     **Anyone with a Google account**. Each admin also needs **Sheet
     edit access** (share the Sheet with them individually), since the
     code now runs as them, not as the owner.

8. **Paste the Admin deployment's URL** into the Sheet's `Config` tab, in
   the `AdminDeploymentUrl` row.

9. **Add check-in staff**, if check-in is wanted: from the Tickets
   admin page's "Check-in staff" section, add each desk volunteer by
   email - a 4-character PIN is generated automatically and shown once.
   Give that email and PIN to the volunteer directly; do not write
   either into any file you commit or any page you publish.

10. **Fill in the Config tab** for the actual event: event name, sender
    name, reply-to email, and (if the event runs over more than one day)
    the event start date and number of days, which drive multi-day
    check-in's per-day columns.

11. **Verify end to end** before handing it over: open the Public URL and
    complete a test registration, confirm a test certificate issues and
    downloads, submit test feedback, and test check-in with the PIN
    (including a camera QR scan if the device has a camera). Open the
    Admin URL as one of the listed admins and confirm the admin pages
    load.

## Known gotchas

- **`clasp`'s `rootDir` does not reliably strip itself from pushed file
  names** (a known, longstanding clasp issue, not specific to this
  project). Setting `rootDir: "src"` in `.clasp.json` can still push
  every file with a `src/` prefix in its Apps Script name, which breaks
  every `includeFile_()` call in the code (`Web.gs`; it expects
  unprefixed names). The robust fix, already reflected in step 2 above,
  is to put `.clasp.json` (with no `rootDir` key at all) directly
  inside `src/`, and always run clasp commands with `src/` as the
  working directory.
- **A deployment is pinned to whatever version it was created against.**
  Pushing new code does not update an existing deployment. After any
  `clasp push`, go to Manage deployments, edit each deployment, and
  choose "New version" before deploying again - otherwise the deployment
  keeps serving the old code.
- **`ConfKiosk-All-in-One/appsscript.json` (top level) is not the one
  clasp uses once `.clasp.json` lives in `src/`.** The manifest that
  actually matters is `ConfKiosk-All-in-One/src/appsscript.json`. Both
  should read:
  ```json
  {
    "timeZone": "Asia/Kolkata",
    "dependencies": {},
    "exceptionLogging": "STACKDRIVER",
    "runtimeVersion": "V8",
    "webapp": {
      "access": "ANYONE_ANONYMOUS",
      "executeAs": "USER_DEPLOYING"
    }
  }
  ```
  If `src/appsscript.json` is missing the `webapp` block, or has a
  different time zone, fix it to match this before pushing.

## Notes for the agent itself

- Ask before anything that can't be undone: deleting a Sheet or
  deployment, overwriting an existing event's data, or running
  `setupEverything` against a Sheet that already has real registrations
  in it. Running it again on the *same, already-set-up* Sheet is safe (it
  checks for an existing Sheet ID first and never overwrites organiser
  data), but pointing it at the wrong Sheet is not something to guess at.
- Never put the check-in PIN, a deployment URL, or any admin's email into
  a public page, a commit message, or anywhere else more people can see
  it than need to.
- If your shell can commit to git but is blocked from pushing (a common
  restriction in sandboxed agent environments), say so plainly and ask
  the person to push themselves, rather than trying to work around it.
- If you only need one module (just Tickets, just Certify, or just
  Pulse) rather than the combined project, see
  [`../ConfKiosk-Modular/`](../ConfKiosk-Modular) instead - each module
  there has its own, self-contained "Deploy this" walkthrough in its own
  README, with the same shape as above.

## What done looks like

- The Public URL opens the registration page (and feedback and
  certificate-download pages, if those modules are in use).
- The Admin URL opens the admin pages for everyone listed in `Admins` who
  also has Sheet edit access.
- Check-in works with the chosen PIN, including a camera QR scan if the
  event uses one.
- The `Config` tab is filled in for the actual event, not left on its
  setup defaults.
