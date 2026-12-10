# Make AegisFox update itself (one-time, 5 minutes)

## What you get

Once set up, AegisFox checks for updates 8 seconds after launch and every 4 hours.
A card appears: **"AegisFox 2.2.0 available" > Download > Restart now**.
No reinstalling, ever.

---

## Step 1 — GitHub repo (2 min)

1. https://github.com > **+ > New repository**
2. Name: `aegisfox` · **Public** (required; private needs a token)
3. **Create repository**
4. Click **uploading an existing file**
5. Drag in everything from the unzipped folder — including the hidden
   `.github` folder (turn on hidden files: View > Show > Hidden items)

---

## Step 2 — Point the app at your repo (1 min)

Open `updater.js` and edit these two lines near the top:

```js
const GITHUB_OWNER = 'YOUR-GITHUB-USERNAME';   // e.g. 'alexvulchev'
const GITHUB_REPO  = 'aegisfox';
```

Do the same in `update.json` — replace every `CHANGE_ME` with your username.

Commit both files.

---

## Step 3 — Build 2.1.0 as a Release (2 min)

1. Repo > **Actions** tab
2. Left sidebar > **Release AegisFox** > **Run workflow**
3. Version: `2.1.0` > **Run workflow**
4. Wait ~3 min for the green tick
5. Go to **Releases** — you'll see `AegisFox 2.1.0` with `AegisFox-Portable.zip`

Download that ZIP, extract, run `AegisFox.bat`. **This copy can now update itself.**

---

## Step 4 — Ship an update

Whenever you want a new version:

```
Actions > Release AegisFox > Run workflow > version: 2.2.0
```

Done. Every installed copy shows the update card within 4 hours
(or instantly via **menu ☰ > Check for Updates**).

---

## How it works (so you can debug it)

| Piece | Job |
|---|---|
| `update.json` in the repo | the manifest: version + ZIP URL |
| `updater.js` | fetches the manifest, compares versions, downloads the ZIP |
| `installNow()` | writes a small `.cmd` that extracts the ZIP over the app folder, relaunches, deletes itself |
| `Release AegisFox` workflow | builds the ZIP and rewrites `update.json` |

Favorites, notes and settings live in `%APPDATA%\aegisfox`, **not** in the app
folder, so updates never touch them.

## If it says "unconfigured"

`GITHUB_OWNER` is still `CHANGE_ME`. That's the only cause.

## If the update card never appears

Open `%APPDATA%\aegisfox\aegisfox.log` and look for `update:` lines.
Or open in a browser:
`https://raw.githubusercontent.com/YOUR-NAME/aegisfox/main/update.json`
If that doesn't show JSON, the manifest isn't pushed yet.
