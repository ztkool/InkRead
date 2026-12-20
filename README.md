# 墨读（InkRead） · Markdown Reader

一个安静、专注的本地 Markdown 阅读与写作工具，中文名“墨读”，英文名“InkRead”。使用 Electron + React + TypeScript 构建，阅读偏好、窗口状态与阅读记录保存在本地 SQLite `.db` 文件中。

## 功能

- 打开单个 Markdown / 文本文件，或同时打开多个文件夹，在同一个侧边栏中分别管理
- 多文档页签：打开的文件保留在顶部页签栏，支持切换与手动关闭；重复打开会聚焦已有页签，页签集合与每篇文档的滚动位置跨重启恢复
- 默认以所见即所得（Typora 风格）方式编辑 Markdown；阅读 / 编辑模式是全局配置项，可在工具栏或设置页签中切换，所有页签和新打开的文档共用同一模式
- 编辑模式内支持原格式与视图格式切换：`⌘/`（macOS）/ `Ctrl+/`，或“视图”菜单；原格式显示并可编辑完整 Markdown 文件
- 编辑区格式操作放入右键菜单，顶部不再显示常驻格式工具栏；选中文本时仍显示浮动快捷工具
- 内置 Mermaid 图表：`mermaid` 代码块在阅读视图直接渲染，编辑视图默认显示预览并可展开源码；代码块语言下拉框可直接选择 `mermaid`；语法错误会显示提示并保留源码
- 原生 HTML 默认开启：阅读视图按安全白名单渲染原始 HTML；编辑视图隐藏 HTML 注释、渲染完整的 HTML 片段并保留原文，可在设置页签中关闭
- 编辑保存策略（自动保存 / 手动保存）可在设置页签中选择；自动保存默认开启（停止输入后写回磁盘）；支持 `⌘/Ctrl+S` 与原生“文件 → 保存”菜单项，并显示页签与工具栏保存状态
- 未保存的编辑会自动写入本地草稿缓存，不修改原文件；应用异常退出或崩溃后重启时会恢复未保存内容并标记为未保存，保存或选择不保存后清除草稿
- 视图格式编辑时保留文章开头的 YAML frontmatter，以只读元信息卡片展示并原样写回；原格式编辑可直接修改包括 frontmatter 在内的整份文件。正文支持 GFM 表格、任务清单、引用、代码块、链接、本地图片与 Mermaid 图表
- 全局文件树筛选、按目录刷新，以及从侧边栏移除已打开的文件夹（不删除磁盘文件）
- 侧边栏空白处右键打开文件或文件夹（顶部原生“文件”菜单与欢迎页入口保留）
- 侧边栏文件管理（Typora 风格）：右键或“新建”按钮可新建 Markdown 文件 / 文件夹、重命名、复制 / 剪切 / 粘贴、拖拽移动、移到废纸篓、在访达或文件管理器中显示；删除和移除文件夹均需确认
- 递归监听每个已打开的文件夹，外部新建、重命名、删除文件或文件夹后对应文件树自动刷新
- 拖放文件或文件夹到窗口打开
- GFM、原生 HTML 与 Mermaid 渲染：表格、任务清单、引用、代码块、链接、安全过滤后的原始 HTML，以及 Mermaid 流程图
- 解析文件头 YAML frontmatter（开头 `---` 到闭合 `---`），以元信息卡片展示，不进入正文与目录
- 代码高亮与一键复制；Mermaid 图表渲染；本地图片通过受限协议加载
- 右侧目录大纲、当前章节高亮、平滑跳转
- 每篇文档的阅读进度记录与页签切换时的滚动位置恢复
- 外部编辑文件变化后，无本地未保存修改时自动重新载入，有修改时保留当前编辑并提示
- 主题插件：主题包存放在用户数据目录的 `themes/`：内置默认主题位于 `themes/default/`（`light` / `dark`，只读），用户安装的主题位于 `themes/system/`（只读），用户自己编辑并保存的主题位于 `themes/user/`（可修改）。一个主题即一套完整外观；设置页签的“主题”页支持跟随系统 / 浅色 / 深色 / 已安装主题 / 用户主题、按 23 个区域分别覆盖，以及保存为用户主题、原地保存修改与重命名；主题为纯 CSS 包，详见 [THEMES.md](THEMES.md)
- 阅读偏好：字号、行高、页面宽度；字体与内容样式由主题定义
- 中文 / English 界面切换：设置页签即时切换界面文案，原生菜单与错误提示同步切换；英文界面显示英文名 InkRead
- 侧边栏与目录显示开关、窗口大小与位置记忆
- 所有配置与会话数据落盘到 `markdown-reader.db`
- 设置页签的“数据”页展示本地数据目录、主题目录与导入 / 刷新 / 打开入口，不暴露 SQLite / `.db` 细节
- 数据与缓存目录固定为英文名 `InkRead`，不随界面语言切换
- 自定义应用图标：选定的「墨印 / Ink Monogram」方案，运行时替换 Electron 默认图标
- 开发模式应用名品牌化：Dock、⌘-Tab 等系统界面显示 `InkRead` 而非 `Electron`
- “关于墨读”弹窗展示版本号、开发人员 `ztkool` 与运行环境

