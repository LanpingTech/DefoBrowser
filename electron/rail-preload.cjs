const { contextBridge, ipcRenderer } = require('electron')

function listen(channel, callback) {
  const listener = (_event, payload) => callback(payload)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

contextBridge.exposeInMainWorld('workbench', {
  onTasks: callback => listen('workbench:tasks', callback),
  onResult: callback => listen('workbench:result', callback),
  onTrail: callback => listen('workbench:trail', callback),
  onStatus: callback => listen('workbench:status', callback),
  onHuman: callback => listen('workbench:human', callback),
  onHumanResolved: callback => listen('workbench:human-resolved', callback),
  onDshSessions: callback => listen('workbench:dsh-sessions', callback),
  onAgentAudit: callback => listen('workbench:agent-audit', callback),
  newDshSession: () => ipcRenderer.invoke('workbench:new-dsh-session'),
  switchDshSession: (id, title) => ipcRenderer.invoke('workbench:switch-dsh-session', id, title),
  archiveDshSession: id => ipcRenderer.invoke('workbench:archive-dsh-session', id),
  onConfirmDeleteSession: callback => listen('workbench:confirm-delete-session', callback),
  dshMenu: text => ipcRenderer.invoke('workbench:dsh-menu', text),
  dshMore: action => ipcRenderer.invoke('workbench:dsh-more', action),
  openModelSettings: () => ipcRenderer.invoke('workbench:model-settings'),
  about: () => ipcRenderer.invoke('workbench:about'),
  checkUpdate: () => ipcRenderer.invoke('workbench:check-update'),
  onUpdateProgress: callback => listen('workbench:update-progress', callback),
  installUpdate: payload => ipcRenderer.invoke('workbench:install-update', payload),
  switchTask: key => ipcRenderer.send('workbench:switch-task', key),
  newHumanTab: () => ipcRenderer.send('workbench:new-human-tab'),
  closeHumanTab: key => ipcRenderer.invoke('workbench:close-human-tab', key),
  loginProfiles: () => ipcRenderer.invoke('workbench:login-list'),
  addLoginProfile: payload => ipcRenderer.invoke('workbench:login-add', payload),
  updateLoginProfile: payload => ipcRenderer.invoke('workbench:login-update', payload),
  activateLoginProfile: (site, id) => ipcRenderer.invoke('workbench:login-activate', site, id),
  openLoginProfile: (site, id) => ipcRenderer.invoke('workbench:login-open', site, id),
  clearLoginProfile: (site, id) => ipcRenderer.invoke('workbench:login-clear', site, id),
  importChromeCookies: (site, id) => ipcRenderer.invoke('workbench:login-import-chrome', site, id),
  importAllChromeCookies: () => ipcRenderer.invoke('workbench:login-import-all'),
  removeLoginProfile: (site, id) => ipcRenderer.invoke('workbench:login-remove', site, id),
  agentAccess: () => ipcRenderer.invoke('workbench:agent-access'),
  toggleAgentAccess: () => ipcRenderer.invoke('workbench:agent-toggle'),
  installAgentSkill: () => ipcRenderer.invoke('workbench:agent-install-skill'),
  copyAgentMcp: () => ipcRenderer.invoke('workbench:agent-copy-mcp'),
  dismissTask: key => ipcRenderer.invoke('workbench:dismiss-task', key),
  switchTaskTab: (key, viewId) => ipcRenderer.invoke('workbench:switch-task-tab', key, viewId),
  promoteTask: key => ipcRenderer.invoke('workbench:promote-task', key),
  stopTask: key => ipcRenderer.invoke('workbench:stop-task', key),
  clearResult: () => ipcRenderer.invoke('workbench:clear-result'),
  takeover: key => ipcRenderer.send('workbench:takeover', key),
  humanDone: id => ipcRenderer.send('workbench:human-done', id),
  exportResult: format => ipcRenderer.invoke('workbench:export-result', format),
  openRailDevTools: () => ipcRenderer.send('workbench:rail-devtools'),
})