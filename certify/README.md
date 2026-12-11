# Certificate Generator

A free, self-hosted certificate tool built entirely on Google Sheets + Apps
Script. No server to run, no third-party service to pay for or trust with
participant data - everything lives in your own Google account.

- **Admin uploads a design once**, drags six-or-however-many fields into
  position visually, and manages a participant list in a plain Sheet.
- **Several certificate types per event.** Participation, Talk, Volunteer,
  or whatever you need: each type has its own design, email text and list
  of recipients, set up from the same Admin panel. A participant who is due
  more than one gets a short list to choose from on the portal.
- **Participants self-serve**: they get an emailed link (or type in an
  email + code), and their certificate is rendered live in their own
  browser as a `<canvas>` and downloaded as a PNG or PDF. **Nothing is
  ever generated or stored on the server** - not even temporarily.
- **Fields are data-driven.** Add a column to your Participants sheet
  (`TeamName`, `HoursCompleted`, `CertificateNumber`, whatever your
  certificate needs). The Admin panel shows your sheet's headers and lets
  you tick which ones go on the certificate - and every column is also
  usable as a `{{Placeholder}}` in the emails. No code changes, ever, for
  a new field.
- **Visual designer.** Style each field (font dropdown, size, colour with
  a live swatch, alignment) on the left, and drag it into place on a live
  sample on the right. The sample shows the column header in your chosen
  style.

## Which deployment mode do I want?

| | **Bound** (default, quickstart) | **Standalone + Registry** (advanced) |
|---|---|---|
| Best for | One certificate program / one event | Running this for many events over time |
| Setup | Make a copy of a Sheet, paste code in, deploy | Set up once; add a row per new event afterward |
| URLs | New pair of URLs per event | One pair of URLs, forever |
| Admins | Per-event Admins tab | One shared Admins tab across all events |
| Needs | Nothing beyond a Google account | Comfortable creating a standalone Apps Script project + a Script Property |
| Guide | [docs/SETUP_BOUND.md](docs/SETUP_BOUND.md) | [docs/SETUP_STANDALONE.md](docs/SETUP_STANDALONE.md) |

If you're not sure, start with **Bound** - it's the simpler path and
nothing stops you from moving to Standalone later.

## How it's put together

Both modes share the exact same core logic (`src/core/`) - the only
difference between them is a handful of lines that decide *which*
Spreadsheet to operate on for a given request. See
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) if you're contributing or
just curious how the two modes share one codebase.

```
src/
  core/         shared logic - tabs, certificate types, config, auth, fields,
                codes, issued tracking, email, render, web
  bound/        the "one event, one Sheet" shell (default)
  standalone/   the "one script, many events via a registry" shell
  ui/           AdminPanel.html + ParticipantPortal.html, shared by both
templates/      starter CSVs for each Sheet tab, ready to import
docs/           setup guides + architecture notes
test/           dependency-free Node tests for the pure logic
scripts/        build.js - assembles a deployable project per shell
appsscript.json the Apps Script manifest (runtime + web-app access); copied
                into every build, or pasted into the editor by hand
```

Apps Script itself has no folders: the `src/` split exists only so the
shared code is written once. `npm run build:bound` / `build:standalone`
flatten the right pieces into `build/<mode>/`, and that flat folder is
what gets pushed. `setupAddMeAsAdmin` exists in both shells - in
[`src/bound/Bound.gs`](src/bound/Bound.gs) and
[`src/standalone/Standalone.gs`](src/standalone/Standalone.gs) - and you
run the one from the mode you deployed.

## Quickstart (Bound mode)

### Before you start (terminal route)

You need **Node.js** (the current LTS from [nodejs.org](https://nodejs.org))
and a Google account. Then, once:

1. Turn on the Apps Script API for your account at
   [script.google.com/home/usersettings](https://script.google.com/home/usersettings)
   (switch "Google Apps Script API" **On**). Without this, `clasp create`
   and `clasp push` fail with a permission error.
2. Get the code (skip if you already have the folder):

```
git clone https://github.com/arkarjun/ConfKiosk.git
```

3. **Open a terminal inside the `certify` folder.** Every `npm` command
   below must be run from there - run from anywhere else (your home
   folder, say) it fails with `ENOENT ... package.json`.

```
cd ConfKiosk/certify
```

4. Install the dependencies, including `clasp` (Google's command-line
   tool for Apps Script):

```
npm install
```

> `clasp` is installed inside this project, not system-wide, so write
> `npx clasp ...` (as the guides do) instead of bare `clasp ...`. If you
> prefer the bare command, install it once with
> `npm install -g @google/clasp`.

Then, from inside the `certify` folder:

Assemble the deployable project (`build/bound/`, made from `src/core` +
`src/bound` + `src/ui` + `appsscript.json`):

```
npm run build:bound
```

Go into it:

```
cd build/bound
```

Sign in to Google (one time; opens a browser):

```
npx clasp login
```

Create the Apps Script project, attached to your Sheet (the ID is the long
part of the Sheet's URL, `docs.google.com/spreadsheets/d/<THIS_PART>/edit`):

```
npx clasp create --type sheets --title "My Certificate Generator" --parentId <YOUR_SHEET_ID>
```

Upload the code:

```
npx clasp push
```

Later, to rebuild and re-upload after changing the code, run this from the
`certify` folder:

```
npm run push:bound
```

Then follow [docs/SETUP_BOUND.md](docs/SETUP_BOUND.md) from "Deploy #1"
onward - deploying twice (participant + admin links), and configuring
everything from the Admin panel. If you'd rather not touch a terminal at
all, the same guide includes a fully manual, copy-paste-into-the-browser
path.

## Security model, plainly stated

- Participant access is **email + a 6-character code**, checked against
  your Participants sheet. Codes don't expire and aren't one-time-use by
  default - a forwarded email lets someone else view/download that
  person's certificate. This is a deliberate simplicity trade-off; PRs
  adding optional expiry/one-time-use are welcome.
- A certificate is only released to someone whose row is ticked for that
  certificate type, and only after the email and code match.
- Admin access requires signing in with a Google account **and** being
  listed in an Admins tab (the Sheet's owner is always an implicit admin,
  even if that tab is empty, so you can never lock yourself out).
- All participant data - names, emails, generated certificates - stays
  inside your own Google account. Nothing is sent to any third party.
  The only external network calls the pages make are loading the jsPDF
  library from a CDN (used purely client-side to build the PDF download)
  and the three web fonts from Google Fonts. No participant data is sent
  to either.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Bug reports, new field types,
theming, and a third shell (say, a multi-tenant SaaS-style deployment) are
all fair game - open an issue to discuss before a big PR.

## License

MIT - see [LICENSE](LICENSE).
