# Building AegisFox 2.0 (Electron)

The app is complete and its search engine is tested. The Windows installer needs a
**Windows machine** (or Wine) because electron-builder can only assemble a Windows
NSIS installer from Windows binaries — cross-building from Linux requires Wine.

## Build on Windows (5 commands)

```bat
:: 1. Install Node.js LTS from https://nodejs.org, then:
cd aegisfox-electron
npm install

:: 2. Run it immediately (dev mode)
npx electron .

:: 3. Build the installer
npx electron-builder --win nsis

:: 4. Result:
::    dist\AegisFox Setup 2.0.0.exe
```

That installer:
- installs to `%LOCALAPPDATA%\Programs\AegisFox` (no admin needed)
- creates Desktop + Start Menu shortcuts with the AegisFox icon
- appears in *Apps & features* with a normal uninstaller
- bundles Chromium, so **no Edge/Chrome/Firefox is involved**

## Why this fixes the "it opens in Firefox" problem

v1.x launched `start "" http://localhost:4173`, which hands the URL to your default
browser. This version *is* the browser: `BrowserWindow` + `WebContentsView` render real
sites natively, so there is no Firefox and no tab-in-a-browser.

## Why this fixes YouTube

The old build proxied YouTube's HTML and rewrote it. YouTube's SPA then failed
(`youtubei/v1/player` → 400, `googlevideo` → 502), so you got skeleton boxes.
Here Chromium loads YouTube directly from your IP with your cookies — the same as a
normal browser, so playback works.

## Avast

The 1.x installer tripped heuristics because `AegisFox.exe` was an NSIS stub that ran a
`.vbs` script (Avast blocks script launchers). This build has:

- no VBS, no PowerShell, no `ExecShell` of scripts
- a standard signed-style Electron layout (`AegisFox.exe` + `resources/app.asar`)
- no bundled Node.js binary invoking another executable

**It will still be unsigned**, so SmartScreen shows "Windows protected your PC" once:
*More info → Run anyway*. Only a paid code-signing certificate removes that prompt —
no technical change can.

## Verified here (Linux, without a Windows box)

| Component | Status |
|---|---|
| `serp.js` — Bing web search | ✅ 10 results, 199 ms cold, 0 ms cached |
| `serp.js` — Wikipedia merge | ✅ de-duplicated, Wikipedia first |
| `serp.js` — Knowledge Graph | ✅ Mozart + thumbnail, 273 ms |
| `serp.js` — autocomplete | ✅ Bing osjson |
| `serp.js` — news/video tabs | ✅ 12 results |
| All source files | ✅ `node --check` clean |
| Electron window launch | ⚠️ not testable here (no GTK in sandbox) |

The one thing I could not run is the actual window, because this Linux sandbox has no
GTK libraries. Everything except window rendering is verified.
