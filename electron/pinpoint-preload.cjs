const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('pinpoint', {
  onShow: (callback) => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('workbench:pinpoint-show', listener)
    return () => ipcRenderer.removeListener('workbench:pinpoint-show', listener)
  },
  reply: (id, response) => ipcRenderer.send('workbench:pinpoint-reply', id, response),
})