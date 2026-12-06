const { app, BrowserWindow, nativeTheme, ipcMain } = require('electron')
const path = require('path')
const fs = require('fs')

const configPath = path.join(app.getPath('userData'), 'config.json')

function loadConfig() {
  try {
    return JSON.parse(fs.readFileSync(configPath, 'utf8'))
  } catch {
    return { theme: 'system', username: 'Player', versions: [] }
  }
}

function saveConfig(cfg) {
  fs.writeFileSync(configPath, JSON.stringify(cfg, null, 2))
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1050,
    height: 650,
    minWidth: 850,
    minHeight: 520,
    title: 'AEler Launcher',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js')
    }
  })
  const cfg = loadConfig()
  nativeTheme.themeSource = cfg.theme
  win.loadFile('index.html')
}

app.whenReady().then(createWindow)

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

ipcMain.handle('theme:set', (_, mode) => {
  nativeTheme.themeSource = mode
  const cfg = loadConfig()
  cfg.theme = mode
  saveConfig(cfg)
  return mode
})

ipcMain.handle('theme:get', () => nativeTheme.themeSource)

ipcMain.handle('config:get', () => loadConfig())

ipcMain.handle('config:save', (_, patch) => {
  const cfg = Object.assign(loadConfig(), patch)
  saveConfig(cfg)
  return cfg
})