语言在设置页签“通用”分类中切换，默认中文。切换后界面文案、窗口标题、原生菜单与错误提示即时更新，并随其他设置一起保存。

## 快速开始

环境要求：Node.js ≥ 22.12.0。

```bash
npm install
npm start
```

`npm start` 会先执行 TypeScript 类型检查并构建渲染层，再启动 Electron。首次加载 Electron 二进制时可能需要下载（项目 `.npmrc` 已配置镜像），之后启动会直接复用本地二进制。

> npm 11 可能会对项目 `.npmrc` 中的 `electron_mirror` 键给出 “Unknown project config” 提示；该键用于 Electron 下载镜像，不影响安装与启动。

其他脚本：

```bash
npm run typecheck   # 类型检查
npm run build       # 类型检查 + 渲染层构建
npm run test        # Node 单元测试（配置、文件管理、文件服务、数据库、主题存储）
npm run smoke       # Electron + Playwright 冒烟测试与截图
npm run start:built # 跳过构建，直接启动现有产物
npm run dist:mac        # 构建并打包 macOS x64 DMG（输出到 release/）
npm run dist:mac:arm64  # 构建并打包 macOS Apple Silicon arm64 DMG（输出到 release/）
npm run dist:win        # 构建并打包 Windows x64 NSIS 安装包（输出到 release/）
```

`npm run smoke` 需要可用的图形环境，默认把验证截图写到系统临时目录；可用 `MD_READER_SCREENSHOT_DIR=/some/path` 指定输出目录。

冒烟测试在临时文件夹副本中运行，并设置 `MD_READER_PERMANENT_DELETE=1`，避免把测试文件移入系统废纸篓；正常运行时删除会进入系统废纸篓。

### 打包安装包

项目使用 electron-builder 打包，配置见 `electron-builder.yml`，产物输出到 `release/`：

```bash
npm run dist:mac        # macOS x64：release/InkRead-1.0.0-x64.dmg
npm run dist:mac:arm64  # macOS arm64：release/InkRead-1.0.0-arm64.dmg
npm run dist:win        # Windows x64：release/InkRead-Setup-1.0.0-x64.exe
```

- **macOS DMG**：按 CPU 架构提供 x64 与 Apple Silicon arm64 两个 DMG；应用包名为 `InkRead.app`，`appId` 为 `local.moread.markdown-reader`，DMG 内含 `InkRead.app` 与 `Applications` 快捷方式。未使用 Developer ID 签名与公证；arm64 构建采用 ad-hoc 签名（Apple Silicon 运行所必需，electron-builder 打包时自动完成），当前 release 中的 x64 构建为未签名。本机构建直接运行正常；对外分发时 Gatekeeper 会提示未验证开发者，正式发布需要代码签名与公证。
- **Windows EXE**：NSIS 辅助安装器（可改安装目录、创建桌面与开始菜单快捷方式、卸载保留用户数据）。可在 macOS 上直接交叉构建，无需 Wine；electron-builder 26 使用 JS `resedit` 写入图标与版本信息。当前未签名，安装时 SmartScreen 会提示未知发布者；本机没有 Windows / Wine，安装器已完成结构、哈希、图标与元数据校验，但尚未做 Windows 真机启动验证。
- **打包内容**：生产依赖只保留 `sql.js`（主进程数据库）；React、Milkdown、Mermaid、CodeMirror 等渲染层依赖由 Vite 打入 `dist/renderer/`，因此归入 `devDependencies`。`app.asar` 内含 `electron/`、`dist/renderer/`、默认主题种子 `src/themes/defaults/{light,dark}`、`src/themes/part-scopes.json`、运行图标与 `sql.js`。
- macOS 同时产出 x64 与 arm64 两个 DMG，arm64 可在 x64 主机上交叉构建；Windows 产出 x64 安装包。
- `release/` 为构建产物目录，校验值见 `release/SHA256SUMS.txt`。

