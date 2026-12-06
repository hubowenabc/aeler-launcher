const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('themeAPI', {
  set: (m) => ipcRenderer.invoke('theme:set', m),
  get: () => ipcRenderer.invoke('theme:get')
})
