# AegisFox — install once, update forever

Everything below is free and takes about 10 minutes the first time.
After that, updating is automatic.

---

## Step 1 — Put the code on GitHub (5 min)

1. Create a free account at https://github.com (skip if you have one)
2. Click **+ → New repository**
   - Name: `aegisfox`
   - Private is fine
   - Click **Create repository**
3. On the new repo page click **uploading an existing file**
4. Unzip `aegisfox-electron-src.zip` and drag **the contents** of the
   `aegisfox-electron` folder into the browser window
   (make sure `.github` is included — it may be hidden, enable "show hidden files")
5. Click **Commit changes**

## Step 2 — Let GitHub build the installer (5 min, automatic)

The moment you commit, GitHub starts a Windows machine and builds the installer.

1. Open the **Actions** tab of your repo
2. Watch the **Build AegisFox** run (green tick = done, ~3 min)
3. Click the run → scroll to **Artifacts** → download
   **AegisFox-Windows-2.0.0.zip**
4. Inside is `AegisFox-Setup-2.0.0.exe` ← **this is your installer**

Double-click it. Next → Install → Finish. Done.
Desktop shortcut, Start Menu entry, normal uninstall in *Apps & features*.

> If it also published a Release (recommended): open the **Releases** section of
> your repo and download the `.exe` from there instead — that path is required for
> updates to work.

### Make sure it publishes a Release

The workflow publishes when you push a tag. Easiest way:

1. Repo → **Releases** → **Draft a new release**
2. Tag: `v2.0.0` → **Publish release**

That triggers the build, which attaches the installer + `latest.yml` to the release.
`latest.yml` is what the updater reads.

---

## Step 3 — Updates (nothing to do, ever)

AegisFox checks GitHub Releases:
- 8 seconds after launch, then every 4 hours
- Menu **☰ → Check for Updates** for a manual check

When a new version exists:
1. A card appears: **"AegisFox 2.0.1 is available"**
2. Click **Download** — the app keeps working while it downloads
3. Click **Restart now** — it installs and reopens on the new version

### Ship an update

```bat
:: in your repo folder
:: 1. change the code
:: 2. bump the version
npm version patch        :: 2.0.0 -> 2.0.1
:: 3. push
git push --follow-tags
```

GitHub rebuilds, publishes a new Release, and every installed copy sees it within
4 hours (or immediately via the menu).

---

## Why this fixes your earlier problems

| Problem | Cause | Fix here |
|---|---|---|
| "It opens in Firefox" | v1 launched `start "" http://localhost:4173` → default browser | It *is* the browser now (`BrowserWindow` + `WebContentsView`) |
| YouTube showed skeletons | v1 proxied + rewrote YouTube's HTML, breaking `youtubei` and `googlevideo` | Chromium loads YouTube natively from your IP — playback works |
| Avast killed it | `AegisFox.exe` was an NSIS stub running a `.vbs` (blocked by Avast) | No VBS / PowerShell / script launch — standard Electron layout |
| No updates | nothing implemented | electron-updater + GitHub Releases |

## Remaining honest caveats

1. **Unsigned installer.** SmartScreen shows *"Windows protected your PC"* once →
   *More info → Run anyway*. Removing that needs a code-signing certificate
   (~$100–400/year). Add it later as repo secrets `CSC_LINK` + `CSC_KEY_PASSWORD`
   — the workflow already reads them.
2. **Avast.** Every script-launching pattern is gone, but I cannot run Avast from
   this Linux sandbox. If it still flags, run `selfcheck.bat` and send me the output.
3. **No auto-update on a private repo** without a token. Keep the repo **public**
   for the updater to work without authentication.
4. First build downloads ~200 MB of Electron — needs a normal internet connection.

## Local build (if you prefer not to use GitHub)

```bat
npm install
npx electron .                 :: run it
npx electron-builder --win nsis :: build dist\AegisFox-Setup-2.0.0.exe
```
Or just double-click `build-win.bat`.
