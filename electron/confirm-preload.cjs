const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('confirmDialog', {
  onShow: (callback) => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('workbench:right-confirm-show', listener)
    return () => ipcRenderer.removeListener('workbench:right-confirm-show', listener)
  },
  reply: (id, accepted) => ipcRenderer.send('workbench:right-confirm-reply', id, accepted),
})