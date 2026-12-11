# Setup - Standalone + Registry mode (advanced, many events)

Use this if you (or your org) will run this tool for many events over
time and want **one pair of URLs, forever** - adding a new event becomes
"add a row to the registry," not "deploy a new script." Read
[docs/ARCHITECTURE.md](ARCHITECTURE.md) first if you want to understand
*why* it's structured this way before following the steps.

This assumes you're comfortable with a terminal (for `clasp`) and
creating a Script Property. If that's not you, start with
[SETUP_BOUND.md](SETUP_BOUND.md) instead - you can always migrate later.

## 1. Create the registry hub Sheet

A separate Google Sheet, e.g. "Certificate Generator - Registry". Create
two tabs:

- **Events**: import `templates/starter_registry_events.csv`. Columns:
  `EventId, EventName, SheetId, Active`.
- **Admins**: import `templates/starter_admins.csv`. This is the
  **global** admin list - anyone here can administer *every* registered
  event, so keep it to trusted organisers.

## 2. Create each event's own Sheet

For every event, create a Sheet with just **`Participants`** and
**`Config`** tabs (no `Admins` tab needed here - see step 1; the
`Certify_Issued` tab is created for you the first time that event's Admin
panel is opened). Import
`templates/starter_participants.csv` and `templates/starter_config.csv`
as in the bound guide, fill in participants, and note the Sheet's file ID
from its URL.

Add a row to the registry hub's **Events** tab for it:
`EventId` (short, URL-safe, e.g. `sotm-kerala-2026`), `EventName`,
`SheetId` (the ID you just noted), `Active` = `TRUE`.

## 3. Create the standalone script

First do the one-time "Before you start (terminal route)" steps in the
[README](../README.md#before-you-start-terminal-route) (Node.js, enable the
Apps Script API, clone, `cd certify`, `npm install`). Then, **from inside
the `certify` folder**, run these one at a time.

Assemble the deployable project:

```
npm run build:standalone
```

Go into it:

```
cd build/standalone
```

Sign in to Google (first time only; opens a browser):

```
npx clasp login
```

Create the standalone Apps Script project:

```
npx clasp create --type standalone --title "Certificate Generator (Registry)"
```

Upload the code:

```
npx clasp push
```

`npm run build:standalone` collects the shared code (`src/core/`), the
standalone shell [`src/standalone/Standalone.gs`](../src/standalone/Standalone.gs),
the two pages (`src/ui/`) and the manifest
[`appsscript.json`](../appsscript.json) into `build/standalone/`, which
`npx clasp push` uploads. To update the script later, go back to the
`certify` folder and run:

```
npm run push:standalone
```

Unlike the bound version, do **not** pass `--parentId` - a standalone
script isn't attached to any Sheet.

## 4. Point it at your registry, and authorise

Open the project from script.google.com, or from the `build/standalone`
folder with:

```
npx clasp open
```

 From the
function dropdown:

1. Tell the script where the registry is. The Apps Script editor cannot
   pass an argument to a function, so set it as a Script Property:
   **Project Settings** (gear icon) → **Script Properties** → **Add
   script property** → name `REGISTRY_SHEET_ID`, value = your registry
   hub Sheet's file ID (the long ID in its URL) → **Save**.
2. Run `setupAddMeAsAdmin` once. It lives in
   [`src/standalone/Standalone.gs`](../src/standalone/Standalone.gs) (the
   file named `Standalone` in the editor): open that file, pick
   `setupAddMeAsAdmin` in the function dropdown, then **Run** (▶). The
   first run asks for authorisation - Review permissions → your account
   → Advanced → "Go to `<project>` (unsafe)" → Allow. Check the hub's
   `Admins` tab - your email should now be there.

(Standalone's `setupAddMeAsAdmin` writes to the *registry hub's* `Admins`
tab; the bound version of the same function, in `src/bound/Bound.gs`,
writes to the event Sheet's own `Admins` tab.)

## 5. Deploy #1 - Participant Portal (no sign-in)

**Deploy → New deployment** → Type: **Web app** → Execute as: **Me** →
Who has access: **Anyone** → **Deploy** → copy the URL. This is your
**Participant Portal URL** - the same one for every event, forever.
Participant links now look like:
`<Participant Portal URL>?event=<EventId>&cert=<type>&email=...&code=...`

## 6. Deploy #2 - Admin Panel (Google sign-in required)

**Deploy → New deployment** → Type: **Web app** → Execute as: **Me** →
Who has access: **Anyone with a Google account** → **Deploy** → copy the
URL. This is your **Admin Panel URL**. Admin links look like:
`<Admin Panel URL>?event=<EventId>`

## 7. Configure and run each event

Open `<Admin Panel URL>?event=<EventId>` for the event you're working on.
Everything from here is identical to the bound guide's step 7 (event
settings, certificate types, then fields, design, email text and
recipients for each type). Set the **Participant Portal URL** under Event
settings (it needs the **event-aware** portal URL, i.e. include
`?event=<EventId>` when you paste it in, so emailed links carry the right
event id), generate codes, send emails.

Each event's Config, participants, certificate types and designs are completely
separate - only the Admins list and the two URLs are shared.

## 8. Adding a new event later

Just repeat step 2 (new Sheet) and add one row to the registry's `Events`
tab. No redeploy, no new URLs.

## Notes & limits

- **Blast radius**: because every event shares one script, a bad edit
  here can affect every event's live links at once. The bound mode's
  per-event copies don't have this risk - factor that into which mode you
  pick for something already live.
- **Email quota**: still tracked at the Google-account level (see the
  bound guide), and now shared across every event you run through this
  one script.
- **Deactivating an event** without deleting it: set `Active` to `FALSE`
  in the registry's `Events` tab.