### 启停脚本

项目提供与桌面应用使用方式一致的 `start.sh`，脚本无执行权限，统一用 `bash` 调用：

```bash
bash start.sh {init|start|stop|restart|status}
```

- `init` — 执行 `npm install`，并确认 Electron 二进制已就绪（缺失时按镜像下载；Node 24 / Electron 45 的二进制为惰性下载）。
- `start` — 幂等启动；缺失依赖、Electron 二进制或 `dist/renderer/` 构建产物时自动补齐；后台拉起 Electron，2 秒后复核进程。
- `stop` — 先发送 TERM，10 秒宽限后仍未退出则强制结束；只匹配本项目 `node_modules` 内的 Electron 进程。
- `restart` — `stop` 后重新 `start`。
- `status` — 输出运行 pid 与日志路径。

运行日志写入 `.run/logs/app.log`，pid 写入 `.run/app.pid`。`start` 会清除 `ELECTRON_RUN_AS_NODE`，避免 Electron 被当作 Node 进程启动。

## 应用图标

当前应用图标为「墨印 / Ink Monogram」方案：浅奶油色纸面上，赤陶色 M 与一滴深墨；M 同时代表“墨 / Markdown”。

- `assets/icons/icon.svg`：矢量源文件
- `assets/icons/icon.png`：1024px 透明底运行图标
- `assets/icons/icon.icns`：macOS 打包图标
- `assets/icons/icon.ico`：Windows 打包图标

macOS 开发运行时通过 `app.dock.setIcon()` 设置 Dock 图标；Windows / Linux 通过 `BrowserWindow` 的 `icon` 选项设置窗口与任务栏图标。

开发模式下，`scripts/brand-dev-app.cjs` 会在 `npm install` 后自动执行（受 `postinstall` 钩子调用）：把 `node_modules/electron/dist/Electron.app` 重命名为 `InkRead.app`，更新启动路径与 `Info.plist` 中的应用名，并将上方生成的 `.icns` 复制进应用包。这样 macOS 系统层不会再显示 Electron 的应用名或图标。该脚本仅处理 macOS，其他平台会自动跳过。

## 文档页签

打开的文件会作为页签保留在工作区顶部，而不是在切换文件时替换当前文档。点击页签切换到对应文档，点击页签右侧的 `×` 或使用鼠标中键关闭页签；关闭当前页签后会优先切到右侧相邻页签，没有右侧页签时切到左侧，全部关闭后回到欢迎页。再次打开已经存在的文件只会聚焦原页签，不会重复创建。

页签集合、当前页签和每篇文档的滚动位置都会保存到数据库，重启后自动恢复；读取失败的文件会在恢复时跳过。文件树中重命名、移动或删除文件 / 文件夹时，受影响的页签会同步更新路径或关闭；本地链接会打开新页签（已有页签则聚焦并跳到对应锚点）。外部修改当前页签对应的文件时，无本地未保存修改会自动重新载入，有修改则保留当前编辑内容并提示。

## 编辑与保存

打开文档默认进入所见即所得编辑模式，正文可以直接修改；工具栏右侧的书本 / 笔形按钮在编辑与阅读之间切换，阅读 / 编辑模式是全局设置项（设置页签“编辑器”分类中的“阅读 / 编辑模式”），所有页签和新打开的文档共用同一模式。编辑器基于 Milkdown Crepe（ProseMirror）实现，并与阅读视图共用字体、配色和组件样式：表格、代码块、任务清单、引用与图片都按阅读视图的视觉语言收敛，代码块使用应用自己的浅色 / 深色语法配色。`mermaid` 代码块在阅读视图中显示为图表卡片，在编辑视图中默认显示图表预览，可切换回源码。原始 HTML 默认开启：阅读视图按白名单渲染原生 HTML；编辑视图隐藏 HTML 注释并渲染完整的 HTML 片段，其他被拆成开闭标签的行内 HTML 仍显示为源码；可在设置页签“编辑器”分类的“原生 HTML”开关中关闭，原格式下可直接编辑 HTML 源码。阅读视图保留 Markdown 渲染、目录大纲、代码高亮与滚动位置恢复；编辑视图提供标题、粗体、斜体、删除线、行内代码、链接、列表、任务清单、表格、代码块、引用、分隔线等格式操作，均通过编辑区右键菜单调用，并支持输入 Markdown 快捷语法。文档顶部不再保留常驻格式工具栏；选中文本时仍会显示浮动上下文工具。

