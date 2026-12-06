// ===== 全局状态 =====
const state = {
  page: 'game',
  theme: 'system',
  username: 'Player',
  savedNames: [],
  selectedVersion: null,
  gameDir: '',
  maxMem: 4096,
  jvmArgs: '',
  versions: [],
  scanning: false,
  logs: []
}

const mainEl = document.getElementById('mainContent')
const toolbarEl = document.getElementById('rightToolbar')
const navBtns = document.querySelectorAll('.nav-btn')

// ===== 初始化 =====
async function init() {
  const cfg = await window.api.config.get()
  state.theme = cfg.theme || 'system'
  state.username = cfg.username || 'Player'
  state.savedNames = Array.isArray(cfg.savedNames) ? cfg.savedNames : []
  state.gameDir = cfg.gameDir || ''
  state.maxMem = cfg.maxMem || 4096
  state.jvmArgs = cfg.jvmArgs || ''
  applyTheme(state.theme)
  switchPage('game')
  await scanVersions()
}

async function scanVersions() {
  if (state.scanning) return
  state.scanning = true
  const res = await window.api.versions.scan(state.gameDir)
  state.versions = res.versions || []
  state.scanning = false
  if (state.page === 'game') renderGamePage()
  if (state.versions.length === 0) {
    addLog('未在目录发现游戏版本：' + res.base, 'warn')
  } else {
    addLog('已读取 ' + state.versions.length + ' 个本地版本', 'info')
  }
}

function applyTheme(mode) {
  state.theme = mode
  document.body.dataset.theme = mode
}

async function saveConfig(patch) {
  await window.api.config.save(patch)
}

// ===== 日志 =====
function addLog(text, level = 'info') {
  state.logs.push({ text, level, time: new Date().toLocaleTimeString() })
  renderLog()
}

function renderLog() {
  const box = document.getElementById('logBox')
  if (!box) return
  box.innerHTML = state.logs.map(l =>
    `<div class="log-line ${l.level}">[${l.time}] ${escapeHtml(l.text)}</div>`
  ).join('')
  box.scrollTop = box.scrollHeight
}

function clearLog() {
  state.logs = []
  renderLog()
}

