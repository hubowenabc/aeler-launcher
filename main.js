const { app, BrowserWindow, nativeTheme, ipcMain, dialog, shell } = require('electron')
const path = require('path')
const fs = require('fs')
const { resolveVersionChain, mavenToPath } = require('./lib-launcher')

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
  const iconPath = path.join(__dirname, 'assets', 'icons', 'AEler.png')
  const win = new BrowserWindow({
    width: 1050,
    height: 650,
    minWidth: 850,
    minHeight: 520,
    title: 'AEler Launcher',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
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

// 收集候选 Java 路径：JAVA_HOME、PATH、常见安装目录扫描
function findJavaCandidates() {
  const list = []
  const envHome = process.env.JAVA_HOME
  if (envHome) list.push(path.join(envHome, 'bin', 'java.exe'))
  list.push('java')

  const roots = [
    process.env.ProgramFiles,
    process.env['ProgramFiles(x86)'],
    process.env.LOCALAPPDATA
  ].filter(Boolean)
  const vendors = ['Java', 'Eclipse Adoptium', 'Microsoft', 'Zulu', 'Amazon Corretto', 'BellSoft', 'Gradle']

  for (const root of roots) {
    for (const vendor of vendors) {
      const base = path.join(root, vendor)
      if (!fs.existsSync(base)) continue
      let entries = []
      try { entries = fs.readdirSync(base, { withFileTypes: true }) } catch { continue }
      for (const entry of entries) {
        if (entry.isDirectory()) {
          list.push(path.join(base, entry.name, 'bin', 'java.exe'))
        }
      }
    }
  }
  return [...new Set(list)]
}

// 探测可用 Java（依次试候选路径）
async function detectJava() {
  const { execFile } = require('child_process')
  for (const cmd of findJavaCandidates()) {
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
      // 试下一个候选
    }
  }
  return { found: false, command: null, version: null }
}

// 检测本地 Java
ipcMain.handle('java:detect', async () => {
  return detectJava()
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

// 组装 classpath（游戏目录下的 libraries + 版本 jar）
ipcMain.handle('launch:classpath', (_, { gameDir, versionId }) => {
  const base = resolveBase(gameDir)
  const meta = resolveVersionChain(base, versionId)
  if (!meta.mainClass) return { ok: false, reason: '未找到主类' }

  const libsDir = path.join(base, 'libraries')
  const classpath = []
  const missing = []

  for (const lib of meta.libraries) {
    const rel = mavenToPath(lib.name)
    const full = path.join(libsDir, rel)
    if (fs.existsSync(full)) {
      classpath.push(full)
    } else {
      missing.push(lib.name)
    }
  }

  const versionJar = path.join(base, 'versions', versionId, versionId + '.jar')
  if (fs.existsSync(versionJar)) classpath.push(versionJar)

  return {
    ok: missing.length === 0,
    mainClass: meta.mainClass,
    assets: meta.assets,
    classpath,
    missing,
    libraries: meta.libraries.map(l => l.name),
    chain: meta.chain
  }
})

// 确保目录存在
function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
}

// 下载单个文件（带简单重试）
async function downloadFile(url, dest, retries = 2) {
  ensureDir(path.dirname(dest))
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const resp = await fetch(url)
      if (!resp.ok) throw new Error('HTTP ' + resp.status)
      const buf = Buffer.from(await resp.arrayBuffer())
      fs.writeFileSync(dest, buf)
      return true
    } catch (e) {
      if (attempt === retries) throw e
    }
  }
  return false
}

// 补全缺失的依赖库（按 Maven 仓库默认路径尝试 Mojang 仓库）
ipcMain.handle('launch:resolveLibraries', async (_, { gameDir, versionId }) => {
  const base = resolveBase(gameDir)
  const meta = resolveVersionChain(base, versionId)
  const libsDir = path.join(base, 'libraries')
  const missing = []

  for (const lib of meta.libraries) {
    const rel = mavenToPath(lib.name)
    const full = path.join(libsDir, rel)
    if (fs.existsSync(full)) continue
    const mavenPath = rel.split(path.sep).join('/')
    const url = 'https://libraries.minecraft.net/' + mavenPath
    try {
      await downloadFile(url, full)
    } catch {
      missing.push(lib.name)
    }
  }

  return { missing, total: meta.libraries.length }
})

// 游戏子进程引用，便于后续停止
let gameProcess = null

