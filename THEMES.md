# 主题插件

墨读的主题采用“宿主接口 + 数据目录主题包”的方式：一个主题就是一套完整外观，包含基础配色、各区域样式与内容样式（字体、标题、引用、列表、表格、代码等）。

- 宿主在 `src/themes/` 定义部件 ID、主题清单类型、解析与 CSS 注入运行时；两套默认主题的种子源放在 `src/themes/defaults/light`、`src/themes/defaults/dark`。
- 运行期主题位于应用数据目录的 `themes/` 下，分为三个目录：
  - `themes/default/`：内置默认主题 `light`、`dark`，只读，不可重命名或原地修改；
  - `themes/system/`：用户安装的主题（“导入主题…”写入这里），只读，可设为全局主题或区域来源；
  - `themes/user/`：用户自己编辑并保存的主题（“保存为用户习惯…”“保存修改到…”写入这里），可原地修改与重命名。
- 随包只带 `light`（默认浅色）、`dark`（默认深色）两套默认主题作为种子，启动时释放到 `themes/default/`。默认浅色主题包含全部 23 个区域的默认视觉样式；默认深色主题通过 `extends: "light"` 复用默认浅色的区域样式，只覆盖颜色令牌与遮罩。
- 宿主 `src/styles.css` 只保留主题加载前的关键兜底：令牌、重置、动画、启动 / 异常页与最小按钮图标样式；正常界面与全部区域样式均由主题包提供。
- 主题只提供 CSS，不执行 JavaScript，也不能改变文件访问、Markdown 解析或编辑器行为。

`themes/` 默认与 `markdown-reader.db`、`drafts/` 位于同一目录。macOS 下通常是 `~/Library/Application Support/InkRead/themes/`。设置页签“数据”分类会显示当前路径。

```
themes/
├── default/                # 内置默认主题（只读；ID 为 light / dark）
│   ├── light/
│   └── dark/
├── system/                 # 用户安装的主题（只读；导入写入这里）
│   └── ...
├── user/                   # 用户自己编辑并保存的主题（可修改、重命名）
│   └── ...
└── .legacy-* / .broken-*   # 迁移、升级与原地保存时保留的隐藏备份
```

## 默认主题与旧版迁移

`light`、`dark` 分别对应设置中的“浅色”和“深色”；“跟随系统”是解析模式，不是主题包，会按系统外观在 `light` 与 `dark` 之间切换。默认主题的 ID 为 `light` / `dark`（不再使用 `default-` 前缀），固定在 `themes/default/` 下。

- 种子源 `src/themes/defaults/light`：`theme.css` 保存浅色令牌（含字体变量 `--markdown-font`、`--markdown-heading-font`），`parts/*.css` 按 23 个区域拆出默认样式，`theme.json` 的 `parts` 记录区域到文件的映射（少数区域拆成多个文件，如编辑器、设置页签）。设置页签样式在 `parts/overlay-settings.css` 中。
- 种子源 `src/themes/defaults/dark`：只带深色令牌 `theme.css` 和 3 个覆盖遮罩 / 阴影的区域文件（`overlay.settings`、`overlay.file-dialog`、`overlay.drop`），其余区域通过 `"extends": "light"` 继承。
- 两套种子版本为 `2.2.0`、`seedRevision` 为 `4`。修改默认浅色的区域样式会同时影响浅色与深色；如需独立外观，请另存为用户主题。

应用启动和刷新主题列表时：

