const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('modelSettings', {
  load: () => ipcRenderer.invoke('workbench:model-settings-load'),
  save: (payload) => ipcRenderer.invoke('workbench:model-settings-save', payload),
  remove: (route) => ipcRenderer.invoke('workbench:model-settings-delete', route),
  close: () => ipcRenderer.send('workbench:model-settings-close'),
})