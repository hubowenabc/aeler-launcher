const pages = {
  game: {main:'启动游戏页面：版本列表、启动按钮、日志',toolbar:'版本选择列表'},
  user: {main:'用户页面：昵称管理',toolbar:'已保存昵称列表'},
  about: {main:'AEler Launcher v1.0',toolbar:'项目信息'},
  settings: {main:'游戏设置',toolbar:'主题、目录、内存、JVM'},
  easter: {main:'彩蛋页面',toolbar:'彩蛋选项'},
  mods: {main:'模组卡片列表',toolbar:'搜索、筛选、下载队列'},
  hall: {main:'交流大厅',toolbar:'社群链接、反馈入口'}
}
const mainEl = document.querySelector('.main-content')
const toolbarEl = document.querySelector('.right-toolbar')
const navBtns = document.querySelectorAll('.nav-btn')

function switchPage(name){
  const p = pages[name]
  mainEl.innerText = p.main
  toolbarEl.innerText = p.toolbar
  navBtns.forEach(b=>b.classList.toggle('active',b.dataset.page === name))
}
navBtns.forEach(btn=>btn.onclick = ()=>switchPage(btn.dataset.page))

window.themeAPI.get().then(t=>{
  document.body.dataset.theme = t
})
