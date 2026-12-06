const { contextBridge, ipcRenderer } = require('electron')

function listen(channel, callback) {
  const listener = (_event, payload) => callback(payload)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

contextBridge.exposeInMainWorld('findBar', {
  onUpdate: callback => listen('workbench:find-update', callback),
  onFocus: callback => listen('workbench:find-focus', callback),
  query: value => ipcRenderer.send('workbench:find-query', value),
  next: forward => ipcRenderer.send('workbench:find-next', forward === true),
  close: () => ipcRenderer.send('workbench:find-close'),
})