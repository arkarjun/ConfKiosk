# Setting up Pulse

About 20 minutes, no terminal needed. You need a Google account.
Everything Pulse stores stays in your own Google Drive.

## 1. Create the script project

1. Go to [script.google.com](https://script.google.com) → **New project**.
   Rename it (top left) to something like *Pulse – SotM Kerala 2026*.
2. **Project Settings** (gear icon) → tick **Show "appsscript.json"
   manifest file in editor**.
3. Back in the **Editor**, open `appsscript.json` and replace its contents
   with [`src/appsscript.json`](../src/appsscript.json).
4. Add one script file per `.gs` file in [`src/`](../src): click **+** →
   **Script**, give it the same name without `.gs` (for example
   `Attendees`), and paste the file's contents. Delete the starter
   `Code.gs`. The order of the files doesn't matter.
5. Add the two pages: **+** → **HTML**, named exactly `ui/Form` and
   `ui/Admin`, with the contents of `src/ui/Form.html` and
   `src/ui/Admin.html`.

> Using clasp instead? Copy `.clasp.json.example` to `.clasp.json`, put
> your script ID in it, and run `npm run push`. `rootDir` is `src`.

## 2. Run setup

1. In the toolbar, choose **setupPulse** from the function menu and click
   **Run**.
2. Google asks for permission the first time: **Review permissions** →
   your account → **Advanced** → **Go to … (unsafe)** → **Allow**. ("Unsafe"
   only means Google hasn't reviewed your own script.) Pulse asks to manage
   spreadsheets, send email as you, and access Google Drive. Drive is
   used only to look up who owns the Pulse Sheet (the owner is always an
   admin).
3. Open **Executions** (left sidebar) to find the new Sheet's link in the
   log, or look for *Pulse - Event feedback* in your Drive.

Running `setupPulse` again is safe: it only adds what's missing.
To start a fresh Sheet for a new event, run `setupPulseNewSheet`. The old
Sheet isn't touched.

## 3. Write your questions

Open the Sheet. The **ReadMe** tab explains every tab and column.

- **Questions:** the starter rows show every question type, general
  sections and two example sessions. Edit them, delete them, add your
  own. For each session at your event, add a section with
  `SectionType = Session`, its title and speaker, and whatever questions
  you want to ask about it.
- **Config:** set `EventName`, the form wording and the email text.
- **Admins:** add anyone else who should use the admin page. You (the
  Sheet owner) always can.

Rows with a mistake (an unknown type, a duplicate QuestionId, a choice
question with no Options) are left off the form and listed on the admin
page, so a typo never breaks the form.

## 4. Deploy the two links

Pulse is one script with two web addresses: an open one for attendees
and a signed-in one for you.

**The form (for attendees)**
1. **Deploy** → **New deployment** → type **Web app**.
2. Description: *Form*. Execute as: **Me**. Who has access: **Anyone**.
3. **Deploy**, then copy the web app URL.
4. Paste it into **FormUrl** in the Config tab. It becomes `{{FormLink}}`
   in the email.

**The admin page (for you)**
1. **Deploy** → **New deployment** → **Web app** again.
2. Description: *Admin*. Execute as: **Me**. Who has access: **Anyone with
   a Google account**.
3. Copy that URL and add `?page=admin` to the end. Bookmark it.

> Other admins: Google only tells the script who is signed in for you
> (the owner) and for people in the same Google Workspace organization.
> Co-admins on personal Gmail accounts may see "Could not tell which
> Google account you are signed in with." Running the admin page from
> your own account always works.

## 5. Choose the attendee list

Set **AttendeeSource** in Config:

- **`local`** (default): Pulse emails the people in its own
  **Attendees** tab. Paste rows in (Email, Name), or use **Import
  attendees from another Sheet** on the admin page. Import copies only
  email, name and the filter column, and skips people already there.
- **`external`**: Pulse reads another Sheet directly every time, for
  example the Tickets module's `Registrations`. Fill in
  `ExternalSheetId`, `ExternalTab`, `EmailColumn` and, optionally,
  `NameColumn`. Pulse never writes to that Sheet.

Either way, `FilterColumn` / `FilterValue` can limit the list, for
example `CheckedIn` = `TRUE` to email only people who turned up.

The admin page shows how many people will get the email and the first
five rows, so you can catch a wrong column name before sending.

## 6. Test, then send

1. Open the form link in a private window, fill it in, and check the row
   in **Responses**. Delete your test rows afterwards if you like, and
   bump `FormVersion` so your own browser can submit again.
2. On the admin page, click **Send test to me** and check the email's
   wording and link.
3. Click **Send to remaining**, then click again to confirm. Each click
   sends up to `SendBatchSize` emails, never more than today's Gmail
   quota: about 100 a day on a personal account, about 1,500 on Google
   Workspace. For a larger list, come back the next day and click
   again. The **Outbox** tab remembers who was sent the link, so nobody
   gets it twice, and failed addresses are retried on the next click.

You can also share the form link anywhere yourself: slides, chat or
social media.

## 7. Closing the form

Click **Close the form** on the admin page, or set **CloseAt** in Config
to close it automatically at a set time.

## After changing the code

A deployment keeps running the version it was created with. After editing
or pushing code: **Deploy** → **Manage deployments** → edit (pencil) each
of the two deployments → Version: **New version** → **Deploy**. The URLs
stay the same.

## What Pulse stores

- **Responses:** answers, a timestamp and a random ResponseId. No name,
  email, code or IP address.
- **Outbox:** which addresses were sent the link and when. It isn't
  connected to Responses.
- **Log:** setup, imports, sends and form open/close, with the admin who
  did it. Each response is logged by its ResponseId only.
- **The attendee's browser:** after submitting, a small "already sent"
  marker in the browser's local storage, so the form says "you've
  already sent feedback" on a repeat visit. It is a courtesy rather than
  a lock: another browser or a private window can submit again.
