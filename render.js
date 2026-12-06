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
  localMods: [],
  onlineMods: [],
  modsFilter: { query: '', gameVersion: '', loader: '' },
  selectedMods: new Set(),
  onlineVersions: [],
  versionFilter: 'release',
  versionSearch: '',
  downloading: false,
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
  await loadLocalMods()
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
  return String(s).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]))
}

// ===== Java 缺失弹窗 =====
function showJavaDialog() {
  let mask = document.getElementById('javaMask')
  if (!mask) {
    mask = document.createElement('div')
    mask.id = 'javaMask'
    mask.className = 'modal-mask'
    mask.innerHTML = `
      <div class="modal-box">
        <p class="modal-text">您没有下载对应的游戏 Java，如果没有，请下载。</p>
        <div class="modal-actions">
          <button class="modal-link" id="javaCloseBtn">关闭</button>
          <button class="modal-link" id="javaDownloadBtn">下载</button>
        </div>
      </div>`
    document.body.appendChild(mask)
    mask.querySelector('#javaCloseBtn').onclick = () => mask.classList.add('hidden')
    mask.querySelector('#javaDownloadBtn').onclick = () => {
      window.api.shell.openExternal('https://www.java.com/zh-CN/download/')
      mask.classList.add('hidden')
    }
  }
  mask.classList.remove('hidden')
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
    hall: renderHallPage,
    download: renderDownloadPage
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
  document.getElementById('startBtn').onclick = async () => {
    if (!ver) { addLog('请先在右侧选择一个版本', 'warn'); return }
    addLog('启动版本：' + ver.name + '（' + ver.loader + '）', 'info')

    const java = await window.api.java.detect()
    if (!java.found) {
      showJavaDialog()
      return
    }
    addLog('检测到 Java ' + java.version + '：' + java.command, 'info')

    const meta = await window.api.version.meta({ gameDir: state.gameDir, versionId: ver.id })
    if (!meta) {
      addLog('版本元数据读取失败：' + ver.id, 'error')
      return
    }
    addLog('主类：' + (meta.mainClass || '未知'), 'info')

    const cp = await window.api.launch.classpath({ gameDir: state.gameDir, versionId: ver.id })
    if (!cp.ok) {
      addLog('缺少 ' + cp.missing.length + ' 个依赖库，需先下载：', 'warn')
      cp.missing.slice(0, 10).forEach(m => addLog('  缺失：' + m, 'warn'))
    } else {
      addLog('类路径已组装：' + cp.classpath.length + ' 个条目', 'info')
    }

    const args = await window.api.launch.buildArgs({
      maxMem: state.maxMem,
      jvmArgs: state.jvmArgs
    })
    addLog('JVM 参数：' + args.jvmArgs.join(' '), 'info')
    addLog('依赖库 ' + cp.libraries.length + ' 个，资产包：' + (cp.assets || '默认'), 'info')

    addLog('正在拉起游戏进程…', 'info')
    const res = await window.api.launch.start({
      gameDir: state.gameDir,
      versionId: ver.id,
      username: state.username,
      maxMem: state.maxMem,
      jvmArgs: state.jvmArgs
    })
    if (!res.ok) {
      addLog('启动失败：' + (res.reason || '未知原因'), 'error')
      return
    }
    addLog('游戏已启动，进程 PID：' + res.pid, 'info')
    addLog('命令：' + res.command + ' ' + res.args.join(' '), 'info')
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
async function loadLocalMods() {
  const res = await window.api.mods.list(state.gameDir)
  state.localMods = res.mods || []
}

function formatSize(bytes) {
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
  return (bytes / 1024 / 1024).toFixed(2) + ' MB'
}

function fmtDownloads(n) {
  if (n >= 10000) return (n / 10000).toFixed(1) + ' 万'
  return String(n)
}

async function searchOnlineMods() {
  const f = state.modsFilter
  addLog('正在从 Modrinth 搜索模组…')
  try {
    const hits = await window.api.modrinth.search(f)
    state.onlineMods = hits
    addLog('搜索到 ' + hits.length + ' 个模组', 'info')
  } catch (e) {
    addLog('模组搜索失败：' + e.message, 'error')
    state.onlineMods = []
  }
}

async function downloadMod(slug, title, btn) {
  if (btn) btn.disabled = true
  addLog('正在获取「' + title + '」版本信息…')
  try {
    const versions = await window.api.modrinth.versions(slug)
    if (!versions || versions.length === 0) {
      addLog('未找到「' + title + '」的可用版本', 'warn')
      if (btn) btn.disabled = false
      return
    }
    const f = state.modsFilter
    const picked = versions.find(v =>
      (!f.gameVersion || v.gameVersions.includes(f.gameVersion)) &&
      (!f.loader || v.loaders.some(l => l === f.loader))
    ) || versions[0]
    const file = picked.files.find(x => x.primary) || picked.files[0]
    if (!file) {
      addLog('该版本没有可下载的文件', 'warn')
      if (btn) btn.disabled = false
      return
    }
    addLog('正在下载：' + file.filename)
    const res = await window.api.modrinth.download({
      gameDir: state.gameDir,
      url: file.url,
      filename: file.filename
    })
    addLog('已下载到 mods：' + res.filename, 'info')
    await loadLocalMods()
    renderModsPage()
  } catch (e) {
    addLog('下载失败：' + e.message, 'error')
    if (btn) btn.disabled = false
  }
}

function renderModsPage() {
  const mods = state.localMods
  const online = state.onlineMods
  mainEl.innerHTML = `
    <div class="section-title">模组下载</div>
    <div class="row" style="margin-top:6px">
      <input class="input" id="modSearch" placeholder="搜索在线模组…" value="${escapeHtml(state.modsFilter.query)}" style="max-width:260px">
      <select class="input" id="filterVersion" style="max-width:160px">
        <option value="">全部版本</option>
        ${[...new Set(state.versions.map(v => v.name))].map(v =>
          `<option value="${escapeHtml(v)}" ${state.modsFilter.gameVersion === v ? 'selected' : ''}>${escapeHtml(v)}</option>`
        ).join('')}
      </select>
      <select class="input" id="filterLoader" style="max-width:160px">
        <option value="">全部加载器</option>
        <option value="forge" ${state.modsFilter.loader === 'forge' ? 'selected' : ''}>Forge</option>
        <option value="fabric" ${state.modsFilter.loader === 'fabric' ? 'selected' : ''}>Fabric</option>
      </select>
      <button class="btn btn-primary" id="searchOnlineBtn">在线搜索</button>
      <button class="btn" id="refreshModsBtn">刷新本地模组</button>
    </div>

    <h3 style="margin:18px 0 10px">在线模组</h3>
    <div id="onlineModList" class="mod-grid">
      ${online.length === 0
        ? '<div class="empty-hint">输入关键词后点击「在线搜索」</div>'
        : online.map(m => `
          <div class="mod-card ${state.selectedMods.has(m.slug) ? 'checked' : ''}">
            <label class="mod-check">
              <input type="checkbox" class="mod-check-input" data-slug="${escapeHtml(m.slug)}" ${state.selectedMods.has(m.slug) ? 'checked' : ''}>
            </label>
            ${m.iconUrl ? `<img class="mod-icon" src="${escapeHtml(m.iconUrl)}" alt="">` : '<div class="mod-icon placeholder"></div>'}
            <div class="mod-info">
              <div class="ver-name">${escapeHtml(m.title)}</div>
              <div class="ver-tag">作者：${escapeHtml(m.author)} · 下载 ${fmtDownloads(m.downloads)}</div>
              <div class="mod-desc">${escapeHtml(m.description || '')}</div>
              <button class="btn btn-primary mod-dl-btn" data-slug="${escapeHtml(m.slug)}" data-title="${escapeHtml(m.title)}">下载到 mods</button>
            </div>
          </div>`).join('')}
    </div>

    <h3 style="margin:18px 0 10px">本地模组（${mods.length}）</h3>
    <div id="localModList">
      ${mods.length === 0
        ? '<div class="empty-hint">本地 mods 文件夹暂无模组文件</div>'
        : mods.map(m => `
          <div class="ver-item">
            <div class="ver-name">${escapeHtml(m.name)}</div>
            <div class="ver-tag">${formatSize(m.size)}</div>
          </div>`).join('')}
    </div>
  `
  toolbarEl.innerHTML = `
    <div class="section-title">下载管理</div>
    <div class="row" style="margin-bottom:8px">
      <button class="btn" id="selectAllBtn">全选</button>
      <button class="btn" id="deselectBtn">取消全选</button>
    </div>
    <button class="btn btn-primary" id="batchDlBtn">批量下载（已选 ${state.selectedMods.size}）</button>
    <div class="tool-item" style="margin-top:8px">本地模组：${mods.length} 个</div>
    <div class="tool-item" data-folder="mods">打开 mods 文件夹</div>
    <div class="tool-item" data-folder="resourcepacks">打开资源包文件夹</div>
    <div class="tool-item" data-folder="shaderpacks">打开光影文件夹</div>
  `
  toolbarEl.querySelectorAll('[data-folder]').forEach(el => {
    el.onclick = async () => {
      const target = await window.api.folder.open({ gameDir: state.gameDir, folder: el.dataset.folder })
      addLog('已打开文件夹：' + target)
    }
  })

  document.querySelectorAll('.mod-check-input').forEach(cb => {
    cb.onchange = () => {
      const slug = cb.dataset.slug
      if (cb.checked) state.selectedMods.add(slug)
      else state.selectedMods.delete(slug)
      const card = cb.closest('.mod-card')
      if (card) card.classList.toggle('checked', cb.checked)
      const batchBtn = document.getElementById('batchDlBtn')
      if (batchBtn) batchBtn.textContent = '批量下载（已选 ' + state.selectedMods.size + '）'
    }
  })

  document.getElementById('selectAllBtn').onclick = () => {
    state.onlineMods.forEach(m => state.selectedMods.add(m.slug))
    renderModsPage()
  }
  document.getElementById('deselectBtn').onclick = () => {
    state.selectedMods.clear()
    renderModsPage()
  }
  document.getElementById('batchDlBtn').onclick = async () => {
    if (state.selectedMods.size === 0) { addLog('请先勾选要下载的模组', 'warn'); return }
    const targets = state.onlineMods.filter(m => state.selectedMods.has(m.slug))
    addLog('开始批量下载 ' + targets.length + ' 个模组…', 'info')
    for (const m of targets) {
      await downloadMod(m.slug, m.title, null)
    }
    await loadLocalMods()
    renderModsPage()
    addLog('批量下载流程结束', 'info')
  }

  document.querySelectorAll('.mod-dl-btn').forEach(btn => {
    btn.onclick = () => downloadMod(btn.dataset.slug, btn.dataset.title, btn)
  })

  const searchInput = document.getElementById('modSearch')
  const versionSel = document.getElementById('filterVersion')
  const loaderSel = document.getElementById('filterLoader')
  const syncFilter = () => {
    state.modsFilter.query = searchInput.value.trim()
    state.modsFilter.gameVersion = versionSel.value
    state.modsFilter.loader = loaderSel.value
  }
  document.getElementById('searchOnlineBtn').onclick = async () => {
    syncFilter()
    await searchOnlineMods()
    renderModsPage()
  }
  searchInput.onkeydown = (e) => { if (e.key === 'Enter') document.getElementById('searchOnlineBtn').click() }
  document.getElementById('refreshModsBtn').onclick = async () => {
    await loadLocalMods()
    renderModsPage()
    addLog('本地模组列表已刷新：' + state.localMods.length + ' 个')
  }
}

// ----- 7. 交流大厅 -----
function renderHallPage() {
  const repoUrl = 'https://github.com/hubowenabc/aeler-launcher'
  mainEl.innerHTML = `
    <div class="section-title">交流大厅</div>
    <p class="empty-hint">这里放置社区公告、反馈与项目入口。</p>
    <div class="row" style="margin-top:16px">
      <button class="btn" id="openRepoBtn">打开项目主页</button>
      <button class="btn" id="openIssueBtn">提交问题反馈</button>
    </div>
  `
  toolbarEl.innerHTML = `
    <div class="section-title">快捷入口</div>
    <div class="tool-item" data-folder="saves">打开存档文件夹</div>
    <div class="tool-item" data-folder="mods">打开 mods 文件夹</div>
    <div class="tool-item" data-folder="resourcepacks">打开资源包文件夹</div>
    <div class="tool-item" data-link="${escapeHtml(repoUrl)}">项目主页</div>
    <div class="tool-item" data-link="${escapeHtml(repoUrl + '/issues')}">问题反馈（Issue）</div>
  `
  toolbarEl.querySelectorAll('[data-folder]').forEach(el => {
    el.onclick = async () => {
      const target = await window.api.folder.open({ gameDir: state.gameDir, folder: el.dataset.folder })
      addLog('已打开文件夹：' + target)
    }
  })
  toolbarEl.querySelectorAll('[data-link]').forEach(el => {
    el.onclick = () => window.api.shell.openExternal(el.dataset.link)
  })
  document.getElementById('openRepoBtn').onclick = () => window.api.shell.openExternal(repoUrl)
  document.getElementById('openIssueBtn').onclick = () => window.api.shell.openExternal(repoUrl + '/issues')
}

// ----- 8. 下载游戏 -----
async function loadOnlineVersions() {
  addLog('正在获取官方版本清单…')
  try {
    const data = await window.api.manifest.list()
    state.onlineVersions = data.versions || []
    addLog('已获取 ' + state.onlineVersions.length + ' 个版本', 'info')
  } catch (e) {
    addLog('版本清单获取失败：' + e.message, 'error')
  }
}

function fmtDate(iso) {
  if (!iso) return '未知时间'
  return String(iso).slice(0, 10)
}

function renderDownloadPage() {
  if (!state.onlineVersions.length) {
    loadOnlineVersions().then(() => renderDownloadPage())
    mainEl.innerHTML = '<div class="section-title">下载游戏</div><div class="empty-hint">正在加载版本清单…</div>'
    toolbarEl.innerHTML = '<div class="section-title">下载管理</div>'
    return
  }

  const f = state.versionFilter
  const q = state.versionSearch.trim().toLowerCase()
  const list = state.onlineVersions.filter(v => {
    const catOk = f === 'all' || v.category === f
    const qOk = !q || v.id.toLowerCase().includes(q)
    return catOk && qOk
  })

  const categoryMeta = {
    release: { label: '正式版', block: 'block-grass' },
    snapshot: { label: '测试版', block: 'block-command' },
    april: { label: '愚人节', block: 'block-gold' },
    old: { label: '旧版本', block: 'block-old' }
  }
  const metaOf = (v) => categoryMeta[v.category] || categoryMeta.old

  mainEl.innerHTML = `
    <div class="section-title">下载游戏</div>
    <div class="row" style="margin-top:6px">
      <input class="input" id="versionSearch" placeholder="搜索版本号…" value="${escapeHtml(state.versionSearch)}" style="max-width:260px">
      <button class="btn ${f === 'release' ? 'btn-primary' : ''}" data-filter="release">正式版</button>
      <button class="btn ${f === 'snapshot' ? 'btn-primary' : ''}" data-filter="snapshot">测试版</button>
      <button class="btn ${f === 'april' ? 'btn-primary' : ''}" data-filter="april">愚人节</button>
      <button class="btn ${f === 'old' ? 'btn-primary' : ''}" data-filter="old">旧版本</button>
    </div>
    <div class="mod-grid" style="margin-top:16px">
      ${list.length === 0
        ? '<div class="empty-hint">没有匹配的版本</div>'
        : list.map(v => `
          <div class="mod-card">
            <div class="mod-icon ${metaOf(v).block}" title="${metaOf(v).label}"></div>
            <div class="mod-info">
              <div class="ver-name">${escapeHtml(v.name)}</div>
              <div class="ver-tag"><span class="tag">${metaOf(v).label}</span>${fmtDate(v.releaseTime)}</div>
              <div class="mod-desc">官方 ${v.type} 版本，下载后可在启动游戏页选择。</div>
              <button class="btn btn-primary mod-dl-btn" data-dl-id="${escapeHtml(v.id)}" data-dl-url="${escapeHtml(v.url)}" data-dl-name="${escapeHtml(v.name)}">下载版本</button>
            </div>
          </div>`).join('')}
    </div>
  `

  toolbarEl.innerHTML = `
    <div class="section-title">下载管理</div>
    <div class="tool-item">在线版本：${state.onlineVersions.length} 个</div>
    <div class="tool-item">当前筛选：${f === 'all' ? '全部' : (categoryMeta[f] ? categoryMeta[f].label : f)}</div>
    <div class="tool-item">下载队列（框架阶段）</div>
  `

  mainEl.querySelectorAll('[data-filter]').forEach(btn => {
    btn.onclick = () => {
      state.versionFilter = btn.dataset.filter
      renderDownloadPage()
    }
  })
  const searchInput = document.getElementById('versionSearch')
  searchInput.oninput = () => { state.versionSearch = searchInput.value }
  searchInput.onkeydown = (e) => { if (e.key === 'Enter') renderDownloadPage() }

  mainEl.querySelectorAll('[data-dl-id]').forEach(btn => {
    btn.onclick = async () => {
      if (state.downloading) { addLog('已有下载任务进行中，请稍候', 'warn'); return }
      state.downloading = true
      btn.disabled = true
      try {
        addLog('正在下载版本：' + btn.dataset.dlName)
        const res = await window.api.version.download({
          gameDir: state.gameDir,
          versionId: btn.dataset.dlId,
          manifestUrl: btn.dataset.dlUrl
        })
        addLog('版本元数据已保存：' + res.versionId, 'info')
        await scanVersions()
      } catch (e) {
        addLog('版本下载失败：' + e.message, 'error')
        btn.disabled = false
      } finally {
        state.downloading = false
      }
    }
  })
}

// 订阅主进程回传的游戏进程日志
window.api.launch.onLog(({ text, level }) => {
  text.split(/\r?\n/).forEach(line => {
    if (line.trim()) addLog(line.trim(), level)
  })
})

// ===== 导航绑定 =====
navBtns.forEach(btn => {
  btn.onclick = () => switchPage(btn.dataset.page)
})

init()