在编辑模式下按 `⌘/`（Windows / Linux 为 `Ctrl+/`），或从“视图”菜单选择“切换原格式 / 视图格式”，可以在 Markdown 原格式与视图格式之间切换。原格式使用纯文本编辑区，直接显示并允许编辑整份文件，包括 YAML frontmatter；切回视图格式时会重新解析元信息卡片。切换编辑格式不会改变全局阅读 / 编辑模式，也不会丢失已输入内容和保存状态。

视图格式下编辑的是 Markdown 正文；文件开头的 YAML frontmatter 会以只读元信息卡片展示，保存时原样保留，不会从正文中丢失。编辑视图中的图片会继续解析本地相对路径，本地链接可在按住 `⌘` / `Ctrl` 点击时打开新页签或定位到同文档标题。

在视图格式中按 `Enter` 产生的普通换行会按 Markdown 的段落空行写回，不会用 `<br />` 填充空段落；需要段内强制换行时使用 `Shift+Enter`。

保存方式由设置页签“编辑器”分类中的“保存策略”控制（自动保存 / 手动保存）：

- 自动保存（默认）：停止输入约 650 ms 后自动写回磁盘；页签与工具栏显示“未保存 / 保存中… / 已保存 / 保存失败”状态。切回阅读或切换页签不会丢失应用内的编辑稿；关闭页签前会先完成待写入的保存。
- 手动保存：只有按 `⌘S` / `Ctrl+S` 或使用原生“文件 → 保存”菜单项才写回磁盘；快捷键与菜单项行为一致。工具栏不提供单独的保存按钮。

编辑中的内容只要与磁盘上的已保存版本不同，就会以防抖方式写入数据目录的本地草稿缓存（`drafts/`），不会改写原 Markdown 文件。应用异常退出或崩溃后重启时，恢复的页签会采用草稿内容并标记为“未保存”；保存成功后自动清除对应草稿。在页签或窗口的未保存确认中选择“不保存并关闭”会丢弃并清除草稿；应用内重命名、移动文件时草稿随之迁移，删除文件或文件夹时一并清除对应草稿。草稿缓存不改变自动保存 / 手动保存策略。

写盘请求最多等待 15 秒；超时会显示“保存失败：等待写入磁盘超时，请重试”并释放保存占用，不会一直卡住后续保存，重试即可继续写入。

手动保存模式下，关闭有未保存修改的页签会先弹出确认（保存并关闭 / 不保存并关闭 / 取消）。关闭窗口或退出应用时，只要还有未保存的修改（包括自动保存尚未落盘的输入），也会弹出确认（保存并关闭 / 不保存并关闭 / 取消）：选择“保存并关闭”会先写回全部未保存的文档，保存失败则窗口保持打开。编辑器暂不支持上传图片；图片可通过相对路径或 URL 引用。

## 主题插件

主题按插件宿主模型实现：宿主在 `src/themes/` 定义部件契约、清单格式和 CSS 注入运行时；默认浅色主题在 `src/themes/defaults/light/parts/*.css` 中承载全部 23 个部件的默认视觉样式，默认深色主题在 `src/themes/defaults/dark/` 中通过 `extends: "light"` 继承默认浅色，只覆盖颜色令牌与遮罩。运行期从应用数据目录的 `themes/` 发现与加载主题实现，启动时由主进程把默认主题种子释放到 `themes/default/light`、`themes/default/dark`；electron 目录只保留主题存储与安装逻辑。宿主 `styles.css` 只保留主题就绪前的关键兜底。

主题目录分为三类：

- `themes/default/`：内置默认主题 `light`、`dark`，只读，不可重命名或原地修改。
- `themes/system/`：用户安装的主题（“导入主题…”写入这里），只读，可设为全局主题或区域来源。
- `themes/user/`：用户自己编辑并保存的主题（“保存为用户习惯…”“保存修改到…”写入这里），可原地修改与重命名。

旧版目录启动时会自动迁移：扁平根目录下的 `default-light` / `default-dark` 以及上一版的 `system/default-light` / `system/default-dark` 迁入 `default/light`、`default/dark`，其余根目录主题迁入 `user/`；上一版 `system/` 中的其他已安装主题保留在 `system/`，`user/` 保持不变。旧默认主题与冲突副本备份为隐藏的 `.legacy-...` 目录；用户主题中的旧 `extends`（`default-light` / `default-dark`）会改写为新的默认 ID。