- 缺少 `default/light` / `default/dark` 会从随包种子重新复制。
- 默认主题清单或引用的 CSS 文件无效、或 `extends` 无法解析时，旧目录备份为 `themes/.broken-<light|dark>-<时间戳>`，再恢复默认版本。
- 默认主题的 `seedRevision` 与随包种子不一致时（应用升级了默认样式），旧目录备份为 `themes/.legacy-<light|dark>-<时间戳>` 后重新释放；保留相同 `seedRevision` 的合法修改会继续保留。
- 旧版目录会自动迁移（幂等）：扁平根目录下的 `default-light` / `default-dark`、上一版 `system/default-light` / `system/default-dark` 迁入 `default/light`、`default/dark`；扁平根目录中其他可解析主题迁入 `user/`；上一版 `system/` 中其他已安装主题保留在 `system/`；`user/` 保持不变。目标已存在时，旧目录备份为根下 `.legacy-<原目录名>-<时间戳>`；根下已有的旧 `.legacy-default-*` 备份不被删除。
- 用户/已安装主题清单中若仍写着旧 `extends` 值（`default-light` / `default-dark`），解析时按 `light` / `dark` 处理，迁移时尽量改写为新 ID。
- 扫描覆盖 `default/`、`system/`、`user/` 下以 `.` 之外的合法名称命名的文件夹；隐藏备份、`.DS_Store` 等非目录条目会被忽略。若出现重复 ID，优先级为 `default` → `system` → `user`，后者被忽略并告警。

## 主题包格式

一个主题是 `default/`、`system/` 或 `user/` 下的一个文件夹，文件夹名就是主题 ID。文件夹内必须有 `theme.json`：

```json
{
  "name": "我的主题",
  "description": "只覆盖侧边栏和正文",
  "version": "1.0.0",
  "appearance": "light",
  "parts": {
    "base.tokens": ["tokens.css"],
    "chrome.sidebar": ["parts/sidebar.css"],
    "content.markdown": ["parts/markdown.css"]
  }
}
```

字段说明：

