const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('aegis', {
  newTab: (url) => ipcRenderer.invoke('tab:new', url),
  closeTab: (id) => ipcRenderer.invoke('tab:close', id),
  activateTab: (id) => ipcRenderer.invoke('tab:activate', id),
  navigate: (url) => ipcRenderer.invoke('tab:navigate', url),
  back: () => ipcRenderer.invoke('tab:back'),
  forward: () => ipcRenderer.invoke('tab:forward'),
  reload: () => ipcRenderer.invoke('tab:reload'),
  stop: () => ipcRenderer.invoke('tab:stop'),
  setPageVisible: (v) => ipcRenderer.invoke('page:setVisible', v),

  search: (q, tab) => ipcRenderer.invoke('serp:search', { q, tab }),
  kg: (q) => ipcRenderer.invoke('serp:kg', q),
  suggest: (q) => ipcRenderer.invoke('serp:suggest', q),
  info: () => ipcRenderer.invoke('app:info'),

  checkUpdates: () => ipcRenderer.invoke('update:check'),
  downloadUpdate: () => ipcRenderer.invoke('update:download'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  onUpdateState: (cb) => ipcRenderer.on('update:state', (_e, d) => cb(d)),

  onTabs: (cb) => ipcRenderer.on('tabs:update', (_e, d) => cb(d)),
  onPageState: (cb) => ipcRenderer.on('page:state', (_e, d) => cb(d)),
  onPageError: (cb) => ipcRenderer.on('page:error', (_e, d) => cb(d)),
});
