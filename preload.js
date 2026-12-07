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
  },
  folder: {
    open: (payload) => ipcRenderer.invoke('folder:open', payload)
  },
  mods: {
    list: (gameDir) => ipcRenderer.invoke('mods:list', gameDir)
  },
  launch: {
    buildArgs: (cfg) => ipcRenderer.invoke('launch:buildArgs', cfg),
    classpath: (payload) => ipcRenderer.invoke('launch:classpath', payload),
    start: (payload) => ipcRenderer.invoke('launch:start', payload),
    onLog: (cb) => ipcRenderer.on('game:log', (_, data) => cb(data))
  },
  modrinth: {
    search: (payload) => ipcRenderer.invoke('modrinth:search', payload),
    versions: (slug) => ipcRenderer.invoke('modrinth:versions', slug),
    download: (payload) => ipcRenderer.invoke('modrinth:download', payload)
  },
  shell: {
    openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url)
  },
  java: {
    detect: () => ipcRenderer.invoke('java:detect')
  },
  version: {
    meta: (payload) => ipcRenderer.invoke('version:meta', payload),
    download: (payload) => ipcRenderer.invoke('version:download', payload),
    complete: (payload) => ipcRenderer.invoke('version:complete', payload),
    onCompleteLog: (cb) => ipcRenderer.on('complete:log', (_, data) => cb(data))
  },
  manifest: {
    list: () => ipcRenderer.invoke('manifest:list')
  }
})