- `name`：必填，显示名称。用户主题名称需唯一（不区分大小写，且不能与任何默认 / 已安装 / 其他用户主题同名），不超过 40 个字符，不能占用“跟随系统 / 浅色 / 深色”及默认主题名称。
- `description`、`version`：可选。
- `appearance`：可选，`light` 或 `dark`。默认主题固定为对应外观；其他主题使用固定外观，未填写时按 `extends` 链继承，仍无法确定则按 `light` 处理。“跟随系统”仅用于全局选择，不会写入主题；保存跟随系统主题时，会把当前系统外观固定进新主题。
- `extends`：可选，父主题 ID，可引用任意目录中已安装的主题。填入后继承父主题所有区域的 CSS，再追加本主题自有区域的 CSS；循环继承或缺少父主题的主题会被忽略。默认深色主题即通过 `"extends": "light"` 继承默认浅色。旧版 `default-light` / `default-dark` 作为别名兼容，解析为 `light` / `dark`。保存组合主题 / 原地修改时，结果会展开为不依赖父主题的独立快照。
- `parts`：必填。键是下面的区域 ID，值是该区域对应的相对 CSS 文件路径数组，按数组顺序加载。主题可以只提供其中任意几个区域；未提供的区域由加载时的底层（默认主题 / 全局主题）补齐。
- 父主题与子主题都提供同一区域时，父主题的文件先加载，子主题的同区域文件追加在后；可在子主题中用更具体的选择器或 `!important` 覆盖父主题。
- CSS 路径必须位于主题文件夹内，使用 `/` 分隔，不能是绝对路径、不能包含 `..`，文件名必须以 `.css` 结尾。
- 主题文件夹名不能以 `.` 开头，不能包含 `/`、`\`，长度不超过 128。`light`、`dark` 是默认主题保留 ID（旧别名 `default-light`、`default-dark` 同样保留），系统/用户主题不能使用这些 ID。
- 字体、图片等资源可以放在主题文件夹内，在 CSS 中用相对路径引用，例如 `url("assets/background.png")`。通过“保存为用户习惯 / 保存修改”生成的组合主题会内联来源 CSS 文本，并把来源 CSS 中引用的相对 `url(...)` 资源复制到新主题的 `assets/<来源主题 ID>/...` 下，再改写为相对生成 CSS 的路径，因此生成后的主题仍可独立使用这些资源。
- `seedRevision` 是默认主题种子升级用的内部字段；普通用户主题无需填写。
- 默认主题（`default/`）与用户安装主题（`system/`）由应用视为只读；只有 `user/` 下的主题会被应用原地修改、重命名。

## 部件 ID

下面的 ID 是宿主提供给主题的扩展点。每个区域可以单独选择来源主题；主题包只提供自己关心的区域即可。

| 部件 ID | 中文名称 | 主要 CSS 入口 |
| --- | --- | --- |
| `base.tokens` | 设计令牌 | `:root` 变量（含 `--markdown-font`、`--markdown-heading-font` 等） |
| `base.controls` | 基础控件 | `.icon-button`、`.primary-button`、`.secondary-button`、`.danger-button`、`.select-input`、`.switch`、`.range-input` |
| `base.brand` | 品牌标识 | `.logo-mark`（各区域品牌文字见对应区域） |
| `chrome.shell` | 应用外壳 | `.app`、`.app-body` |
| `chrome.toolbar` | 顶栏 | `.toolbar` |
| `chrome.sidebar` | 侧边栏 | `.sidebar`、`.folder-section`、`.tree`、`.sidebar-footer` |
| `chrome.tabs` | 文档标签栏 | `.document-tabs`、`.document-tab` |
| `chrome.workspace` | 工作区 | `.workspace`、`.workspace-body`、`.is-busy` |
| `content.welcome` | 欢迎页 | `.welcome`、`.welcome-*`、`.recent-*`、`kbd` |
| `content.reader` | 阅读视图外框 | `.reader-shell`、`.reader-scroll`、`.document-meta`、`.reading-progress`、`.back-to-top` |
| `content.markdown` | 阅读正文 | `.markdown-body` 及其标题、列表、表格、代码块、Mermaid 等元素 |
| `content.editor` | 编辑视图 | `.editor-shell`、`.milkdown`、`.ProseMirror`、Crepe 子组件、自定义 HTML 节点 |
| `content.source-editor` | 源码视图 | `.source-editor-shell` |
| `content.toc` | 目录面板 | `.toc-panel` |
| `content.frontmatter` | Frontmatter 卡片 | `.frontmatter-card` |
| `overlay.settings` | 设置页签 | `.settings-tab-view`、`.settings-panel`、`.theme-card`、`.settings-modal-backdrop`、`.settings-modal` 等 |
| `overlay.file-dialog` | 文件操作弹窗 | `.dialog-backdrop`、`.action-dialog` |
| `overlay.unsaved-dialog` | 未保存确认弹窗 | `.action-dialog.unsaved-dialog` |
| `overlay.about-dialog` | 关于弹窗 | `.about-dialog` |
| `overlay.context-menu` | 右键菜单 | `.context-menu` |
| `overlay.toasts` | Toast 通知 | `.toast-region`、`.toast` |
| `overlay.drop` | 拖放覆盖层 | `.drop-overlay` |
| `system.boot-fatal` | 启动 / 异常页 | `.boot-screen`、`.fatal-screen` |

主题 CSS 直接作用在宿主 DOM 上，运行时不会自动为它加选择器作用域，也不会阻止它匹配其他区域。请用上表中的入口和现有类名写选择器；需要优先级时使用更具体的选择器或 `!important`。

默认浅色主题的完整文件归属以 `src/themes/defaults/light/theme.json` 为准。有些选择器会跨区域共用，例如 `.dialog-backdrop` 同时用于文件弹窗与关于弹窗，`.primary-button` 是所有区域共用的基础控件。

### 区域来源与令牌作用域

当某个区域选择另一个来源主题时，该区域不再加载基础外观与全局主题中此区域的 CSS；宿主改为加载来源主题**自身外观对应的默认主题兜底层**（`default/light` 或 `default/dark`，与来源继承链重复的文件会去重）与来源主题在该区域的 CSS 文件，并把来源主题的**有效设计令牌**作用到该区域的主要根选择器上（映射见 `src/themes/part-scopes.json`，例如侧边栏 `.sidebar`、顶栏 `.toolbar`、阅读正文 `.markdown-body`、设置页签 `.settings-tab-view` / `.settings-modal-backdrop` / `.settings-modal`）。这样来源主题的颜色、强调色、字体与区域规则会完整生效，不会残留全局主题的规则。`base.tokens` 区域是例外：它参与令牌合并（基础外观令牌 → 全局主题令牌 → 来源主题令牌），不做根选择器作用域，也不跳过基础 / 全局层。

`src/themes/part-scopes.json` 同时用于运行期预览与组合主题物化（生成的主题会把对应令牌作用域块写入该区域的 CSS 文件开头）。

令牌作用域块还会写入 `--theme-scope-bg: var(--bg)`；内容区域（欢迎页、阅读视图、正文、编辑视图、源码视图）的根节点在默认主题中以 `var(--theme-scope-bg, transparent)` 作为背景。这样深色全局主题下把正文或阅读区域覆盖为浅色主题时，来源背景会一并生效，文字保持可读；未覆盖时保持透明，不影响原有界面背景。`light` / `dark` 默认主题与 `system/` 已安装主题作为来源时同样适用。

## 主题选择与优先级

设置页签“主题”页按三组展示主题卡片：

1. **默认主题**：跟随系统 → 浅色（`light`）→ 深色（`dark`），来自 `themes/default/`，只读。
2. **已安装主题**：来自 `themes/system/`，只读；可设为全局主题或区域来源，不能重命名或原地修改。
3. **用户主题**：来自 `themes/user/`，可原地修改与重命名。

- 选中全局卡片：立即应用整站外观。跟随系统按系统外观解析为 `light` 或 `dark`；浅色 / 深色固定使用对应默认主题；已安装 / 用户主题使用其固定外观与完整样式。切换全局会清空当前所有区域覆盖（点击当前已选卡片不会清空）。
- 按区域覆盖：每个区域可选“跟随全局主题 / 默认浅色（`light`）/ 默认深色（`dark`）/ 已安装主题 / 用户主题”（不提供按区域的“跟随系统”）。各区域独立选择，不随全局卡片切换自动改变；修改立即预览。覆盖作为临时组合保存在设置中，关闭设置页签不丢失，重启后按已保存设置恢复。
- 本地预览与保存：覆盖只是在当前全局主题上叠加。全局为默认主题或已安装主题时，操作条提示“临时主题 · 只能另存为用户主题”，只能“恢复全局”或“保存为用户习惯…”；全局为用户主题时，可“放弃修改”“另存为用户习惯…”或“保存修改到「…」”。默认与已安装主题永远不会被原地修改。

样式加载顺序从低到高为：

1. Crepe 自带的编辑器基础主题。
2. 宿主保留的关键兜底 CSS（重置、动画与主题就绪前的启动 / 异常页；正常界面由主题接管）。
3. 全局基础外观对应的默认主题包（`default/light` 或 `default/dark`；默认深色继承默认浅色再覆盖）。
4. 全局显式选用的已安装 / 用户主题（若当前选择的是其他主题）。
5. 各区域覆盖（取代该区域此前的基础 / 全局层）：先写入来源主题的令牌作用域块，再加载该来源外观的默认主题兜底层与该来源在该区域的 CSS 文件。

同一区域上，后加载的主题覆盖前面的同优先级规则；主题 `extends` 时，父主题文件先于子主题自有文件加载；没有主题提供 CSS 的区域继续继承上一层。

设置变化后主题会立即重新解析；设置页签每次打开以及点击“数据 → 刷新”会重新扫描 `themes/`，文件内容变化时重新加载对应 CSS。

## 保存、修改与重命名

- **保存为用户习惯… / 另存为用户习惯…**：把当前“全局主题 + 各区域覆盖”的最终样式物化为一个新的用户主题包，写入 `themes/user/custom-<时间戳>/`，并自动成为当前全局主题；原主题不受影响。全局可以是默认主题、已安装主题或用户主题；若全局是已安装主题，新主题会保存其所选外观与完整样式快照。新主题为独立快照、不依赖来源主题后续变化，`theme.json` 不写 `extends`；`parts` 为 23 个区域各一个文件，`tokens.css` 为最终令牌。未覆盖区域保存“基础外观兜底 + 全局主题”的 CSS；被覆盖区域保存“来源主题外观的默认兜底 + 来源主题 CSS”，并在文件开头写入来源主题的令牌作用域块，与预览结果一致。
- **保存修改到「A」**：仅当当前全局为 `themes/user/` 下的用户主题 A 且存在覆盖时可用。应用把 A 当前展开后的全部区域样式与覆盖来源重新物化为 A 的新包（`name`、`description`、`version`、`appearance` 与 ID 保持不变），旧包备份为 `user/.legacy-<id>-<时间戳>` 后再替换；随后清空覆盖。默认主题与已安装主题永不提供此操作。
- **重命名**：仅用户主题卡片提供铅笔按钮；只写回 `theme.json` 的 `name`，ID、文件夹、样式与引用关系不变。默认与已安装主题没有重命名入口。
- 保存组合主题时，来源 CSS 中引用的相对 `url(...)` 资源会被复制并改写路径（见“主题包格式”）；CSS `@import` 引入的样式文件不会递归改写其中再次引用的相对资源，主题需要复杂资源组织时建议直接以文件夹形式放入 `themes/system/` 或 `themes/user/`。
- 覆盖与保存的流程、按钮文案与校验规则由设置页签和主进程共同保证；主进程对 `default/` 与 `system/` 主题的 update / rename 一律返回 `read-only` 错误。

## 安装与移除

- 设置 → 数据 → “导入主题…”：选择一个已经按上述格式组织的主题文件夹，应用会将其复制到 `themes/system/`（“已安装主题”）。若同名文件夹已存在于 `default/`、`system/` 或 `user/`，会提示已安装；父主题需已安装且可解析（`extends` 可指向三组目录中的任意已有主题）。
- “打开主题目录”：直接打开应用数据目录下的 `themes/`，也可以手动复制、编辑或删除主题文件夹。
- “刷新”：重新扫描三个主题目录。
- 当前没有主题卸载按钮；删除 `themes/system/` 下的已安装主题或 `themes/user/` 下的用户主题文件夹后点击“刷新”即可。默认主题位于 `themes/default/`，界面与主进程均不会修改或删除它们。若删除的主题仍被全局主题或区域覆盖引用，设置里会显示“未找到主题”，重新选择即可；若删除的是其他主题的 `extends` 父主题，依赖它的子主题会在刷新时被忽略（组合保存的主题已展开，不受影响）。
- 主题文件夹名（ID）同时用于 `extends`、区域覆盖与资源 URL，必须在三个目录中全局唯一；`light`、`dark`（及旧别名 `default-light`、`default-dark`）为默认主题保留。

## 示例

用户自定义主题（放在 `themes/user/brick-sidebar/`，可原地修改）：

```json
{
  "name": "砖红侧栏",
  "description": "只改强调色与侧边栏",
  "version": "1.0.0",
  "appearance": "light",
  "parts": {
    "base.tokens": ["tokens.css"],
    "chrome.sidebar": ["sidebar.css"]
  }
}
```

`tokens.css`：

```css
:root {
  --accent: #c45a2d;
  --markdown-font: var(--font-serif);
  --markdown-heading-font: var(--font-serif);
}
```

`sidebar.css`：

```css
.sidebar {
  background: #efe7db;
}
```

安装主题（放在 `themes/system/aurora/`，只读，可由“导入主题…”复制进来）：

```json
{
  "name": "远山安装",
  "description": "安装到 system 的只读主题，继承默认浅色并覆盖深色令牌与设置页签底色",
  "version": "1.0.0",
  "appearance": "dark",
  "extends": "light",
  "parts": {
    "base.tokens": ["dark-tokens.css"],
    "overlay.settings": ["dark-settings.css"]
  }
}
```

`dark-tokens.css` 写 `:root { ... }` 覆盖令牌；`dark-settings.css` 可写 `.settings-tab-view`、`.settings-panel`、`.settings-card`、`.settings-modal-backdrop`、`.settings-modal` 等覆盖规则。`base.tokens` 会先加载默认浅色的浅色令牌，再追加这里的深色令牌。若要修改已安装主题，选中它并配置区域覆盖后“保存为用户习惯…”，新主题会写入 `themes/user/`。

组合保存出的用户主题（不写 `extends`，可继续编辑）：

```json
{
  "name": "晨雾书房",
  "description": "由「青岚」组合保存，含 1 处区域覆盖。",
  "version": "1.0.0",
  "appearance": "light",
  "parts": {
    "base.tokens": ["tokens.css"],
    "chrome.sidebar": ["parts/chrome-sidebar.css"],
    "content.markdown": ["parts/content-markdown.css"]
  }
}
```

实际保存的 `parts` 会包含全部 23 个区域；被覆盖区域的 CSS 开头带来源主题的令牌作用域块。

## 运行期架构

- `src/themes/parts.ts`：区域契约与稳定 ID。
- `src/themes/types.ts`：主题清单、描述符（`scope`：`default` / `system` / `user`；`appearance`、`tokens`）、保存 / 重命名请求与结果类型。
- `src/themes/part-scopes.json`：区域根选择器映射，用于按区域作用来源主题令牌。
- `src/themes/runtime/theme-plan.ts`：按全局选择（跟随系统 / 默认 / 已安装 / 用户主题）与区域覆盖计算 CSS 层；区域覆盖会生成令牌作用域层，并跳过基础 / 全局层中的对应区域；兼容旧 `default-light` / `default-dark` 引用。
- `src/themes/runtime/useThemeRuntime.ts`：加载 `<link>` CSS 与令牌作用域 `<style>`、等待基础主题就绪、管理 `data-theme` 与清理旧层。
- `electron/theme-store.cjs`：`default/` / `system/` / `user/` 目录管理、旧目录迁移、默认主题释放 / 升级 / 修复、清单校验、`extends` 解析与别名、令牌提取、组合主题物化（create / update / rename，含相对 `url(...)` 资源复制与路径改写）、路径约束、安装复制和资源解析。
- `src/themes/defaults/light/` 与 `src/themes/defaults/dark/`：默认主题种子；启动时由 theme-store 释放到 `themes/default/light`、`themes/default/dark`。
- 启动时由 [theme-store.cjs](electron/theme-store.cjs) 读取 `src/themes/defaults/`；electron 目录只保留主题存储 / 校验 / 物化 / 安装逻辑，不再保存主题文件。
- `src/styles.css`：主题就绪前的关键兜底样式；不再承载正常界面的区域视觉样式。

渲染层只接收主进程返回的主题描述符和 `mdlocal://theme/...` CSS 地址；文件系统访问、清单校验、组合物化与资源白名单都在主进程完成。

