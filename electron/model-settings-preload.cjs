const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('modelSettings', {
  load: () => ipcRenderer.invoke('workbench:model-settings-load'),
  save: (payload) => ipcRenderer.invoke('workbench:model-settings-save', payload),
  remove: (route) => ipcRenderer.invoke('workbench:model-settings-delete', route),
  presets: (payload) => ipcRenderer.invoke('workbench:model-presets', payload || {}),
  applyPreset: (payload) => ipcRenderer.invoke('workbench:model-preset-apply', payload),
  testConnection: (payload) => ipcRenderer.invoke('workbench:model-test', payload),
  close: () => ipcRenderer.send('workbench:model-settings-close'),
})