设置页签的“主题”页提供以下能力：

- 全局主题按“默认主题（跟随系统 → 浅色 → 深色）→ 已安装主题 → 用户主题”排列；默认与已安装主题只读，用户主题可原地修改与重命名。
- 23 个区域可分别选择“跟随全局主题 / 默认浅色 / 默认深色 / 已安装主题 / 用户主题”；覆盖会立即预览，切换全局主题时自动清空。
- 存在覆盖时，可“保存为用户习惯…”创建新的用户主题（写入 `themes/user/`）；若全局是用户主题，还可“保存修改到「…」”原地写回。保存结果为独立快照，不依赖来源主题后续变化；默认或已安装主题上的覆盖只能另存为用户主题，原主题不会被修改。
- 导入主题、刷新、打开主题目录与清空阅读记录位于“数据”分类；导入的主题写入 `themes/system/`，用户保存的主题写入 `themes/user/`。

主题是 CSS 包，不执行 JavaScript；完整格式、部件 ID、覆盖优先级和安装方式见 [THEMES.md](THEMES.md)。

## 侧边栏文件管理

侧边栏空白处（包括尚未打开文件夹时的空白区域）支持右键打开文件或打开文件夹；顶部原生“文件”菜单与欢迎页的打开入口保持不变。

打开一个或多个文件夹后，侧边栏按目录分别展示文件树。每次打开文件夹都会追加到列表中，同一路径不会重复；已打开目录会在重启后恢复。顶部搜索框跨所有已打开目录筛选，每个目录标题都有“新建”“刷新”“移除文件夹”按钮，文件树支持 Typora 式的右键菜单操作。

| 操作 | 入口 | 行为 |
| --- | --- | --- |
| 新建 Markdown 文件 | 右键文件夹或根目录 / 标题栏 `+` | 创建空文件；未写扩展名时补 `.md` |
| 新建文件夹 | 右键文件夹或根目录 / 标题栏 `+` | 创建文件夹，空文件夹也会出现在文件树中 |
| 重命名 | 右键文件或文件夹 | 文件未写扩展名时沿用原扩展名；也可以改成其他受支持的 Markdown / 文本扩展名 |
| 复制 / 剪切 / 粘贴 | 右键源文件或文件夹选择复制 / 剪切，再右键目标文件夹粘贴；聚焦文件树时也可用 `⌘/Ctrl+C`、`⌘/Ctrl+X`、`⌘/Ctrl+V` | 复制到已有同名条目的文件夹时自动追加“副本 / 副本 2”；剪切后粘贴等于移动到目标文件夹 |
| 拖拽移动 | 按住文件或文件夹，拖到另一个文件夹行或任一已打开文件夹标题 | 松开后移动到目标文件夹；拖入自身或子文件夹、目标已有同名条目时拒绝 |
| 在访达中显示 | 右键文件、文件夹或根目录 | macOS 显示为“在访达中显示”，其他系统为“在文件夹中显示” |
| 删除 | 右键文件或文件夹 | 弹出确认对话框后移到系统废纸篓；删除文件夹会连同内部内容一起移入 |
| 移除文件夹 | 文件夹标题栏 `FolderX` 图标 / 右键根目录 | 弹出确认对话框后，仅从侧边栏的打开目录中移除，不删除磁盘文件 |

文件管理范围限定在已打开的文件夹内（含其子目录），主进程会校验真实路径后再操作。重命名、移动或删除文件会同步更新 `recent_files`、`session.last_file` 与 `session.open_tabs`；受影响的页签会切换到新路径，删除当前页签时关闭该页签并切到相邻页签。重命名、移动或删除文件夹时，文件夹内部的阅读记录和页签也会一并同步；已打开的文件夹本身，以及包含已打开文件夹的上级目录，不能被重命名、移动或删除。

删除文件 / 文件夹与从侧边栏移除文件夹都会先弹出确认对话框；取消、点击遮罩或按 `Esc` 不会执行任何删除或移除操作。

复制 / 剪切使用应用内文件剪贴板，不写入系统剪贴板；键盘快捷键仅在文件树获得焦点且未聚焦搜索框时生效。粘贴到当前聚焦的文件夹；聚焦文件时，粘贴到该文件所在文件夹；没有任何文件树条目获得焦点时，粘贴到当前根文件夹。