function escapeHtml(s) {
  return String(s).replace(/[&<>'"]/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]))
}

// ===== 页面切换 =====
function switchPage(name) {
  state.page = name
  navBtns.forEach(b => b.classList.toggle('active', b.dataset.page === name))
  renderPage()
}

function renderPage() {
  const renderers = {
    game: renderGamePage,
    user: renderUserPage,
    about: renderAboutPage,
    settings: renderSettingsPage,
    easter: renderEasterPage,
    mods: renderModsPage,
    hall: renderHallPage
  }
  renderers[state.page]()
}

// ----- 1. 启动游戏 -----
function renderGamePage() {
  const ver = state.versions.find(v => v.id === state.selectedVersion)
  mainEl.innerHTML = `
    <div class="section-title">启动游戏</div>
    <div class="row">
      <span class="empty-hint">当前版本：${ver ? ver.name + ' · ' + ver.loader : '未选择'}</span>
      <span class="spacer"></span>
      <button class="btn" id="refreshBtn">刷新版本</button>
      <button class="btn" id="clearLogBtn">清空日志</button>
      <button class="btn btn-primary" id="startBtn">启动游戏</button>
    </div>
    <div class="log-box" id="logBox"></div>
  `
  toolbarEl.innerHTML = `
    <div class="section-title">版本列表（${state.versions.length}）</div>
    ${state.versions.length === 0
      ? '<div class="empty-hint">暂无版本，请先在设置里选择游戏目录</div>'
      : state.versions.map(v => `
      <div class="tool-item ${v.id === state.selectedVersion ? 'active' : ''}" data-ver="${v.id}">
        <div class="ver-name">${v.name}</div>
        <div class="ver-tag"><span class="tag">${v.loader}</span></div>
      </div>
    `).join('')}
  `
  toolbarEl.querySelectorAll('[data-ver]').forEach(el => {
    el.onclick = () => {
      state.selectedVersion = el.dataset.ver
      renderGamePage()
      addLog('已选择版本：' + el.querySelector('.ver-name').textContent)
    }
  })
  document.getElementById('refreshBtn').onclick = () => scanVersions()
  document.getElementById('startBtn').onclick = () => {
    if (!ver) { addLog('请先在右侧选择一个版本', 'warn'); return }
    addLog('正在启动 ' + ver.name + '（' + ver.loader + '）…', 'info')
    addLog('启动功能待接入：后续将调用本地 Java 与游戏实例', 'warn')
  }
  document.getElementById('clearLogBtn').onclick = clearLog
  renderLog()
}

// ----- 2. 用户 -----
function renderUserPage() {
  mainEl.innerHTML = `
    <div class="section-title">用户</div>
    <label class="label">离线昵称</label>
    <div class="row">
      <input class="input" id="nameInput" value="${escapeHtml(state.username)}" style="max-width:260px">
      <button class="btn btn-primary" id="saveNameBtn">保存昵称</button>
    </div>
    <p class="empty-hint" style="margin-top:12px">正版 / 外置登录入口将在后续版本接入。</p>
  `
  toolbarEl.innerHTML = `
    <div class="section-title">已保存昵称</div>
    ${state.savedNames.length === 0
      ? '<div class="empty-hint">暂无保存的昵称</div>'
      : state.savedNames.map(n => `
          <div class="tool-item ${n === state.username ? 'active' : ''}" data-name="${escapeHtml(n)}">
            ${escapeHtml(n)}
          </div>`).join('')}
  `
  toolbarEl.querySelectorAll('[data-name]').forEach(el => {
    el.onclick = () => {
      state.username = el.dataset.name
      saveConfig({ username: state.username })
      renderUserPage()
    }
  })
  document.getElementById('saveNameBtn').onclick = () => {
    const v = document.getElementById('nameInput').value.trim()
    if (!v) return
    state.username = v
    if (!state.savedNames.includes(v)) state.savedNames.push(v)
    saveConfig({ username: v, savedNames: state.savedNames })
    renderUserPage()
  }
}

// ----- 3. 关于我们 -----
function renderAboutPage() {
  mainEl.innerHTML = `
    <div class="section-title">关于我们</div>
    <h2>AEler Launcher</h2>
    <p class="empty-hint" style="margin-top:10px">版本 1.0.0 · 基于 Electron 开发的 Minecraft 启动器。</p>
    <p class="empty-hint" style="margin-top:6px">项目仍在持续开发中，功能将逐步完善。</p>
  `
  toolbarEl.innerHTML = `
    <div class="section-title">项目信息</div>
    <div class="tool-item">版本号：1.0.0</div>
    <div class="tool-item">技术栈：HTML / CSS / JavaScript / Electron</div>
    <div class="tool-item">仓库：github.com/hubowenabc/aeler-launcher</div>
  `
}

// ----- 4. 游戏设置 -----
function renderSettingsPage() {
  mainEl.innerHTML = `
    <div class="section-title">游戏设置</div>
    <label class="label">主题</label>
    <div class="row" id="themeRow">
      <button class="btn ${state.theme === 'light' ? 'btn-primary' : ''}" data-theme="light">浅色</button>
      <button class="btn ${state.theme === 'dark' ? 'btn-primary' : ''}" data-theme="dark">深色</button>
      <button class="btn ${state.theme === 'system' ? 'btn-primary' : ''}" data-theme="system">跟随系统</button>
    </div>

    <label class="label">游戏目录（.minecraft）</label>
    <div class="row">
      <input class="input" id="gameDir" readonly value="${escapeHtml(state.gameDir)}" placeholder="留空则使用默认 .minecraft 目录">
      <button class="btn" id="pickDirBtn">浏览…</button>
    </div>

    <label class="label">最大内存 (MB)</label>
    <input class="input" id="maxMem" type="number" value="${state.maxMem}" style="max-width:200px">

    <label class="label">JVM 参数</label>
    <input class="input" id="jvmArgs" value="${escapeHtml(state.jvmArgs)}" placeholder="-XX:+UseG1GC">

    <div style="margin-top:14px" class="row">
      <button class="btn btn-primary" id="saveSettingsBtn">保存设置</button>
      <button class="btn" id="clearDirBtn">恢复默认目录</button>
    </div>
  `
  toolbarEl.innerHTML = `
    <div class="section-title">设置项</div>
    <div class="tool-item">主题切换</div>
    <div class="tool-item">游戏目录选择</div>
    <div class="tool-item">内存设置</div>
    <div class="tool-item">全局 JVM 参数</div>
  `
  mainEl.querySelectorAll('#themeRow [data-theme]').forEach(btn => {
    btn.onclick = async () => {
      await window.api.theme.set(btn.dataset.theme)
      applyTheme(btn.dataset.theme)
      renderSettingsPage()
    }
  })
  document.getElementById('pickDirBtn').onclick = async () => {
    const dir = await window.api.dialog.pickFolder()
    if (dir) {
      state.gameDir = dir
      document.getElementById('gameDir').value = dir
      addLog('已选择游戏目录：' + dir)
    }
  }
  document.getElementById('clearDirBtn').onclick = () => {
    state.gameDir = ''
    renderSettingsPage()
  }
  document.getElementById('saveSettingsBtn').onclick = async () => {
    state.maxMem = Number(document.getElementById('maxMem').value) || 4096
    state.jvmArgs = document.getElementById('jvmArgs').value.trim()
    await saveConfig({
      gameDir: state.gameDir,
      maxMem: state.maxMem,
      jvmArgs: state.jvmArgs
    })
    addLog('设置已保存，正在重新扫描版本…')
    await scanVersions()
  }
}

// ----- 5. 千万别点 -----
function renderEasterPage() {
  mainEl.innerHTML = `
    <div class="section-title">千万别点</div>
    <p class="empty-hint">这里什么都不会发生……大概。</p>
    <div style="margin-top:16px">
      <button class="btn" id="easterBtn">我就点一下</button>
    </div>
  `
  toolbarEl.innerHTML = `<div class="section-title">彩蛋</div><div class="empty-hint">嘘</div>`
  let count = 0
  document.getElementById('easterBtn').onclick = () => {
    count++
    addLog('你点了第 ' + count + ' 下', count > 5 ? 'warn' : 'info')
  }
}

// ----- 6. 模组下载 -----
function renderModsPage() {
  mainEl.innerHTML = `
    <div class="section-title">模组下载</div>
    <p class="empty-hint">模组列表将在接入 Modrinth 接口后展示。当前为页面框架。</p>
    <div class="row" style="margin-top:14px">
      <input class="input" placeholder="搜索模组…" style="max-width:260px">
      <select class="input" style="max-width:160px">
        <option>全部版本</option>
        <option>1.21.1</option>
        <option>1.20.1</option>
      </select>
      <select class="input" style="max-width:160px">
        <option>全部加载器</option>
        <option>Forge</option>
        <option>Fabric</option>
      </select>
    </div>
  `
  toolbarEl.innerHTML = `
    <div class="section-title">下载管理</div>
    <div class="tool-item">下载队列（空）</div>
    <div class="tool-item">已安装模组（待接入）</div>
  `
}

// ----- 7. 交流大厅 -----
function renderHallPage() {
  mainEl.innerHTML = `
    <div class="section-title">交流大厅</div>
    <p class="empty-hint">社区公告与反馈入口（后续接入）。</p>
  `
  toolbarEl.innerHTML = `
    <div class="section-title">快捷入口</div>
    <div class="tool-item">QQ 交流群（待添加）</div>
    <div class="tool-item">问题反馈（Issue）</div>
    <div class="tool-item">项目主页</div>
  `
}

// ===== 导航绑定 =====
navBtns.forEach(btn => {
  btn.onclick = () => switchPage(btn.dataset.page)
})

init()
