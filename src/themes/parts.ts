export type ThemePartGroup = 'base' | 'chrome' | 'content' | 'overlay' | 'system';

export interface ThemePartLabel {
  zh: string;
  en: string;
}

export const THEME_PARTS = [
  { id: 'base.tokens', label: { zh: '设计令牌', en: 'Design tokens' }, group: 'base' },
  { id: 'base.controls', label: { zh: '基础控件', en: 'Base controls' }, group: 'base' },
  { id: 'base.brand', label: { zh: '品牌标识', en: 'Brand' }, group: 'base' },
  { id: 'chrome.shell', label: { zh: '应用外壳', en: 'App shell' }, group: 'chrome' },
  { id: 'chrome.toolbar', label: { zh: '顶栏', en: 'Toolbar' }, group: 'chrome' },
  { id: 'chrome.sidebar', label: { zh: '侧边栏', en: 'Sidebar' }, group: 'chrome' },
  { id: 'chrome.tabs', label: { zh: '文档标签栏', en: 'Document tabs' }, group: 'chrome' },
  { id: 'chrome.workspace', label: { zh: '工作区', en: 'Workspace' }, group: 'chrome' },
  { id: 'content.welcome', label: { zh: '欢迎页', en: 'Welcome' }, group: 'content' },
  { id: 'content.reader', label: { zh: '阅读视图外框', en: 'Reader shell' }, group: 'content' },
  { id: 'content.markdown', label: { zh: '阅读正文', en: 'Markdown content' }, group: 'content' },
  { id: 'content.editor', label: { zh: '编辑视图', en: 'Editor' }, group: 'content' },
  {
    id: 'content.source-editor',
    label: { zh: '源码视图', en: 'Source editor' },
    group: 'content',
  },
  { id: 'content.toc', label: { zh: '目录面板', en: 'Contents panel' }, group: 'content' },
  {
    id: 'content.frontmatter',
    label: { zh: 'Frontmatter 卡片', en: 'Frontmatter card' },
    group: 'content',
  },
  { id: 'overlay.settings', label: { zh: '设置面板', en: 'Settings' }, group: 'overlay' },
  {
    id: 'overlay.file-dialog',
    label: { zh: '文件操作弹窗', en: 'File dialogs' },
    group: 'overlay',
  },
  {
    id: 'overlay.unsaved-dialog',
    label: { zh: '未保存确认弹窗', en: 'Unsaved dialog' },
    group: 'overlay',
  },
  {
    id: 'overlay.about-dialog',
    label: { zh: '关于弹窗', en: 'About dialog' },
    group: 'overlay',
  },
  {
    id: 'overlay.context-menu',
    label: { zh: '右键菜单', en: 'Context menu' },
    group: 'overlay',
  },
  { id: 'overlay.toasts', label: { zh: 'Toast 通知', en: 'Toasts' }, group: 'overlay' },
  { id: 'overlay.drop', label: { zh: '拖放覆盖层', en: 'Drop overlay' }, group: 'overlay' },
  {
    id: 'system.boot-fatal',
    label: { zh: '启动 / 异常页', en: 'Boot / fatal screens' },
    group: 'system',
  },
] as const satisfies readonly ThemePartDefinition[];

export type ThemePartId = (typeof THEME_PARTS)[number]['id'];

export interface ThemePartDefinition {
  id: string;
  label: ThemePartLabel;
  group: ThemePartGroup;
}

export const THEME_PART_IDS = THEME_PARTS.map((part) => part.id);

export const THEME_PART_ID_SET = new Set<string>(THEME_PART_IDS);

export const THEME_PART_GROUPS: readonly ThemePartGroup[] = [
  'base',
  'chrome',
  'content',
  'overlay',
  'system',
];
