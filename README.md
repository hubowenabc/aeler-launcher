# AEler Launcher

基于 Electron 开发的 Minecraft 启动器。

## 功能页面

- **启动游戏**：本地版本扫描、版本选择、Java 检测、启动参数预览、日志面板
- **用户**：离线昵称管理，多条昵称保存与快速切换
- **关于我们**：版本号、技术栈、仓库信息
- **游戏设置**：主题（浅色 / 深色 / 跟随系统）、游戏目录、最大内存、JVM 参数
- **千万别点**：彩蛋页
- **模组下载**：Modrinth 在线搜索、版本 / 加载器筛选、本地模组列表与文件夹入口
- **交流大厅**：项目主页、Issue 反馈外链，存档 / mods / 资源包快捷打开

## 已实现

- 本地 `.minecraft/versions` 版本扫描，识别原版 / Forge / Fabric / Quilt / NeoForge
- 主题与用户配置本地持久化
- 游戏目录自定义选择，缺失文件夹自动创建
- 本地 mods 读取、大小显示、关键词过滤
- Modrinth 接口代理检索模组
- Java 环境检测与版本元数据读取

## 待接入

- 依赖库 / 资产文件解析与下载
- 完整类路径拼装与游戏子进程拉起
- 正版 / 外置登录
- 模组下载到本地 mods 目录

## 运行

```
npm install
npm start
```

## 打包 EXE

```
npm run build
```

## 技术栈

HTML / CSS / JavaScript / Electron