文件树只展示文件夹和 Markdown / 文本文件；图片等其他类型文件可以在访达或文件管理器中查看，不会进入文件树。文件夹监听使用递归文件系统监听，如果平台不支持该能力，手动刷新和文件操作仍然可用。

## 快捷键

| 操作 | macOS | Windows / Linux |
| --- | --- | --- |
| 打开文件 | `⌘O` | `Ctrl+O` |
| 打开文件夹 | `⌘⇧O` | `Ctrl+Shift+O` |
| 保存当前文档 | `⌘S` | `Ctrl+S` |
| 切换侧边栏 | `⌘B` | `Ctrl+B` |
| 切换目录 | `⌘⇧L` | `Ctrl+Shift+L` |
| 切换原格式 / 视图格式 | `⌘/` | `Ctrl+/` |
| 设置 | `⌘,` | `Ctrl+,` |
| 搜索设置分类 | `⌘K` | `Ctrl+K` |
| 文件树：复制 / 剪切 / 粘贴 | `⌘C` / `⌘X` / `⌘V` | `Ctrl+C` / `Ctrl+X` / `Ctrl+V` |
| 关闭弹窗 | `Esc` | `Esc` |

## 配置文件

数据库文件名为 `markdown-reader.db`，存储在 Electron 的 `app.getPath('userData')` 目录中。可通过环境变量 `MD_READER_DATABASE_PATH` 覆盖完整路径。

常见默认位置：

| 系统 | 路径 |
| --- | --- |
| macOS | `~/Library/Application Support/InkRead/markdown-reader.db` |
| Windows | `%APPDATA%/InkRead/markdown-reader.db` |
| Linux | `~/.config/InkRead/markdown-reader.db` |

设置页签“数据”分类显示当前数据目录（默认即 `userData`）与主题目录，`markdown-reader.db` 位于数据目录下，未保存草稿缓存位于同级的 `drafts/` 目录，主题包位于同级的 `themes/` 目录（默认主题在 `default/`，已安装主题在 `system/`，用户主题在 `user/`）。界面只展示数据与缓存位置，不展示 SQLite 等实现细节。`userData` 目录固定使用英文名 `InkRead`，中英文界面切换不会改变数据或缓存路径。

每个已打开文件夹的标题右侧都提供刷新与“移除文件夹”按钮。移除会从侧边栏的打开目录列表中删除该文件夹（同步更新 `session.open_folders`）并停止监听，不会删除磁盘文件、最近阅读记录或已打开的文档页签，重启后也不会自动载入。启动时如果某个保存的文件夹已不存在，会自动从列表中剔除。

### 表结构

使用 SQL.js 读写标准 SQLite 文件，当前 schema 版本通过 `PRAGMA user_version = 1` 标记。

```sql
CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,        -- JSON 编码的配置值
  updated_at TEXT NOT NULL    -- ISO 8601 时间
);

CREATE TABLE recent_files (
  path TEXT PRIMARY KEY,      -- 文件绝对路径
  name TEXT NOT NULL,         -- 文件名
  last_opened_at INTEGER NOT NULL, -- Unix 毫秒时间戳
  scroll_ratio REAL NOT NULL DEFAULT 0 -- 阅读进度 0~1
);
```

`settings` 表中的键：

| 键 | 类型 | 说明 |
| --- | --- | --- |
| `theme` | `system` / `light` / `dark` | 未显式选用已安装或用户主题时的全局默认主题（跟随系统 / 浅色 / 深色）；显式选用其他主题时同步记录其固定外观 |
| `globalTheme` | string | 当前显式选用的全局主题 ID（`themes/system/` 已安装主题或 `themes/user/` 用户主题）；空字符串表示使用默认主题 |
| `partThemes` | object | 区域 ID 到来源主题 ID 的覆盖映射；来源可为默认主题 `light` / `dark`、已安装主题 ID 或用户主题 ID；空对象表示全部跟随全局主题。旧值 `default-light` / `default-dark` 读取时会自动归一为 `light` / `dark` |
| `fontFamily` | `sans` / `serif` / `mono` | 旧版正文字体偏好（保留兼容，不再由界面修改；字体现由主题定义） |
| `fontSize` | 14–24 | 字号（px） |
| `lineHeight` | 1.4–2.2 | 行高 |
| `contentWidth` | 620–1080 | 正文栏最大宽度（px） |
| `sidebarOpen` | boolean | 侧边栏开关 |
| `tocOpen` | boolean | 目录开关 |
| `language` | `zh` / `en` | 界面语言；默认 `zh` |
| `viewMode` | `edit` / `read` | 全局阅读 / 编辑模式：`edit` 为编辑模式、`read` 为阅读模式；默认 `edit` |
| `autoSave` | boolean | 编辑保存策略：`true` 为自动保存、`false` 为手动保存；默认 `true` |
| `session.last_file` | string \| null | 当前活动页签的文件路径 |
| `session.open_tabs` | string[]（JSON） | 打开的文档页签路径列表，按页签顺序保存 |
| `session.open_folders` | string[]（JSON） | 已打开的文件夹路径列表 |
| `window.bounds` | object | 窗口位置与尺寸 |

