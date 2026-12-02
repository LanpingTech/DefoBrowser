const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('splitter', {
  start: side => ipcRenderer.send('workbench:splitter-start', side),
  move: side => ipcRenderer.send('workbench:splitter-move', side),
  end: side => ipcRenderer.send('workbench:splitter-end', side),
})