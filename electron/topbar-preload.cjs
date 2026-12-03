const { contextBridge, ipcRenderer } = require('electron')

function listen(channel, callback) {
  const listener = (_event, payload) => callback(payload)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

contextBridge.exposeInMainWorld('topbar', {
  onState: callback => listen('workbench:address-state', callback),
  onMetrics: callback => listen('workbench:topbar-metrics', callback),
  metrics: () => ipcRenderer.invoke('workbench:topbar-metrics'),
  tabs: () => ipcRenderer.invoke('workbench:topbar-tabs'),
  onWindowState: callback => listen('workbench:window-state', callback),
  onSession: callback => listen('workbench:session-state', callback),
  onTabs: callback => listen('workbench:topbar-tabs', callback),
  onRenameStart: callback => listen('workbench:session-rename-start', callback),
  navigate: url => ipcRenderer.invoke('workbench:address-navigate', url),
  askAi: value => ipcRenderer.invoke('workbench:ask-ai', value),
  citePage: () => ipcRenderer.invoke('workbench:cite-page'),
  back: () => ipcRenderer.send('workbench:address-back'),
  forward: () => ipcRenderer.send('workbench:address-forward'),
  reload: () => ipcRenderer.send('workbench:address-reload'),
  stop: () => ipcRenderer.send('workbench:address-stop'),
  minimize: () => ipcRenderer.send('workbench:window-minimize'),
  toggleMaximize: () => ipcRenderer.send('workbench:window-toggle-maximize'),
  close: () => ipcRenderer.send('workbench:window-close'),
  renameSession: (id, title) => ipcRenderer.invoke('workbench:rename-session', id, title),
  sessionMenu: (id, title) => ipcRenderer.send('workbench:session-menu', id, title),
  sessions: () => ipcRenderer.invoke('workbench:topbar-sessions'),
  onSessions: callback => listen('workbench:dsh-sessions', callback),
  newSession: () => ipcRenderer.invoke('workbench:topbar-session-new'),
  switchSession: (id, title) => ipcRenderer.invoke('workbench:topbar-session-switch', id, title),
  deleteSession: (id, title) => ipcRenderer.invoke('workbench:topbar-session-delete', id, title),
  switchTab: key => ipcRenderer.send('workbench:topbar-tab-switch', key),
  newTab: () => ipcRenderer.send('workbench:topbar-tab-new'),
  closeTab: key => ipcRenderer.send('workbench:topbar-tab-close', key),
})