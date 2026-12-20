const {
  ALLOWED_LANGUAGES,
  ALLOWED_FONT_FAMILIES,
  ALLOWED_THEMES,
  ALLOWED_VIEW_MODES,
  DEFAULT_SETTINGS,
  SETTING_LIMITS,
} = require('./constants.cjs');

const LEGACY_DEFAULT_THEME_ALIASES = Object.freeze({
  'default-light': 'light',
  'default-dark': 'dark',
});
const DEFAULT_THEME_IDS = new Set([
  'light',
  'dark',
  'default-light',
  'default-dark',
]);

function normalizeThemeReference(themeId) {
  if (typeof themeId !== 'string') {
    return themeId;
  }
  return LEGACY_DEFAULT_THEME_ALIASES[themeId] ?? themeId;
}

function normalizeNumber(value, limits) {
  const number = Number(value);
  if (!Number.isFinite(number)) {
    return undefined;
  }
  const clamped = Math.min(limits.max, Math.max(limits.min, number));
  const steps = Math.round((clamped - limits.min) / limits.step);
  return Number((limits.min + steps * limits.step).toFixed(2));
}

function isUsableThemeId(value) {
  if (typeof value !== 'string' || !value) {
    return false;
  }
  if (value !== value.trim() || value.length > 128) {
    return false;
  }
  if (value === '.' || value === '..' || value.startsWith('.')) {
    return false;
  }
  return !value.includes('/') && !value.includes('\\') && !value.includes('\0');
}

function sanitizePartThemes(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return undefined;
  }
  const sanitized = {};
  for (const [partId, themeId] of Object.entries(value)) {
    const normalizedThemeId = normalizeThemeReference(themeId);
    if (
      !/^[a-z][a-z0-9.-]{0,63}$/.test(partId) ||
      !isUsableThemeId(normalizedThemeId)
    ) {
      continue;
    }
    sanitized[partId] = normalizedThemeId;
  }
  return sanitized;
}

function sanitizeSettingsPatch(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return {};
  }

  const sanitized = {};

  if (typeof input.theme === 'string' && ALLOWED_THEMES.has(input.theme)) {
    sanitized.theme = input.theme;
  }

  if (typeof input.globalTheme === 'string') {
    if (input.globalTheme === '') {
      sanitized.globalTheme = '';
    } else if (
      !DEFAULT_THEME_IDS.has(input.globalTheme) &&
      isUsableThemeId(input.globalTheme)
    ) {
      sanitized.globalTheme = input.globalTheme;
    }
  }

  const partThemes = sanitizePartThemes(input.partThemes);
  if (partThemes !== undefined) {
    sanitized.partThemes = partThemes;
  }

  if (typeof input.fontFamily === 'string' && ALLOWED_FONT_FAMILIES.has(input.fontFamily)) {
    sanitized.fontFamily = input.fontFamily;
  }

  for (const key of ['fontSize', 'lineHeight', 'contentWidth']) {
    const normalized = normalizeNumber(input[key], SETTING_LIMITS[key]);
    if (normalized !== undefined) {
      sanitized[key] = normalized;
    }
  }

  if (typeof input.sidebarOpen === 'boolean') {
    sanitized.sidebarOpen = input.sidebarOpen;
  }

  if (typeof input.tocOpen === 'boolean') {
    sanitized.tocOpen = input.tocOpen;
  }

  if (typeof input.language === 'string' && ALLOWED_LANGUAGES.has(input.language)) {
    sanitized.language = input.language;
  }

  if (typeof input.autoSave === 'boolean') {
    sanitized.autoSave = input.autoSave;
  }

  if (typeof input.viewMode === 'string' && ALLOWED_VIEW_MODES.has(input.viewMode)) {
    sanitized.viewMode = input.viewMode;
  }

  if (typeof input.renderHtml === 'boolean') {
    sanitized.renderHtml = input.renderHtml;
  }

  return sanitized;
}

function resolveSettings(storedSettings) {
  return {
    ...DEFAULT_SETTINGS,
    partThemes: {},
    ...sanitizeSettingsPatch(storedSettings),
  };
}

module.exports = {
  resolveSettings,
  sanitizeSettingsPatch,
};