// 拉起游戏进程（框架：参数已拼装，依赖与资产齐全后可直接运行）
ipcMain.handle('launch:start', async (_, payload) => {
  const { gameDir, versionId, username, maxMem, jvmArgs } = payload
  const base = resolveBase(gameDir)

  const java = await detectJava()

  if (!java.found) return { ok: false, reason: '未检测到 Java' }
  const javaCmd = java.command

  const meta = resolveVersionChain(base, versionId)
  const libsDir = path.join(base, 'libraries')
  const classpath = []
  for (const lib of meta.libraries) {
    const full = path.join(libsDir, mavenToPath(lib.name))
    if (fs.existsSync(full)) classpath.push(full)
  }
  const versionJar = path.join(base, 'versions', versionId, versionId + '.jar')
  if (fs.existsSync(versionJar)) classpath.push(versionJar)

  const args = [
    `-Xmx${maxMem}M`,
    `-Xms${Math.min(maxMem, 1024)}M`,
    ...(jvmArgs || '').split(/\s+/).filter(Boolean),
    '-cp', classpath.join(path.delimiter),
    meta.mainClass,
    '--username', username,
    '--gameDir', base,
    '--version', versionId,
    '--assetsDir', path.join(base, 'assets'),
    '--assetIndex', meta.assets || 'legacy'
  ]

  const { spawn } = require('child_process')
  gameProcess = spawn(javaCmd, args, { cwd: base, windowsHide: true })

  gameProcess.stdout.on('data', (d) => {
    winSendLog(String(d), 'info')
  })
  gameProcess.stderr.on('data', (d) => {
    winSendLog(String(d), 'warn')
  })
  gameProcess.on('close', (code) => {
    winSendLog(`游戏进程退出，代码 ${code}`, code === 0 ? 'info' : 'error')
    gameProcess = null
  })

  return { ok: true, pid: gameProcess.pid, command: javaCmd, args }
})

function winSendLog(text, level) {
  const win = BrowserWindow.getFocusedWindow()
  if (win) win.webContents.send('game:log', { text, level })
}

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

// 取某模组的版本列表（含游戏版本、加载器、文件下载地址）
ipcMain.handle('modrinth:versions', async (_, slug) => {
  if (!slug) throw new Error('缺少模组标识')
  const resp = await fetch(`https://api.modrinth.com/v2/project/${encodeURIComponent(slug)}/version`, {
    headers: { 'User-Agent': 'AElerLauncher/1.0 (local launcher)' }
  })
  if (!resp.ok) throw new Error('版本列表请求失败：' + resp.status)
  const list = await resp.json()
  return (list || []).map(v => ({
    id: v.id,
    versionNumber: v.version_number,
    gameVersions: v.game_versions || [],
    loaders: v.loaders || [],
    date: v.date_published || null,
    files: (v.files || []).map(f => ({
      url: f.url,
      filename: f.filename,
      primary: !!f.primary
    }))
  }))
})

// 下载模组文件到本地 mods 目录
ipcMain.handle('modrinth:download', async (_, { gameDir, url, filename }) => {
  const base = resolveBase(gameDir)
  const modsDir = path.join(base, 'mods')
  ensureDir(modsDir)
  const safeName = (filename || 'mod.jar').replace(/[\\/:*?"<>|]/g, '_')
  const dest = path.join(modsDir, safeName)
  await downloadFile(url, dest, 3)
  return { path: dest, filename: safeName }
})

// Mojang 官方版本清单（稳定版 / 快照 / 旧版本）
// 愚人节（April Fools）历史版本白名单 + 关键词兜底
const APRIL_FOOLS_IDS = new Set([
  '15w14a', '1.RV-Pre1', '3D Shareware v1.34',
  '20w14infinite', '22w13oneblockatatime', '23w13a_or_b',
  '24w14potato', '25w14craftmine', '2.0'
])
const APRIL_FOOLS_RE = /infinite|potato|craftmine|shareware|oneblock|or_b|1\.RV|15w14a/i

function classifyVersion(v) {
  if (v.type === 'release') return 'release'
  if (v.type === 'old_beta' || v.type === 'old_alpha') return 'old'
  if (APRIL_FOOLS_IDS.has(v.id) || APRIL_FOOLS_RE.test(v.id)) return 'april'
  return 'snapshot'
}

ipcMain.handle('manifest:list', async () => {
  const resp = await fetch('https://launchermeta.mojang.com/mc/game/version_manifest_v2.json', {
    headers: { 'User-Agent': 'AElerLauncher/1.0 (local launcher)' }
  })
  if (!resp.ok) throw new Error('版本清单请求失败：' + resp.status)
  const data = await resp.json()
  const versions = (data.versions || []).map(v => ({
    id: v.id,
    type: v.type,
    category: classifyVersion(v),
    releaseTime: v.releaseTime,
    time: v.time,
    url: v.url,
    name: v.id
  }))
  return { latest: data.latest || {}, versions }
})

// 下载指定版本的元数据 json 到本地 versions 目录（jar / 资产在后续迭代补全）
ipcMain.handle('version:download', async (_, { gameDir, versionId, manifestUrl }) => {
  const base = resolveBase(gameDir)
  const versionsDir = path.join(base, 'versions', versionId)
  ensureDir(versionsDir)
  const jsonDest = path.join(versionsDir, versionId + '.json')
  if (!fs.existsSync(jsonDest)) {
    if (!manifestUrl) throw new Error('缺少版本元数据地址')
    await downloadFile(manifestUrl, jsonDest, 3)
  }
  return { ok: true, path: jsonDest, versionId }
})
