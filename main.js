const { app, BrowserWindow, nativeTheme, ipcMain, dialog, shell } = require('electron')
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

// 解析游戏根目录
function resolveBase(gameDir) {
  return gameDir || path.join(app.getPath('appData'), '.minecraft')
}

// 打开游戏内文件夹
ipcMain.handle('folder:open', (_, { gameDir, folder }) => {
  const base = resolveBase(gameDir)
  const target = path.join(base, folder)
  if (!fs.existsSync(target)) fs.mkdirSync(target, { recursive: true })
  shell.openPath(target)
  return target
})

// 读取本地 mods 列表
ipcMain.handle('mods:list', (_, gameDir) => {
  const base = resolveBase(gameDir)
  const modsDir = path.join(base, 'mods')
  if (!fs.existsSync(modsDir)) return { mods: [], modsDir }

  let files = []
  try {
    files = fs.readdirSync(modsDir, { withFileTypes: true })
  } catch {
    return { mods: [], modsDir }
  }

  const mods = files
    .filter(f => f.isFile() && /\.(jar|zip)$/i.test(f.name))
    .map(f => {
      const full = path.join(modsDir, f.name)
      let size = 0
      try { size = fs.statSync(full).size } catch { /* 忽略 */ }
      return { name: f.name, size, path: full }
    })
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))

  return { mods, modsDir }
})

// 组装启动参数（内存 + JVM）
ipcMain.handle('launch:buildArgs', (_, cfg) => {
  const maxMem = Number(cfg.maxMem) || 4096
  const jvmExtra = (cfg.jvmArgs || '').trim()
  const jvmArgs = [
    `-Xmx${maxMem}M`,
    `-Xms${Math.min(maxMem, 1024)}M`
  ]
  if (jvmExtra) jvmArgs.push(...jvmExtra.split(/\s+/).filter(Boolean))
  return { jvmArgs, maxMem }
})

// 外部链接在默认浏览器打开
ipcMain.handle('shell:openExternal', (_, url) => {
  return shell.openExternal(url)
})

// 检测本地 Java
ipcMain.handle('java:detect', async () => {
  const { execFile } = require('child_process')
  const candidates = []
  const envJava = process.env.JAVA_HOME
  if (envJava) candidates.push(path.join(envJava, 'bin', 'java.exe'))
  candidates.push('java')

  for (const cmd of candidates) {
    try {
      const version = await new Promise((resolve, reject) => {
        execFile(cmd, ['-version'], { windowsHide: true }, (err, _stdout, stderr) => {
          if (err) return reject(err)
          const m = /version "([^"]+)"/.exec(stderr || '')
          resolve(m ? m[1] : 'unknown')
        })
      })
      return { found: true, command: cmd, version }
    } catch {
      // 尝试下一个候选
    }
  }
  return { found: false, command: null, version: null }
})

// 读取选定版本的启动元数据
ipcMain.handle('version:meta', (_, { gameDir, versionId }) => {
  const base = resolveBase(gameDir)
  const jsonFile = path.join(base, 'versions', versionId, versionId + '.json')
  if (!fs.existsSync(jsonFile)) return null
  try {
    const meta = JSON.parse(fs.readFileSync(jsonFile, 'utf8'))
    return {
      mainClass: meta.mainClass || null,
      inheritsFrom: meta.inheritsFrom || null,
      jar: meta.jar || versionId,
      assets: meta.assets || null,
      libraries: (meta.libraries || []).map(l => ({ name: l.name }))
    }
  } catch {
    return null
  }
})

// Modrinth 模组搜索代理
ipcMain.handle('modrinth:search', async (_, { query, gameVersion, loader, limit }) => {
  const params = new URLSearchParams()
  params.set('query', query || '')
  params.set('limit', String(limit || 20))
  params.set('facets', JSON.stringify([
    [`project_type:mod`],
    ...(gameVersion ? [[`versions:${gameVersion}`]] : []),
    ...(loader ? [[`categories:${loader.toLowerCase()}`]] : [])
  ]))
  const url = `https://api.modrinth.com/v2/search?${params.toString()}`
  const resp = await fetch(url, {
    headers: { 'User-Agent': 'AElerLauncher/1.0 (local launcher)' }
  })
  if (!resp.ok) throw new Error('Modrinth 请求失败：' + resp.status)
  const data = await resp.json()
  return (data.hits || []).map(h => ({
    slug: h.slug,
    title: h.title,
    author: h.author,
    description: h.description,
    downloads: h.downloads,
    iconUrl: h.icon_url,
    categories: h.categories,
    versions: h.versions
  }))
})
