const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('contextPanel', {
  onInit: (callback) => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('defo:context-panel-init', listener)
    return () => ipcRenderer.removeListener('defo:context-panel-init', listener)
  },
  searchHistory: (query) => ipcRenderer.invoke('defo:context-history-search', String(query ?? '')),
  submitPages: (ids) => ipcRenderer.invoke('defo:context-pages-submit', Array.isArray(ids) ? ids : []),
  submitHistory: (ids, query) => ipcRenderer.invoke('defo:context-history-submit', Array.isArray(ids) ? ids : [], String(query ?? '')),
  openHistory: (id) => ipcRenderer.invoke('defo:context-history-open', String(id ?? '')),
  close: () => ipcRenderer.send('defo:context-panel-close'),
})