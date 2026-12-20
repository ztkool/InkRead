const MARKDOWN_EXTENSIONS = ['md', 'markdown', 'mdown', 'mkd', 'mkdn', 'mdwn', 'txt'];

const IMAGE_MIME_TYPES = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.bmp': 'image/bmp',
  '.ico': 'image/x-icon',
  '.avif': 'image/avif',
};

const IGNORED_DIRECTORIES = new Set([
  'node_modules',
  'dist',
  'build',
  'coverage',
  '__pycache__',
  'venv',
  'out',
]);

const MAX_MARKDOWN_FILE_BYTES = 20 * 1024 * 1024;
const MAX_TREE_DEPTH = 12;
const MAX_TREE_ENTRIES = 4000;
const MAX_RECENT_FILES = 50;
const RECENT_FILES_RESPONSE_LIMIT = 24;

const DEFAULT_SETTINGS = Object.freeze({
  theme: 'system',
  globalTheme: '',
  partThemes: Object.freeze({}),
  fontFamily: 'serif',
  fontSize: 17,
  lineHeight: 1.8,
  contentWidth: 820,
  sidebarOpen: true,
  tocOpen: false,
  language: 'zh',
  viewMode: 'edit',
  autoSave: true,
  renderHtml: true,
});

const SETTING_LIMITS = Object.freeze({
  fontSize: { min: 14, max: 24, step: 1 },
  lineHeight: { min: 1.4, max: 2.2, step: 0.05 },
  contentWidth: { min: 620, max: 1080, step: 20 },
});

const ALLOWED_THEMES = new Set(['system', 'light', 'dark']);
const ALLOWED_FONT_FAMILIES = new Set(['sans', 'serif', 'mono']);
const ALLOWED_LANGUAGES = new Set(['zh', 'en']);
const ALLOWED_VIEW_MODES = new Set(['edit', 'read']);

module.exports = {
  ALLOWED_LANGUAGES,
  ALLOWED_FONT_FAMILIES,
  ALLOWED_THEMES,
  ALLOWED_VIEW_MODES,
  DEFAULT_SETTINGS,
  IGNORED_DIRECTORIES,
  IMAGE_MIME_TYPES,
  MARKDOWN_EXTENSIONS,
  MAX_MARKDOWN_FILE_BYTES,
  MAX_RECENT_FILES,
  MAX_TREE_DEPTH,
  MAX_TREE_ENTRIES,
  RECENT_FILES_RESPONSE_LIMIT,
  SETTING_LIMITS,
};
