// AegisFox self-updater.
// Works in BOTH packaging styles:
//   1. electron-builder install -> electron-updater (GitHub Releases)
//   2. portable ZIP (this build) -> read a small JSON manifest on GitHub,
//      download the new ZIP, then hand it to a helper that swaps files on restart.
const { app, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn } = require('child_process');

let autoUpdater = null;
try {
  ({ autoUpdater } = require('electron-updater'));
} catch (_) {
  autoUpdater = null;
}

// ---- EDIT THESE TWO LINES AFTER CREATING YOUR GITHUB REPO ----
const GITHUB_OWNER = process.env.AEGIS_OWNER || 'alexandervalabvbv-cmyk';
const GITHUB_REPO = process.env.AEGIS_REPO || 'aegisfox';
const MANIFEST_URL =
  `https://raw.githubusercontent.com/${GITHUB_OWNER}/${GITHUB_REPO}/main/update.json`;

let win = null;
let state = { status: 'idle', version: null, percent: 0, error: null, notes: null, url: null };

function send(channel, payload) {
  try { if (win && !win.isDestroyed()) win.webContents.send(channel, payload); } catch (_) {}
}
function publish(patch) {
  state = Object.assign({}, state, patch);
  send('update:state', state);
}

function cmpVersion(a, b) {
  const pa = String(a || '0').split('.').map(Number);
  const pb = String(b || '0').split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}

const currentVersion = () => app.getVersion();

function init(browserWindow) {
  win = browserWindow;
  setTimeout(() => check(true), 8000);
  setInterval(() => check(true), 1000 * 60 * 60 * 4);
  return state;
}

async function check(silent) {
  publish({ status: 'checking', error: null });

  // Preferred path: packaged by electron-builder (has app-update.yml)
  if (autoUpdater && process.env.AEGIS_USE_ELECTRON_UPDATER === '1') {
    try {
      await autoUpdater.checkForUpdates();
      return state;
    } catch (e) {
      publish({ status: 'error', error: String(e.message || e) });
      return state;
    }
  }

  // Portable path: read update.json from GitHub
  try {
    if (GITHUB_OWNER === 'CHANGE_ME') {
      publish({ status: 'unconfigured' });
      return state;
    }
    const res = await fetch(MANIFEST_URL + '?t=' + Date.now(), { cache: 'no-store' });
    if (!res.ok) throw new Error('manifest HTTP ' + res.status);
    const m = await res.json();
    if (!m || !m.version) throw new Error('manifest missing version');

    if (cmpVersion(m.version, currentVersion()) <= 0) {
      publish({ status: 'current', version: currentVersion() });
      return state;
    }
    publish({ status: 'available', version: m.version, notes: m.notes || null, url: m.url || null });
    return state;
  } catch (e) {
    publish({ status: silent ? 'idle' : 'error', error: String(e.message || e) });
    return state;
  }
}

async function download() {
  if (!state.url) {
    publish({ status: 'error', error: 'No download URL in update manifest' });
    return;
  }
  publish({ status: 'downloading', percent: 0 });
  try {
    const res = await fetch(state.url, { cache: 'no-store' });
    if (!res.ok) throw new Error('download HTTP ' + res.status);
    const total = Number(res.headers.get('content-length') || 0);
    const chunks = [];
    let got = 0;
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      got += value.length;
      if (total) publish({ status: 'downloading', percent: Math.round((got / total) * 100) });
    }
    const buf = Buffer.concat(chunks.map((c) => Buffer.from(c)));
    const zipPath = path.join(os.tmpdir(), 'aegisfox-update-' + state.version + '.zip');
    fs.writeFileSync(zipPath, buf);
    publish({ status: 'ready', version: state.version, percent: 100, file: zipPath });
  } catch (e) {
    publish({ status: 'error', error: String(e.message || e) });
  }
}

// Extract the new zip over the app folder using the OS, then relaunch.
function installNow() {
  const zip = state.file;
  if (!zip || !fs.existsSync(zip)) {
    publish({ status: 'error', error: 'Update file missing' });
    return;
  }
  const appDir = path.dirname(process.execPath);
  const script = path.join(os.tmpdir(), 'aegisfox-apply.cmd');
  const ps =
    '@echo off\r\n' +
    'timeout /t 2 /nobreak >nul\r\n' +
    `powershell -NoProfile -Command "Expand-Archive -Force -Path '${zip}' -DestinationPath '${appDir}'"\r\n` +
    `start "" "${path.join(appDir, 'AegisFox.exe')}"\r\n` +
    'del "%~f0"\r\n';
  try {
    fs.writeFileSync(script, ps);
    spawn('cmd.exe', ['/c', script], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  } catch (e) {
    publish({ status: 'error', error: String(e.message || e) });
    return;
  }
  setTimeout(() => app.quit(), 300);
}

module.exports = { init, check, download, installNow, getState: () => state, cmpVersion, currentVersion };
