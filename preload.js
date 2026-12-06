const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('api', {
  theme: {
    set: (mode) => ipcRenderer.invoke('theme:set', mode),
    get: () => ipcRenderer.invoke('theme:get')
  },
  config: {
    get: () => ipcRenderer.invoke('config:get'),
    save: (patch) => ipcRenderer.invoke('config:save', patch)
  },
  versions: {
    scan: (gameDir) => ipcRenderer.invoke('versions:scan', gameDir)
  },
  dialog: {
    pickFolder: () => ipcRenderer.invoke('dialog:pickFolder')
  }
})