所有写入都会经过校验：枚举值不在允许范围内时忽略，数值会被限制在对应区间，非法配置回退为默认值。数据库损坏时，原文件会被备份为 `markdown-reader.db.corrupt-<时间戳>`，随后重新建立可用的配置文件。

## 安全与边界

- Electron 启用 `contextIsolation` 与 `sandbox`，关闭 `nodeIntegration`，渲染层只能通过 preload 暴露的有限 IPC 接口访问主进程能力。
- 页面使用 CSP 限制脚本与资源来源；Markdown 的原始 HTML 默认渲染，并在注入阅读视图前经过 DOMPurify 白名单清理：脚本、事件属性、表格以外的内联样式、`<style>`、表单与内嵌框架会被移除，同时保留 `mdlocal:` 本地图片、任务清单与表格对齐样式。可在设置中关闭“原生 HTML”，关闭后原始 HTML 按普通文本显示。
- 主题由主进程扫描 `themes/` 目录：校验 `theme.json`、CSS 相对路径与真实路径，限制在主题目录内；解析 `extends` 继承并拒绝缺失父主题或循环继承；主题样式、图片和字体通过受控的 `mdlocal://theme/...` 协议提供给渲染层，主题不执行 JavaScript。默认主题缺失、无效或继承无法解析时会从随包种子恢复，旧版种子和无效副本分别备份到隐藏的 `.legacy-...` / `.broken-...` 目录。
- frontmatter 使用 YAML 解析；顶层不是键值映射或 YAML 语法错误时，正文照常渲染并在元信息卡片中提示错误。
- Markdown 内相对链接与本地图片只能访问已经打开的文件夹及其子目录，路径解析后会校验真实路径，避免通过 `..` 或符号链接越界。
- 外部链接仅允许 `http`、`https`、`mailto`，统一交给系统浏览器；阅读窗口不会导航离开应用。
- 文件管理操作只允许作用于已打开的文件夹内（含其子目录），经过真实路径校验；已打开的文件夹本身及包含它们的上级目录不能被重命名、移动或删除，路径分隔符、隐藏文件名与跨平台保留名会被拒绝，删除需要二次确认并移到系统废纸篓。
- 不包含遥测、账号或后台网络请求。文档中显式引用的远程图片仍会按 Markdown 语义加载，并带上 `referrerpolicy="no-referrer"`。
- Markdown 写回只允许当前已打开的文档：主进程会校验目标仍属于打开中的文件、扩展名受支持且内容不超过 20 MB，保存后更新页签的修改时间与大小；未通过校验的路径不会写入磁盘。

## 项目结构

```text
SmartMarkdownReader/
├── electron/
│   ├── main.cjs          # 窗口、菜单、IPC、协议、文件监听
│   ├── i18n.cjs          # 主进程菜单、对话框与错误提示文案
│   ├── preload.cjs       # 渲染层安全桥
│   ├── database.cjs      # SQL.js 配置数据库
│   ├── drafts.cjs        # 未保存内容的本地草稿缓存
│   ├── files.cjs         # 文件读取、目录树、路径白名单
│   ├── file-operations.cjs # 新建、重命名、移动、复制、删除与名称校验
│   ├── settings.cjs      # 配置校验与默认值合并
│   ├── theme-store.cjs   # default/system/user 主题目录、迁移、默认主题升级/恢复、extends 解析、组合主题保存、校验与资源解析
│   └── constants.cjs     # 常量与限制
├── src/
│   ├── App.tsx           # 应用状态与交互编排
│   ├── components/       # 编辑器、阅读视图、侧边栏、工具栏、目录、设置与对话框等
│   ├── lib/              # Markdown 渲染、格式化、路径工具与界面文案
│   ├── themes/           # 主题部件契约、类型与 CSS 注入运行时
│   │   └── defaults/     # 默认主题种子 light / dark（释放到 themes/default；light 含 parts/*.css，dark extends light）
│   ├── types.ts          # 渲染层与 IPC 类型
│   └── styles.css        # 主题就绪前的令牌、重置、动画与启动/异常页关键兜底
├── assets/
│   └── icons/            # 应用图标源文件与 PNG / ICNS / ICO
├── tests/                # 单元测试与示例 Markdown
├── start.sh              # 启停脚本（init / start / stop / restart / status）
├── scripts/
│   ├── start.cjs         # 启动器（清理 ELECTRON_RUN_AS_NODE 后拉起 Electron）
│   ├── brand-dev-app.cjs # macOS 开发模式应用包名称与图标品牌化
│   └── smoke.cjs         # Electron 冒烟测试
├── THEMES.md             # 主题包格式、部件 ID 与覆盖规则
├── electron-builder.yml  # macOS DMG / Windows NSIS 打包配置
├── dist/renderer/        # 构建产物
├── release/              # 安装包产物（x64 / arm64 dmg、exe、blockmap）
├── package.json
└── vite.config.mts
```

