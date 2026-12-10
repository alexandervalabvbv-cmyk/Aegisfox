// AegisFox 2.1 - main process
// Sites render in <webview> tags inside the UI page, so they are laid out by CSS
// (no manual bounds math, no z-order bugs).
const { app, BrowserWindow, ipcMain, session, shell } = require('electron');
const path = require('path');
const serp = require('./serp');
const updater = require('./updater');

const BLOCK = [
  '*://*.doubleclick.net/*', '*://*.googlesyndication.com/*', '*://*.google-analytics.com/*',
  '*://*.googletagmanager.com/*', '*://*.facebook.net/*', '*://*.adnxs.com/*',
  '*://*.criteo.com/*', '*://*.taboola.com/*', '*://*.outbrain.com/*',
  '*://*.hotjar.com/*', '*://*.scorecardresearch.com/*', '*://*.amazon-adsystem.com/*',
];


const fs = require('fs');
const LOG = path.join(app.getPath('userData'), 'aegisfox.log');
function log() {
  try {
    fs.appendFileSync(LOG, '[' + new Date().toISOString() + '] ' + Array.from(arguments).join(' ') + '\n');
  } catch (_) {}
}
process.on('uncaughtException', (e) => {
  log('UNCAUGHT', e && e.stack ? e.stack.split('\n').slice(0, 4).join(' | ') : String(e));
  try { require('electron').dialog.showErrorBox('AegisFox error', String(e && e.message || e)); } catch (_) {}
});

let win = null;

function createWindow() {
  win = new BrowserWindow({
    width: 1380,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#0f0f14',
    title: 'AegisFox',
    show: false,
    autoHideMenuBar: true,
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: false,
      nodeIntegration: false,
      webviewTag: true, // enables <webview> for real site rendering
    },
  });

  win.setMenuBarVisibility(false);

  // surface renderer errors in the log instead of silently failing
  win.webContents.on('console-message', (_e, level, message, line, sourceId) => {
    if (level >= 2) log('RENDERER', message, '(', String(sourceId || '').split('/').pop(), ':' + line + ')');
  });
  win.webContents.on('did-fail-load', (_e, code, desc) => log('UI FAILED TO LOAD', code, desc));
  win.webContents.on('render-process-gone', (_e, d) => log('RENDERER GONE', JSON.stringify(d)));

  log('--- AegisFox start, version', app.getVersion(), '---');
  win.loadFile(path.join(__dirname, 'ui', 'index.html'));

  win.once('ready-to-show', () => {
    win.show();
    try { updater.init(win); } catch (_) {}
  });

  // Log/lock down any webview the UI creates
  win.webContents.on('will-attach-webview', (event, webPreferences, params) => {
    delete webPreferences.preload;
    webPreferences.nodeIntegration = false;
    webPreferences.contextIsolation = true;
    log('webview attach:', params.src);
  });
  win.webContents.on('did-attach-webview', (_e, contents) => {
    log('webview attached');
    contents.on('did-fail-load', (_ev, code, desc, url) => log('WEBVIEW FAIL', code, desc, String(url || '').slice(0, 80)));
    contents.on('render-process-gone', (_ev, d) => log('WEBVIEW GONE', JSON.stringify(d)));
  });

  win.on('closed', () => { win = null; });

  // ---- session hardening + ad blocking ----
  try {
    const s = session.defaultSession;
    s.webRequest.onBeforeRequest({ urls: BLOCK }, (d, cb) => cb({ cancel: true }));
    s.setUserAgent(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
    );
    // Videos must be allowed to play with sound after a user gesture only.
    s.setPermissionRequestHandler((wc, permission, cb) => {
      cb(['fullscreen', 'clipboard-sanitized-write', 'media'].includes(permission));
    });
  } catch (_) {}
}

// ---------- IPC ----------
ipcMain.handle('serp:search', (_e, { q, tab }) => serp.search(q, tab));
ipcMain.handle('serp:kg', (_e, q) => serp.kg(q));
ipcMain.handle('serp:suggest', (_e, q) => serp.suggest(q));
ipcMain.handle('app:info', () => ({
  version: app.getVersion(),
  electron: process.versions.electron,
  chrome: process.versions.chrome,
}));
ipcMain.handle('update:check', () => updater.check(false));
ipcMain.handle('update:download', () => updater.download());
ipcMain.handle('update:install', () => { updater.installNow(); return true; });
ipcMain.handle('open:external', (_e, url) => { if (/^https?:/.test(url)) shell.openExternal(url); return true; });

app.whenReady().then(createWindow);
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