当前项目尚未配置打包流程；后续接入打包时，需要把 `src/themes/defaults/` 一并带入应用资源，主进程才能在首次启动或恢复默认主题时读取种子。

## 能力边界

- 主题是纯 CSS 插件，不执行 JavaScript，不提供任意功能扩展能力。
- 原生窗口边框、系统菜单栏、系统文件对话框、原生 `<select>` 弹出列表由操作系统绘制，CSS 主题不能完全控制。
- Mermaid 图内部节点和连线由 Mermaid 自身的主题生成；外部 CSS 可以改变容器和部分可见元素，完整控制图内配色需要后续增加 Mermaid 主题配置。
- 应用图标和 Lucide 图标的矢量路径不能仅靠 CSS 替换，主题可以改颜色、尺寸与滤镜。
- 默认浅色主题承载全部 23 个区域的默认视觉 CSS；默认深色主题通过 `extends` 复用默认浅色，仅覆盖令牌与遮罩。两者共享默认视觉文件，若需要完全独立的深色样式，请另存为用户主题。
- 启动 / 异常页在主题就绪前使用宿主关键兜底样式；主题就绪后的异常页以及正常界面由主题样式控制。
- 组合主题是 CSS、令牌与相对 `url(...)` 资源的独立快照；CSS `@import` 链内再次引用的相对资源不会被递归处理。当前界面不提供删除主题的按钮，也不提供直接编辑 CSS / 令牌的源码编辑器；已安装主题和用户主题可通过文件管理器手动移除后刷新。