## 已知限制

- 编辑模式提供所见即所得与阅读视图切换，并可用 `⌘/` / `Ctrl+/` 在原格式与视图格式之间切换；不提供导出或打印。编辑器内的图片上传按钮暂不可用，图片以相对路径或 URL 引用。
- 主题系统只支持 CSS 包，不加载 JavaScript 插件；原生窗口、系统菜单栏、原生文件对话框、原生 `<select>` 弹出列表以及 Mermaid 图内部配色不能完全由 CSS 控制。默认主题（`themes/default/`）与已安装主题（`themes/system/`）只读，界面不提供删除主题；需要手动移除已安装主题或用户主题时，分别删除 `themes/system/` 或 `themes/user/` 下对应文件夹后刷新即可。组合保存的用户主题为独立快照，来源 CSS 中引用的相对 `url(...)` 资源会复制到新主题并改写路径；CSS `@import` 链内再次引用的相对资源不会递归处理。
- 文件管理操作仅作用于已打开的文件夹内；移动或复制单个文章时不会自动改写正文中的相对路径，文章内依赖相对目录的图片 / 链接可能失效。
- 复制 / 剪切使用应用内文件剪贴板，不写入系统剪贴板，也不能粘贴到外部文件管理器；跨文件夹移动通过本次打开的应用完成。
- 原生文件选择对话框，以及拖放、菜单快捷键等桌面交互依赖 Electron 运行时；自动化冒烟测试覆盖了欢迎页、中英文切换与菜单同步、关于弹窗、设置页签、旧版主题目录迁移、默认主题释放与主题切换、已安装主题导入与只读行为、用户主题保存 / 修改 / 重命名、全局主题与按区域覆盖、默认所见即所得编辑与写回、编辑区右键格式菜单、原格式 / 视图格式切换、自动保存、手动保存、本地草稿缓存与异常退出恢复、未保存页签关闭确认、全局阅读 / 编辑模式切换、YAML frontmatter 保留、文件树、多目录恢复与逐个移除、目录、代码高亮、Mermaid 图表渲染、原生 HTML 渲染与注释隐藏 / 设置开关、本地图片、本地链接、多文档页签切换与关闭、新建 / 重命名 / 移动 / 复制粘贴 / 删除、文件树键盘快捷键、拖拽移动、实时监听、剪贴板、滚动位置与数据库持久化。
- 当前在 macOS x64 上完成构建与冒烟验证；Windows / Linux 使用相同的跨平台 API，但未在本机实际运行验证。Windows 安装包已在 macOS 上交叉构建并通过结构 / 哈希 / 图标 / 版本元数据校验，尚未在 Windows 真机上安装运行验证；Linux 未打包。macOS arm64 包已校验 arm64 架构、ad-hoc 签名、DMG 完整性与包内 `app.asar` 一致性，但本机为 Intel，未在 Apple Silicon 真机启动验证；x64 DMG 已从挂载卷实际启动验证通过。
- 当前 DMG 未使用 Developer ID 签名与公证：arm64 DMG 为 ad-hoc 签名，当前 x64 DMG 与 Windows EXE 未签名。macOS 对外分发需要 Developer ID 签名与公证，Windows 安装时会出现 SmartScreen 未知发布者提示；正式分发前需补充对应证书配置（electron-builder 的 `CSC_LINK` / `CSC_KEY_PASSWORD` 等）。
