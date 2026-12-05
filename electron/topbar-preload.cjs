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
  onTabs: callback => listen('workbench:topbar-tabs', callback),
  navigate: url => ipcRenderer.invoke('workbench:address-navigate', url),
  askAi: value => ipcRenderer.invoke('workbench:ask-ai', value),
  command: value => ipcRenderer.invoke('workbench:topbar-command', value),
  mention: () => ipcRenderer.invoke('workbench:topbar-mention'),
  openContextPanel: (mode) => ipcRenderer.invoke('workbench:open-context-panel', mode),
  tabMenu: key => ipcRenderer.send('workbench:tab-menu', key),
  verifyCitations: () => ipcRenderer.invoke('workbench:verify-citations'),
  onToast: callback => listen('workbench:topbar-toast', callback),
  back: () => ipcRenderer.send('workbench:address-back'),
  forward: () => ipcRenderer.send('workbench:address-forward'),
  reload: () => ipcRenderer.send('workbench:address-reload'),
  stop: () => ipcRenderer.send('workbench:address-stop'),
  minimize: () => ipcRenderer.send('workbench:window-minimize'),
  toggleMaximize: () => ipcRenderer.send('workbench:window-toggle-maximize'),
  close: () => ipcRenderer.send('workbench:window-close'),
  renameSession: (id, title) => ipcRenderer.invoke('workbench:rename-session', id, title),
  copySessionId: id => ipcRenderer.invoke('workbench:topbar-session-copy', id),
  sessions: () => ipcRenderer.invoke('workbench:topbar-sessions'),
  onSessions: callback => listen('workbench:dsh-sessions', callback),
  dshViewState: () => ipcRenderer.invoke('workbench:dsh-view-state'),
  onDshViewState: callback => listen('workbench:dsh-view-state', callback),
  toggleDshView: () => ipcRenderer.invoke('workbench:dsh-view-toggle'),
  newSession: () => ipcRenderer.invoke('workbench:topbar-session-new'),
  switchSession: (id, title) => ipcRenderer.invoke('workbench:topbar-session-switch', id, title),
  deleteSession: (id, title) => ipcRenderer.invoke('workbench:topbar-session-delete', id, title),
  switchTab: key => ipcRenderer.send('workbench:topbar-tab-switch', key),
  newTab: () => ipcRenderer.send('workbench:topbar-tab-new'),
  closeTab: key => ipcRenderer.send('workbench:topbar-tab-close', key),
  toggleRail: () => ipcRenderer.invoke('workbench:rail-toggle'),
})