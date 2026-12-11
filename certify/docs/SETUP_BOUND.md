# Setup - Bound mode (default, one event per Sheet)

Use this if you're running one certificate program and want the simplest
possible path. To run another event later, you make a fresh copy of the
Sheet (step 8) - each copy is fully independent.

There are two ways to get the code into Apps Script: with `clasp` (a
terminal, recommended if you're comfortable with one) or fully manually
by copy-pasting into the browser editor. Both end up in the same place.

## 1. Create the Google Sheet

1. Create a new, blank Google Sheet. Name it something like
   `<Event Name> - Certificate Generator`.
2. Create three tabs, named **exactly**: `Participants`, `Config`,
   `Admins` (case-sensitive, no extra spaces). A fourth tab,
   `Certify_Issued`, is created for you automatically the first time you
   open the Admin panel: it records which certificate emails were sent and
   which were downloaded.
3. Import the matching starter CSV from `templates/` into each tab
   (File → Import → Upload → select the CSV → Insert location: "Replace
   current sheet" → Import data):
   - `templates/starter_participants.csv` → **Participants**
   - `templates/starter_config.csv` → **Config**
   - `templates/starter_admins.csv` → **Admins** (leave it empty for now
     - step 5 adds you automatically)

The `Participants` starter includes `Designation, Affiliation, EventName,
EventDate, Role` as example columns - **these are just examples**. Add,
remove, or rename columns freely; anything that isn't `Email`, `Code` or a
`certify.<type>` column becomes an available field in the Admin panel
automatically. Keep `Name`, `Email` and `Code` at minimum.

**One column per certificate type.** The starter has a `certify.participation`
column. A cell that is `TRUE` (a ticked checkbox) means that person is issued
that certificate; `FALSE` or empty means they are not. You never create these
columns by hand: adding a certificate type in the Admin panel (step 7) adds
its `certify.<type>` column for you.

## 2. Add your participants

Fill in one row per person. Leave `Code` blank - the tool fills it in.
Tick the `certify.<type>` box for each certificate a person should get (or
do it later from the Admin panel with **Select all**). Email status and
downloads are not stored on this tab; they go in `Certify_Issued`.

## 3. Get the code into Apps Script

**Option A - with clasp (recommended):**

First do the one-time "Before you start (terminal route)" steps in the
[README](../README.md#before-you-start-terminal-route) (Node.js, enable the
Apps Script API, clone, `cd certify`, `npm install`). Then, **from inside
the `certify` folder**, run these one at a time.

Assemble the deployable project:

```
npm run build:bound
```

Go into it:

```
cd build/bound
```

Sign in to Google (first time only; opens a browser):

```
npx clasp login
```

Create the Apps Script project attached to your Sheet (replace
`<YOUR_SHEET_ID>` with the ID from the Sheet's URL):

```
npx clasp create --type sheets --title "Certificate Generator" --parentId <YOUR_SHEET_ID>
```

Upload the code:

```
npx clasp push
```

`npm run build:bound` collects everything into `build/bound/` - the shared
code from `src/core/`, the bound shell `src/bound/Bound.gs`, the two pages
from `src/ui/`, and the manifest [`appsscript.json`](../appsscript.json) -
and `npx clasp push` uploads that folder. To update the script later,
go back to the `certify` folder and run:

```
npm run push:bound
```

The `--parentId` is the long ID in your Sheet's URL
(`docs.google.com/spreadsheets/d/<THIS_PART>/edit`) - passing it attaches
the new script to that Sheet directly, equivalent to opening Extensions →
Apps Script from inside it.

**Option B - fully manual, no terminal:**

From the Sheet: **Extensions → Apps Script**. Delete the placeholder
`Code.gs` content. Then add these files (**+** next to "Files"):

| Repo file | Add in the editor as | Name to type |
|---|---|---|
| every `.gs` in [`src/core/`](../src/core/) (12 files) | **Script** | e.g. `Web` (not `Web.gs`) |
| [`src/bound/Bound.gs`](../src/bound/Bound.gs) | **Script** | `Bound` |
| [`src/ui/AdminPanel.html`](../src/ui/AdminPanel.html) | **HTML** | `AdminPanel` |
| [`src/ui/ParticipantPortal.html`](../src/ui/ParticipantPortal.html) | **HTML** | `ParticipantPortal` |
| [`appsscript.json`](../appsscript.json) (repo root) | the manifest - see below | - |

**Type the names exactly, without an extension** - the editor adds `.gs`
or `.html` itself. If you type `AdminPanel.html` the file becomes
`AdminPanel.html.html` and opening the web app fails with *"No HTML file
named AdminPanel was found"*. The two HTML files must be named exactly
`AdminPanel` and `ParticipantPortal` (case-sensitive).

For the manifest: open the project settings (gear icon on the left) →
tick **Show "appsscript.json" manifest file in editor**, go back to
Editor, open `appsscript.json` and replace its contents with the repo's
[`appsscript.json`](../appsscript.json). It sets the V8 runtime and the
web-app access settings.

Save the project (Ctrl/Cmd+S).

## 4. Authorise the script

Run `setupAddMeAsAdmin` once. It lives in
[`src/bound/Bound.gs`](../src/bound/Bound.gs) (the file named `Bound` in
the editor): open that file, pick `setupAddMeAsAdmin` in the function
dropdown at the top of the editor, then **Run** (▶). The first time, you'll see an authorisation
prompt - Review permissions → your account → Advanced → "Go to
`<project>` (unsafe)" → Allow. (This warning is normal for any
unpublished script, including your own.) Check the `Admins` tab - your
email should now be there.

## 5. Deploy #1 - Participant Portal (no sign-in)

**Deploy → New deployment** → Type: **Web app** → Description:
"Participant Portal" → Execute as: **Me** → Who has access: **Anyone**
→ **Deploy** → copy the Web app URL. This is the **Participant Portal
URL**.

## 6. Deploy #2 - Admin Panel (Google sign-in required)

**Deploy → New deployment** (a second, separate one) → Type: **Web app**
→ Description: "Admin Panel" → Execute as: **Me** → Who has access:
**Anyone with a Google account** → **Deploy** → copy this URL too. This
is the **Admin Panel URL** - keep it private; anyone who opens it and
signs in with a non-admin account just sees the ordinary participant
form, but there's no reason to hand it out.

If you edit the code later, use **Deploy → Manage deployments** → pencil
icon → New version, for *each* of the two deployments (their URLs stay
the same).

## 7. Configure everything from the Admin panel

Open the **Admin Panel URL**, sign in if asked.

**Event settings** (shared by every certificate type). Paste in the
**Participant Portal URL** from step 5 (required - emailed links need it),
and optionally set a sender name, a reply-to address and the event name
(used when a row leaves its `EventName` column blank). Press **Save event
settings**.

**Certificate types.** The starter gives you one, "Participation". Pick a
type from the row of buttons to work on it, or type a name (for example
`Volunteer`) and press **Add certificate type** to create another. Each type
has its own design, email text and recipients, so changing one never affects
the others. **Remove this type** takes a type off the list; its settings and
column stay in your Sheet, so adding the same name again brings it back.

For the type you have selected:

1. **Choose the fields** - the panel lists the column headers of your
   Participants tab. Tick the ones that should be printed on this
   certificate (columns the tool uses for itself, like `Email`, `Code` and
   the `certify.<type>` columns, are greyed out). Added a column to the
   sheet? Press **Reload headers**. Then **Save field selection**.
2. **Certificate design & positions** - upload this type's background image
   (PNG/JPG). The left side holds the controls for one field at a time
   (pick it from the Fields list): font (a dropdown), size, colour
   (pick a swatch or type a hex code - the swatch shows the colour) and
   alignment. The right side is a live sample: each field appears as its
   column header, styled as you set it. Drag it where it should print,
   then **Save design & positions**.
3. **Email for this certificate** - edit the subject and body. Every column
   of your sheet can be used as a `{{Placeholder}}` (the panel lists them),
   e.g. `{{Team Name}}`. Two more are added for you: `{{CertificateName}}`
   (this type's name) and `{{PortalLink}}` (the person's personal download
   link). Press **Save email text**.
4. **Recipients** - "Refresh from Sheet" to confirm your rows loaded, then
   **Generate codes for all** (one code per person covers every certificate
   they are due). Tick the people who should get this certificate, using
   **Select all** / **Clear all** or the boxes in the table, then **Send
   emails (ticked people)**. Anyone already emailed this certificate is
   skipped on re-runs, so it is safe to run again after adding people or if
   the daily email limit cut a run short.

A person ticked for several types gets one email per type, each with its own
text, and the portal shows them a list to choose from.

Fonts: the dropdown offers Chilanka (handwriting), Inter (sans-serif) and
Merriweather (serif), loaded from Google Fonts in the admin panel and in
the participant's browser.

## 8. Reusing this for a new event

Make a full copy of the Sheet (**File → Make a copy**) - this copies its
bound script too. Repeat steps 5-7 for the copy; it gets its own two URLs
and its own participant list, fully independent of this one.

## Notes & limits

- **Email quota**: `MailApp` on a personal Gmail account sends roughly
  100 recipients/day (much higher on Google Workspace). Each certificate
  type is a separate email, so three types to 50 people is 150 emails.
  When the limit is reached the tool stops and says so; run **Send emails**
  again the next day and it carries on where it left off, or use a
  Workspace account.
- **Multiple admins**: add more rows to the `Admins` tab (one Google
  account email per row).
- See the main [README](../README.md) for the security model.
