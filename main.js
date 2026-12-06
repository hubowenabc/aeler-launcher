const { app, BrowserWindow, nativeTheme, ipcMain, dialog } = require('electron')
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

// 主题
ipcMain.handle('theme:set', (_, mode) => {
  nativeTheme.themeSource = mode
  const cfg = loadConfig()
  cfg.theme = mode
  saveConfig(cfg)
  return mode
})

ipcMain.handle('theme:get', () => nativeTheme.themeSource)

// 配置读写
ipcMain.handle('config:get', () => loadConfig())

ipcMain.handle('config:save', (_, patch) => {
  const cfg = Object.assign(loadConfig(), patch)
  saveConfig(cfg)
  return cfg
})

// 选择游戏目录
ipcMain.handle('dialog:pickFolder', async () => {
  const win = BrowserWindow.getFocusedWindow()
  const result = await dialog.showOpenDialog(win, {
    title: '选择游戏目录（.minecraft）',
    properties: ['openDirectory']
  })
  if (result.canceled || result.filePaths.length === 0) return null
  return result.filePaths[0]
})

// 读取本地版本列表
ipcMain.handle('versions:scan', (_, gameDir) => {
  const base = gameDir || path.join(app.getPath('appData'), '.minecraft')
  const versionsDir = path.join(base, 'versions')
  const list = []

  if (!fs.existsSync(versionsDir)) {
    return { base, versions: [], missing: true }
  }

  let entries = []
  try {
    entries = fs.readdirSync(versionsDir, { withFileTypes: true })
  } catch {
    return { base, versions: [], missing: true }
  }

  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const folder = entry.name
    const jsonFile = path.join(versionsDir, folder, folder + '.json')
    let loader = '原版'
    let type = 'vanilla'
    let mcVersion = folder

    if (fs.existsSync(jsonFile)) {
      try {
        const meta = JSON.parse(fs.readFileSync(jsonFile, 'utf8'))
        mcVersion = meta.inheritsFrom || meta.id || folder
        const id = (meta.id || folder).toLowerCase()
        if (id.includes('forge') || meta.modLoader === 'forge') {
          loader = 'Forge'; type = 'forge'
        } else if (id.includes('fabric') || meta.modLoader === 'fabric') {
          loader = 'Fabric'; type = 'fabric'
        } else if (id.includes('quilt')) {
          loader = 'Quilt'; type = 'quilt'
        } else if (id.includes('neoforge')) {
          loader = 'NeoForge'; type = 'neoforge'
        }
      } catch {
        // 解析失败则按文件夹名兜底
      }
    }
    list.push({ id: folder, name: mcVersion, loader, type, path: jsonFile })
  }

  list.sort((a, b) => b.name.localeCompare(a.name, undefined, { numeric: true }))
  return { base, versions: list, missing: false }
})
