const fs = require('node:fs');
const path = require('node:path');
const { IMAGE_MIME_TYPES } = require('./constants.cjs');
const PART_SCOPES = require('../src/themes/part-scopes.json');

const THEME_MANIFEST_NAME = 'theme.json';
const DEFAULT_SCOPE = 'default';
const SYSTEM_SCOPE = 'system';
const USER_SCOPE = 'user';
const THEME_SCOPES = [DEFAULT_SCOPE, SYSTEM_SCOPE, USER_SCOPE];
const DEFAULT_THEME_DIRECTORY = 'default';
const SYSTEM_THEME_DIRECTORY = 'system';
const USER_THEME_DIRECTORY = 'user';
const DEFAULT_THEME_SCHEMES = new Map([
  ['light', 'light'],
  ['dark', 'dark'],
]);
const LEGACY_DEFAULT_THEME_ALIASES = new Map([
  ['default-light', 'light'],
  ['default-dark', 'dark'],
]);
const RESERVED_THEME_IDS = new Set([
  'light',
  'dark',
  'default-light',
  'default-dark',
  'default',
  'system',
  'user',
]);
const APPEARANCES = new Set(['light', 'dark']);
const MAX_THEME_NAME_LENGTH = 40;
const CUSTOM_THEME_ID_PREFIX = 'custom-';
const RESERVED_THEME_NAME_LABELS = [
  '跟随系统',
  '浅色',
  '深色',
  'follow system',
  'light',
  'dark',
];
const PART_IDS = Object.keys(PART_SCOPES);
const PART_ID_SET = new Set(PART_IDS);
const THEME_ASSET_MIME_TYPES = {
  ...IMAGE_MIME_TYPES,
  '.css': 'text/css; charset=utf-8',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.eot': 'application/vnd.ms-fontobject',
};

class ThemeStoreError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'ThemeStoreError';
    this.code = code;
  }
}

class ThemeResolveError extends Error {
  constructor(reason) {
    super(reason);
    this.name = 'ThemeResolveError';
    this.reason = reason;
  }
}

function errorMessage(error) {
  return error instanceof Error ? error.message : String(error);
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function normalizeThemeId(value) {
  if (typeof value !== 'string') {
    return value;
  }
  return LEGACY_DEFAULT_THEME_ALIASES.get(value) ?? value;
}

function isPathInside(parent, candidate) {
  const relative = path.relative(parent, candidate);
  return Boolean(relative) && !relative.startsWith('..') && !path.isAbsolute(relative);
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

function splitThemeRelativePath(value) {
  if (typeof value !== 'string' || !value) {
    return null;
  }
  if (value.includes('\0') || value.includes('\\') || path.posix.isAbsolute(value)) {
    return null;
  }
  const segments = value.split('/');
  if (
    segments.some(
      (segment) =>
        !segment ||
        segment === '.' ||
        segment === '..' ||
        segment.includes(':'),
    )
  ) {
    return null;
  }
  return segments;
}

function resolveThemeFile(themeRoot, relativePath) {
  const segments = splitThemeRelativePath(relativePath);
  if (!segments) {
    return null;
  }
  const resolved = path.resolve(themeRoot, ...segments);
  if (!isPathInside(themeRoot, resolved)) {
    return null;
  }
  try {
    const real = fs.realpathSync(resolved);
    if (!isPathInside(themeRoot, real) || !fs.statSync(real).isFile()) {
      return null;
    }
    return real;
  } catch {
    return null;
  }
}

function encodeThemePath(relativePath) {
  const segments = splitThemeRelativePath(relativePath);
  if (!segments) {
    return null;
  }
  return segments.map((segment) => encodeURIComponent(segment)).join('/');
}

function buildThemeUrl(themeId, relativePath, version) {
  const encodedPath = encodeThemePath(relativePath);
  if (!encodedPath) {
    return null;
  }
  const suffix = version ? `?v=${encodeURIComponent(version)}` : '';
  return `mdlocal://theme/${encodeURIComponent(themeId)}/${encodedPath}${suffix}`;
}

function buildLayerUrl(layer) {
  let version = '';
  try {
    const stat = fs.statSync(layer.filePath);
    version = `${Math.trunc(stat.mtimeMs)}-${stat.size}`;
  } catch {
    version = '';
  }
  return buildThemeUrl(layer.themeId, layer.relativePath, version);
}

function reserveHiddenPath(parentDirectory, prefix, label) {
  const stamp = Date.now();
  for (let attempt = 0; attempt < 1000; attempt += 1) {
    const suffix = attempt === 0 ? '' : `-${attempt + 1}`;
    const candidate = path.join(parentDirectory, `${prefix}-${label}-${stamp}${suffix}`);
    if (!fs.existsSync(candidate)) {
      return candidate;
    }
  }
  throw new ThemeStoreError(
    'operation-failed',
    `Unable to allocate a hidden ${prefix} directory for ${label}.`,
  );
}

function extractTokensFromCss(cssText) {
  const tokens = {};
  if (typeof cssText !== 'string' || !cssText) {
    return tokens;
  }
  const stripped = cssText.replace(/\/\*[\s\S]*?\*\//g, '');
  const pattern = /(--[A-Za-z0-9_-]+)\s*:\s*([^;{}]+?)\s*(?=;|})/g;
  let match;
  while ((match = pattern.exec(stripped)) !== null) {
    const name = match[1];
    const value = match[2].replace(/\s+/g, ' ').trim();
    if (value) {
      tokens[name] = value;
    }
  }
  return tokens;
}

function mergeTokens(...maps) {
  const merged = {};
  for (const map of maps) {
    if (!map) {
      continue;
    }
    for (const [name, value] of Object.entries(map)) {
      if (typeof value === 'string') {
        merged[name] = value;
      }
    }
  }
  return merged;
}

function parseThemeDirectory(themeDirectory, { requiredParts = [] } = {}) {
  let themeRoot;
  try {
    themeRoot = fs.realpathSync(themeDirectory);
    if (!fs.statSync(themeRoot).isDirectory()) {
      return { ok: false, reason: 'not-directory' };
    }
  } catch {
    return { ok: false, reason: 'missing' };
  }

  let raw;
  try {
    raw = fs.readFileSync(path.join(themeRoot, THEME_MANIFEST_NAME), 'utf8');
  } catch {
    return { ok: false, reason: 'manifest-missing' };
  }

  let manifest;
  try {
    manifest = JSON.parse(raw);
  } catch {
    return { ok: false, reason: 'manifest-invalid-json' };
  }
  if (!isPlainObject(manifest)) {
    return { ok: false, reason: 'manifest-not-object' };
  }
  if (typeof manifest.name !== 'string' || !manifest.name.trim()) {
    return { ok: false, reason: 'manifest-missing-name' };
  }
  if (manifest.description !== undefined && typeof manifest.description !== 'string') {
    return { ok: false, reason: 'manifest-invalid-description' };
  }
  if (manifest.version !== undefined && typeof manifest.version !== 'string') {
    return { ok: false, reason: 'manifest-invalid-version' };
  }
  let appearance = null;
  if (manifest.appearance !== undefined) {
    if (typeof manifest.appearance !== 'string' || !APPEARANCES.has(manifest.appearance)) {
      return { ok: false, reason: 'manifest-invalid-appearance' };
    }
    appearance = manifest.appearance;
  }
  let extendsId = null;
  if (manifest.extends !== undefined) {
    if (typeof manifest.extends !== 'string' || !isUsableThemeId(manifest.extends)) {
      return { ok: false, reason: 'manifest-invalid-extends' };
    }
    extendsId = normalizeThemeId(manifest.extends);
  }
  let seedRevision = 0;
  if (manifest.seedRevision !== undefined) {
    if (!Number.isInteger(manifest.seedRevision) || manifest.seedRevision < 0) {
      return { ok: false, reason: 'manifest-invalid-seed-revision' };
    }
    seedRevision = manifest.seedRevision;
  }
  if (!isPlainObject(manifest.parts)) {
    return { ok: false, reason: 'manifest-missing-parts' };
  }

  const parts = {};
  for (const [partId, styles] of Object.entries(manifest.parts)) {
    if (!partId || partId.trim() !== partId) {
      return { ok: false, reason: 'invalid-part-id' };
    }
    if (!Array.isArray(styles) || styles.length === 0) {
      return { ok: false, reason: 'invalid-part-styles' };
    }
    const resolvedStyles = [];
    for (const style of styles) {
      if (typeof style !== 'string' || path.posix.extname(style).toLowerCase() !== '.css') {
        return { ok: false, reason: 'invalid-style-file' };
      }
      if (!resolveThemeFile(themeRoot, style)) {
        return { ok: false, reason: 'style-file-missing' };
      }
      resolvedStyles.push(style);
    }
    parts[partId] = resolvedStyles;
  }
  if (Object.keys(parts).length === 0) {
    return { ok: false, reason: 'no-parts' };
  }
  for (const requiredPart of requiredParts) {
    if (!parts[requiredPart] || parts[requiredPart].length === 0) {
      return { ok: false, reason: `missing-${requiredPart}` };
    }
  }

  return {
    ok: true,
    root: themeRoot,
    theme: {
      name: manifest.name.trim(),
      description:
        typeof manifest.description === 'string' ? manifest.description.trim() : '',
      version:
        typeof manifest.version === 'string' && manifest.version.trim()
          ? manifest.version.trim()
          : '1.0.0',
      appearance,
      extends: extendsId,
      seedRevision,
      parts,
    },
  };
}

function readTokensFromLayers(entries) {
  const tokens = {};
  for (const entry of entries) {
    let css;
    try {
      css = fs.readFileSync(entry.filePath, 'utf8');
    } catch {
      continue;
    }
    Object.assign(tokens, extractTokensFromCss(css));
  }
  return tokens;
}

function resolveParsedThemes(parsedThemes) {
  const resolved = new Map();
  const errors = new Map();

  function resolve(themeId, stack) {
    if (resolved.has(themeId)) {
      return resolved.get(themeId);
    }
    if (errors.has(themeId)) {
      throw new ThemeResolveError(errors.get(themeId));
    }
    if (stack.includes(themeId)) {
      throw new ThemeResolveError('extends-cycle');
    }
    const parsed = parsedThemes.get(themeId);
    if (!parsed) {
      throw new ThemeResolveError('missing-parent');
    }

    let parent = null;
    if (parsed.theme.extends) {
      if (!parsedThemes.has(parsed.theme.extends)) {
        throw new ThemeResolveError('missing-parent');
      }
      parent = resolve(parsed.theme.extends, [...stack, themeId]);
    }

    const layers = new Map();
    if (parent) {
      for (const [partId, entries] of parent.layers) {
        layers.set(partId, [...entries]);
      }
    }
    for (const [partId, styles] of Object.entries(parsed.theme.parts)) {
      const ownEntries = [];
      for (const relativePath of styles) {
        const filePath = resolveThemeFile(parsed.root, relativePath);
        if (!filePath) {
          throw new ThemeResolveError('style-file-missing');
        }
        ownEntries.push({
          themeId,
          root: parsed.root,
          relativePath,
          filePath,
        });
      }
      layers.set(partId, [...(layers.get(partId) ?? []), ...ownEntries]);
    }

    const hardcodedAppearance = DEFAULT_THEME_SCHEMES.get(themeId);
    const appearance =
      hardcodedAppearance ??
      parsed.theme.appearance ??
      parent?.appearance ??
      'light';
    const scope =
      parsed.scope === DEFAULT_SCOPE
        ? DEFAULT_SCOPE
        : parsed.scope === SYSTEM_SCOPE
          ? SYSTEM_SCOPE
          : USER_SCOPE;

    const entry = {
      id: themeId,
      scope,
      root: parsed.root,
      name: parsed.theme.name,
      description: parsed.theme.description,
      version: parsed.theme.version,
      extends: parsed.theme.extends ?? null,
      seedRevision: parsed.theme.seedRevision,
      appearance,
      layers,
    };
    resolved.set(themeId, entry);
    return entry;
  }

  const themeIds = [...parsedThemes.keys()].sort((left, right) =>
    left.localeCompare(right),
  );
  for (const themeId of themeIds) {
    try {
      resolve(themeId, []);
    } catch (error) {
      if (!errors.has(themeId)) {
        errors.set(
          themeId,
          error instanceof ThemeResolveError ? error.reason : 'resolve-failed',
        );
      }
    }
  }

  const rawTokens = new Map();
  for (const [themeId, entry] of resolved) {
    rawTokens.set(
      themeId,
      readTokensFromLayers(entry.layers.get('base.tokens') ?? []),
    );
  }
  const fallbackTokens = {
    light: rawTokens.get('light') ?? {},
    dark: rawTokens.get('dark') ?? {},
  };

  const details = new Map();
  const descriptors = new Map();
  for (const [themeId, entry] of resolved) {
    const rawOwnTokens = rawTokens.get(themeId) ?? {};
    const tokens = mergeTokens(fallbackTokens[entry.appearance], rawOwnTokens);
    const parts = {};
    for (const [partId, layerEntries] of entry.layers) {
      const urls = layerEntries
        .map((layer) => buildLayerUrl(layer))
        .filter(Boolean);
      if (urls.length > 0) {
        parts[partId] = urls;
      }
    }
    const descriptor = {
      id: themeId,
      name: entry.name,
      description: entry.description,
      version: entry.version,
      scope: entry.scope,
      appearance: entry.appearance,
      baseScheme: entry.appearance,
      builtIn: entry.scope === DEFAULT_SCOPE,
      extends: entry.extends,
      parts,
      tokens,
    };
    descriptors.set(themeId, descriptor);
    details.set(themeId, {
      ...entry,
      rawTokens: rawOwnTokens,
      tokens,
      parts,
      descriptor,
    });
  }

  return { descriptors, errors, details };
}

function createThemeStore({ directory, defaultsDirectory }) {
  const resolvedDirectory = path.resolve(directory);
  const resolvedDefaultsDirectory = path.resolve(defaultsDirectory);
  const defaultDirectory = path.join(resolvedDirectory, DEFAULT_THEME_DIRECTORY);
  const systemDirectory = path.join(resolvedDirectory, SYSTEM_THEME_DIRECTORY);
  const userDirectory = path.join(resolvedDirectory, USER_THEME_DIRECTORY);
  const scopeDirectories = new Map([
    [DEFAULT_SCOPE, defaultDirectory],
    [SYSTEM_SCOPE, systemDirectory],
    [USER_SCOPE, userDirectory],
  ]);
  let descriptors = [];
  let themeRoots = new Map();
  let resolvedDetails = new Map();

  function ensureScopeDirectories() {
    fs.mkdirSync(resolvedDirectory, { recursive: true });
    fs.mkdirSync(defaultDirectory, { recursive: true });
    fs.mkdirSync(systemDirectory, { recursive: true });
    fs.mkdirSync(userDirectory, { recursive: true });
  }

  function backupLegacySource(sourceDirectory, label) {
    const backupPath = reserveHiddenPath(resolvedDirectory, '.legacy', label);
    try {
      fs.renameSync(sourceDirectory, backupPath);
      console.warn(`[themes] 旧主题 ${label} 已存在，旧目录备份到 ${backupPath}`);
    } catch (error) {
      throw new ThemeStoreError(
        'operation-failed',
        `Unable to back up legacy theme ${label}: ${errorMessage(error)}`,
      );
    }
  }

  function moveLegacyTheme(sourceDirectory, destinationDirectory, label) {
    if (fs.existsSync(destinationDirectory)) {
      backupLegacySource(sourceDirectory, label);
      return;
    }
    try {
      fs.renameSync(sourceDirectory, destinationDirectory);
    } catch (error) {
      throw new ThemeStoreError(
        'operation-failed',
        `Unable to migrate legacy theme ${label}: ${errorMessage(error)}`,
      );
    }
  }

  function rewriteLegacyExtendsAliases(scopeDirectory) {
    let entries;
    try {
      entries = fs.readdirSync(scopeDirectory, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (!entry.isDirectory() || !isUsableThemeId(entry.name)) {
        continue;
      }
      const manifestPath = path.join(scopeDirectory, entry.name, THEME_MANIFEST_NAME);
      try {
        const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
        if (!isPlainObject(manifest) || typeof manifest.extends !== 'string') {
          continue;
        }
        const previous = manifest.extends;
        const normalized = normalizeThemeId(previous);
        if (normalized === previous) {
          continue;
        }
        manifest.extends = normalized;
        writeJsonAtomic(manifestPath, manifest);
        console.warn(`[themes] 已更新主题 ${entry.name} 的 extends：${previous} → ${normalized}`);
      } catch (error) {
        console.warn(
          `[themes] 无法更新主题 ${entry.name} 的 extends 别名: ${errorMessage(error)}`,
        );
      }
    }
  }

  function migrateLegacyLayout() {
    ensureScopeDirectories();

    // 1. Legacy flat layout directly under the themes root.
    let rootEntries;
    try {
      rootEntries = fs.readdirSync(resolvedDirectory, { withFileTypes: true });
    } catch (error) {
      throw new ThemeStoreError(
        'operation-failed',
        `Unable to read the theme directory during migration: ${errorMessage(error)}`,
      );
    }
    rootEntries.sort((left, right) => left.name.localeCompare(right.name));
    for (const entry of rootEntries) {
      if (!entry.isDirectory() || !isUsableThemeId(entry.name)) {
        continue;
      }
      const name = entry.name;
      if (
        name === DEFAULT_THEME_DIRECTORY ||
        name === SYSTEM_THEME_DIRECTORY ||
        name === USER_THEME_DIRECTORY
      ) {
        continue;
      }
      const source = path.join(resolvedDirectory, name);
      let defaultTargetId = null;
      if (name === 'default-light') {
        defaultTargetId = 'light';
      } else if (name === 'default-dark') {
        defaultTargetId = 'dark';
      }
      if (defaultTargetId) {
        moveLegacyTheme(source, path.join(defaultDirectory, defaultTargetId), name);
        continue;
      }
      if (RESERVED_THEME_IDS.has(name)) {
        console.warn(`[themes] 跳过保留名称的旧主题目录 ${name}`);
        continue;
      }
      const parsed = parseThemeDirectory(source);
      if (!parsed.ok) {
        console.warn(`[themes] 跳过无法迁移的旧主题 ${name}: ${parsed.reason}`);
        continue;
      }
      moveLegacyTheme(source, path.join(userDirectory, name), name);
    }

    // 2. Previous structured layout: system/default-light|dark -> default/light|dark.
    let systemEntries;
    try {
      systemEntries = fs.readdirSync(systemDirectory, { withFileTypes: true });
    } catch (error) {
      throw new ThemeStoreError(
        'operation-failed',
        `Unable to read the system theme directory during migration: ${errorMessage(error)}`,
      );
    }
    systemEntries.sort((left, right) => left.name.localeCompare(right.name));
    for (const entry of systemEntries) {
      if (!entry.isDirectory() || !isUsableThemeId(entry.name)) {
        continue;
      }
      let defaultTargetId = null;
      if (entry.name === 'default-light') {
        defaultTargetId = 'light';
      } else if (entry.name === 'default-dark') {
        defaultTargetId = 'dark';
      }
      if (!defaultTargetId) {
        continue;
      }
      moveLegacyTheme(
        path.join(systemDirectory, entry.name),
        path.join(defaultDirectory, defaultTargetId),
        entry.name,
      );
    }

    // 3. Best-effort rewrite of legacy default IDs in extends to the new IDs.
    rewriteLegacyExtendsAliases(systemDirectory);
    rewriteLegacyExtendsAliases(userDirectory);
  }

  function ensureDefaultThemes() {
    ensureScopeDirectories();
    migrateLegacyLayout();

    function backupDefaultTarget(themeId, targetDirectory, prefix, label) {
      const backupPath = reserveHiddenPath(resolvedDirectory, prefix, themeId);
      try {
        fs.renameSync(targetDirectory, backupPath);
        console.warn(`[themes] ${label}：${backupPath}`);
      } catch (error) {
        throw new ThemeStoreError(
          'defaults-restore-failed',
          `Unable to preserve the ${themeId} default theme: ${errorMessage(error)}`,
        );
      }
    }

    function copyDefaultSeed(sourceDirectory, targetDirectory, themeId) {
      try {
        fs.cpSync(sourceDirectory, targetDirectory, {
          recursive: true,
          errorOnExist: true,
          force: false,
        });
      } catch (error) {
        throw new ThemeStoreError(
          'defaults-copy-failed',
          `Unable to install the default theme ${themeId}: ${errorMessage(error)}`,
        );
      }
    }

    for (const themeId of DEFAULT_THEME_SCHEMES.keys()) {
      const sourceDirectory = path.join(resolvedDefaultsDirectory, themeId);
      const source = parseThemeDirectory(sourceDirectory, { requiredParts: ['base.tokens'] });
      if (!source.ok) {
        throw new ThemeStoreError(
          'defaults-invalid',
          `Default theme ${themeId} is unavailable (${source.reason}).`,
        );
      }

      const targetDirectory = path.join(defaultDirectory, themeId);
      if (fs.existsSync(targetDirectory)) {
        const existing = parseThemeDirectory(targetDirectory, { requiredParts: ['base.tokens'] });
        if (existing.ok) {
          if (existing.theme.seedRevision === source.theme.seedRevision) {
            continue;
          }
          backupDefaultTarget(themeId, targetDirectory, '.legacy', '已备份旧版默认主题');
        } else {
          backupDefaultTarget(themeId, targetDirectory, '.broken', '已备份损坏的默认主题');
        }
      }

      copyDefaultSeed(sourceDirectory, targetDirectory, themeId);
    }

    function inspectDefaultTargets() {
      const parsedThemes = new Map();
      for (const themeId of DEFAULT_THEME_SCHEMES.keys()) {
        const targetDirectory = path.join(defaultDirectory, themeId);
        const parsed = parseThemeDirectory(targetDirectory, { requiredParts: ['base.tokens'] });
        if (parsed.ok) {
          parsedThemes.set(themeId, { ...parsed, scope: DEFAULT_SCOPE });
        }
      }
      return resolveParsedThemes(parsedThemes);
    }

    let inspection = inspectDefaultTargets();
    let unresolved = [...DEFAULT_THEME_SCHEMES.keys()].filter(
      (themeId) => !inspection.descriptors.has(themeId),
    );
    if (unresolved.length > 0) {
      for (const themeId of unresolved) {
        const targetDirectory = path.join(defaultDirectory, themeId);
        if (fs.existsSync(targetDirectory)) {
          backupDefaultTarget(themeId, targetDirectory, '.broken', '已备份无法解析的默认主题');
        }
        copyDefaultSeed(
          path.join(resolvedDefaultsDirectory, themeId),
          targetDirectory,
          themeId,
        );
      }
      inspection = inspectDefaultTargets();
      unresolved = [...DEFAULT_THEME_SCHEMES.keys()].filter(
        (themeId) => !inspection.descriptors.has(themeId),
      );
      if (unresolved.length > 0) {
        throw new ThemeStoreError(
          'defaults-invalid',
          `Default themes could not be resolved (${unresolved.join(', ')}).`,
        );
      }
    }
  }

  function refresh() {
    ensureDefaultThemes();

    const parsedThemes = new Map();
    for (const scope of THEME_SCOPES) {
      const scopeDirectory = scopeDirectories.get(scope);
      let entries;
      try {
        entries = fs.readdirSync(scopeDirectory, { withFileTypes: true });
      } catch (error) {
        throw new ThemeStoreError(
          'scan-failed',
          `Unable to read the ${scope} theme directory: ${errorMessage(error)}`,
        );
      }
      entries.sort((left, right) => left.name.localeCompare(right.name));
      for (const entry of entries) {
        if (!entry.isDirectory() || !isUsableThemeId(entry.name)) {
          continue;
        }
        if (scope === DEFAULT_SCOPE) {
          if (!DEFAULT_THEME_SCHEMES.has(entry.name)) {
            console.warn(`[themes] 忽略 default 目录中的未知主题 ${entry.name}`);
            continue;
          }
        } else if (RESERVED_THEME_IDS.has(entry.name)) {
          console.warn(`[themes] 忽略${scope}目录中的保留主题 ID：${entry.name}`);
          continue;
        }
        const parsed = parseThemeDirectory(path.join(scopeDirectory, entry.name));
        if (!parsed.ok) {
          console.warn(`[themes] 忽略无效主题 ${entry.name}: ${parsed.reason}`);
          continue;
        }
        if (parsedThemes.has(entry.name)) {
          console.warn(
            `[themes] 忽略重复主题 ${entry.name}（已有 ${parsedThemes.get(entry.name).scope} 主题）`,
          );
          continue;
        }
        parsedThemes.set(entry.name, { ...parsed, scope });
      }
    }

    const resolution = resolveParsedThemes(parsedThemes);
    for (const [themeId, reason] of [...resolution.errors.entries()].sort(
      ([left], [right]) => left.localeCompare(right),
    )) {
      console.warn(`[themes] 忽略无效主题 ${themeId}: ${reason}`);
    }

    const nextRoots = new Map();
    for (const [themeId, detail] of resolution.details) {
      nextRoots.set(themeId, detail.root);
    }
    const nextDescriptors = [...resolution.descriptors.values()].sort((left, right) =>
      left.id.localeCompare(right.id),
    );
    descriptors = nextDescriptors;
    resolvedDetails = resolution.details;
    themeRoots = nextRoots;
    return descriptors;
  }

  function listThemes() {
    return [...descriptors];
  }

  function resolveAsset(themeId, relativePath) {
    const themeRoot = themeRoots.get(themeId);
    if (!themeRoot) {
      return null;
    }
    const filePath = resolveThemeFile(themeRoot, relativePath);
    if (!filePath) {
      return null;
    }
    const mimeType = THEME_ASSET_MIME_TYPES[path.extname(filePath).toLowerCase()];
    if (!mimeType) {
      return null;
    }
    return { path: filePath, mimeType };
  }

  function installTheme(sourceDirectory) {
    const source = path.resolve(String(sourceDirectory || ''));
    let stat;
    try {
      stat = fs.statSync(source);
    } catch {
      throw new ThemeStoreError('invalid-source', 'The selected theme folder does not exist.');
    }
    if (!stat.isDirectory()) {
      throw new ThemeStoreError('invalid-source', 'The selected theme source is not a folder.');
    }

    const themeId = path.basename(source);
    if (!isUsableThemeId(themeId)) {
      throw new ThemeStoreError('invalid-source', 'The theme folder name is not usable.');
    }

    const parsedSource = parseThemeDirectory(source);
    if (!parsedSource.ok) {
      throw new ThemeStoreError('invalid-source', `Invalid theme package (${parsedSource.reason}).`);
    }

    refresh();
    ensureScopeDirectories();
    const targetDirectory = path.join(systemDirectory, themeId);
    const collides =
      DEFAULT_THEME_SCHEMES.has(themeId) ||
      resolvedDetails.has(themeId) ||
      fs.existsSync(targetDirectory) ||
      fs.existsSync(path.join(defaultDirectory, themeId)) ||
      fs.existsSync(path.join(userDirectory, themeId));
    if (collides) {
      throw new ThemeStoreError('exists', 'A theme with this folder name is already installed.');
    }
    if (RESERVED_THEME_IDS.has(themeId)) {
      throw new ThemeStoreError(
        'reserved',
        `The theme folder name "${themeId}" is reserved.`,
      );
    }

    try {
      fs.cpSync(source, targetDirectory, {
        recursive: true,
        errorOnExist: true,
        force: false,
      });
    } catch (error) {
      fs.rmSync(targetDirectory, { recursive: true, force: true });
      throw new ThemeStoreError(
        'copy-failed',
        `Unable to copy the theme: ${errorMessage(error)}`,
      );
    }

    const parsedTarget = parseThemeDirectory(targetDirectory);
    if (!parsedTarget.ok) {
      fs.rmSync(targetDirectory, { recursive: true, force: true });
      throw new ThemeStoreError('invalid-source', `Invalid theme package (${parsedTarget.reason}).`);
    }

    refresh();
    const descriptor = descriptors.find((theme) => theme.id === themeId);
    if (!descriptor) {
      fs.rmSync(targetDirectory, { recursive: true, force: true });
      refresh();
      throw new ThemeStoreError(
        'invalid-source',
        'Theme inheritance could not be resolved. Install the parent theme first.',
      );
    }
    return descriptor;
  }

  function writeJsonAtomic(filePath, value) {
    const temporaryPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    try {
      fs.writeFileSync(temporaryPath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
      fs.renameSync(temporaryPath, filePath);
    } catch (error) {
      try {
        fs.rmSync(temporaryPath, { force: true });
      } catch {
        // Best-effort cleanup of the temporary file.
      }
      throw new ThemeStoreError(
        'operation-failed',
        `Unable to write ${THEME_MANIFEST_NAME}: ${errorMessage(error)}`,
      );
    }
  }

  function splitUrlSuffix(rawUrl) {
    const queryIndex = rawUrl.indexOf('?');
    const hashIndex = rawUrl.indexOf('#');
    let cutIndex = -1;
    if (queryIndex !== -1 && hashIndex !== -1) {
      cutIndex = Math.min(queryIndex, hashIndex);
    } else {
      cutIndex = Math.max(queryIndex, hashIndex);
    }
    if (cutIndex === -1) {
      return { pathPart: rawUrl, suffix: '' };
    }
    return { pathPart: rawUrl.slice(0, cutIndex), suffix: rawUrl.slice(cutIndex) };
  }

  function rewriteLayerCssUrls(cssText, entry, assetFiles) {
    return cssText.replace(
      /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)\s'"]+))\s*\)/gi,
      (match, doubleQuoted, singleQuoted, bare) => {
        const rawUrl = String(doubleQuoted ?? singleQuoted ?? bare ?? '').trim();
        if (
          !rawUrl ||
          !entry.root ||
          /^(?:data:|https?:|mdlocal:|blob:|file:|\/\/|#|\/)/i.test(rawUrl)
        ) {
          return match;
        }
        const { pathPart, suffix } = splitUrlSuffix(rawUrl);
        if (!pathPart) {
          return match;
        }
        let decodedPath;
        try {
          decodedPath = decodeURIComponent(pathPart);
        } catch {
          decodedPath = pathPart;
        }
        const resolvedAsset = path.resolve(path.dirname(entry.filePath), decodedPath);
        const rootPrefix = entry.root.endsWith(path.sep)
          ? entry.root
          : `${entry.root}${path.sep}`;
        if (!resolvedAsset.startsWith(rootPrefix)) {
          return match;
        }
        let stat;
        try {
          stat = fs.statSync(resolvedAsset);
        } catch {
          return match;
        }
        if (!stat.isFile()) {
          return match;
        }
        const relativeFromRoot = path
          .relative(entry.root, resolvedAsset)
          .split(path.sep)
          .join('/');
        const destination = `assets/${entry.themeId}/${relativeFromRoot}`;
        if (!assetFiles.has(destination)) {
          assetFiles.set(destination, fs.readFileSync(resolvedAsset));
        }
        const encodedRelative = relativeFromRoot
          .split('/')
          .map((segment) => encodeURIComponent(segment))
          .join('/');
        const rewritten = `../assets/${encodeURIComponent(
          entry.themeId,
        )}/${encodedRelative}${suffix}`;
        return `url("${rewritten}")`;
      },
    );
  }

  function readLayerCss(layerEntries, assetFiles) {
    const chunks = [];
    for (const entry of layerEntries) {
      try {
        const css = rewriteLayerCssUrls(
          fs.readFileSync(entry.filePath, 'utf8').trimEnd(),
          entry,
          assetFiles,
        );
        if (css) {
          chunks.push(css);
        }
      } catch (error) {
        throw new ThemeStoreError(
          'operation-failed',
          `Unable to read theme style ${entry.relativePath}: ${errorMessage(error)}`,
        );
      }
    }
    return chunks;
  }

  function buildScopedTokenCss(partId, tokens) {
    const selectors = PART_SCOPES[partId];
    if (!Array.isArray(selectors) || selectors.length === 0 || !tokens) {
      return '';
    }
    const declarations = Object.entries(tokens)
      .filter(([name]) => /^--[A-Za-z0-9_-]+$/.test(name))
      .map(([name, value]) => `  ${name}: ${value};`);
    if (declarations.length === 0) {
      return '';
    }
    declarations.push('  --theme-scope-bg: var(--bg);');
    return `${selectors.join(', ')} {\n${declarations.join('\n')}\n}\n`;
  }

  function buildPartCss(partId, baseDetail, middleDetail, overrideDetail, assetFiles) {
    const chunks = [];
    if (overrideDetail) {
      const scopedTokens = buildScopedTokenCss(partId, overrideDetail.tokens);
      if (scopedTokens) {
        chunks.push(scopedTokens.trimEnd());
      }
      const sourceFallbackDetail = getDefaultDetail(overrideDetail.appearance);
      const seenUrls = new Set();
      const sourceLayerEntries = [];
      for (const layer of [
        ...(sourceFallbackDetail.layers.get(partId) ?? []),
        ...(overrideDetail.layers.get(partId) ?? []),
      ]) {
        const layerUrl = buildLayerUrl(layer);
        const dedupeKey = layerUrl ?? `${layer.themeId}\0${layer.relativePath}`;
        if (seenUrls.has(dedupeKey)) {
          continue;
        }
        seenUrls.add(dedupeKey);
        sourceLayerEntries.push(layer);
      }
      chunks.push(...readLayerCss(sourceLayerEntries, assetFiles));
      return chunks.length > 0 ? `${chunks.join('\n\n')}\n` : '';
    }
    chunks.push(...readLayerCss(baseDetail.layers.get(partId) ?? [], assetFiles));
    if (middleDetail) {
      chunks.push(...readLayerCss(middleDetail.layers.get(partId) ?? [], assetFiles));
    }
    return chunks.length > 0 ? `${chunks.join('\n\n')}\n` : '';
  }

  function buildTokensCss(tokens) {
    const lines = [];
    for (const [name, value] of Object.entries(tokens)) {
      if (/^--[A-Za-z0-9_-]+$/.test(name) && typeof value === 'string' && value) {
        lines.push(`  ${name}: ${value};`);
      }
    }
    return `:root {\n${lines.join('\n')}\n}\n`;
  }

  function buildThemePackage({
    name,
    description,
    version,
    appearance,
    baseDetail,
    middleDetail = null,
    overrides,
  }) {
    const tokens = mergeTokens(
      baseDetail.tokens,
      middleDetail?.tokens,
      overrides.get('base.tokens')?.tokens,
    );
    const parts = { 'base.tokens': ['tokens.css'] };
    const partFiles = new Map();
    const assetFiles = new Map();

    for (const partId of PART_IDS) {
      if (partId === 'base.tokens') {
        continue;
      }
      const overrideDetail = overrides.get(partId) ?? null;
      const css = buildPartCss(
        partId,
        baseDetail,
        middleDetail,
        overrideDetail,
        assetFiles,
      );
      if (!css) {
        continue;
      }
      const relativePath = `parts/${partId.replace(/[^A-Za-z0-9_-]+/g, '-')}.css`;
      parts[partId] = [relativePath];
      partFiles.set(relativePath, css);
    }

    return {
      manifest: {
        name,
        description,
        version,
        appearance,
        parts,
      },
      tokensCss: buildTokensCss(tokens),
      partFiles,
      assetFiles,
    };
  }

  function createStagingDirectory(label) {
    ensureScopeDirectories();
    const stagingDirectory = reserveHiddenPath(userDirectory, '.staging', label);
    fs.mkdirSync(stagingDirectory, { recursive: false });
    return stagingDirectory;
  }

  function writeStagedTheme(stagingDirectory, themePackage) {
    fs.mkdirSync(path.join(stagingDirectory, 'parts'), { recursive: true });
    fs.writeFileSync(
      path.join(stagingDirectory, 'tokens.css'),
      themePackage.tokensCss,
      'utf8',
    );
    for (const [relativePath, content] of themePackage.partFiles) {
      const filePath = path.join(stagingDirectory, ...relativePath.split('/'));
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.writeFileSync(filePath, content, 'utf8');
    }
    for (const [relativePath, content] of themePackage.assetFiles ?? []) {
      const filePath = path.join(stagingDirectory, ...relativePath.split('/'));
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.writeFileSync(filePath, content);
    }
    fs.writeFileSync(
      path.join(stagingDirectory, THEME_MANIFEST_NAME),
      `${JSON.stringify(themePackage.manifest, null, 2)}\n`,
      'utf8',
    );
  }

  function getDefaultDetail(appearance) {
    const defaultThemeId = appearance === 'dark' ? 'dark' : 'light';
    const detail = resolvedDetails.get(defaultThemeId);
    if (!detail || detail.scope !== DEFAULT_SCOPE) {
      throw new ThemeStoreError(
        'defaults-invalid',
        `Default theme ${defaultThemeId} is unavailable.`,
      );
    }
    return detail;
  }

  function normalizeAppearance(value) {
    if (value === undefined || value === null) {
      return null;
    }
    if (typeof value !== 'string' || !APPEARANCES.has(value)) {
      throw new ThemeStoreError('invalid-payload', 'Appearance must be "light" or "dark".');
    }
    return value;
  }

  function resolveGlobalThemeDetail(value) {
    if (value === undefined || value === null || value === '') {
      return null;
    }
    if (typeof value !== 'string' || !isUsableThemeId(value)) {
      throw new ThemeStoreError('invalid-payload', 'globalThemeId is not a valid theme id.');
    }
    const themeId = normalizeThemeId(value);
    const detail = resolvedDetails.get(themeId);
    if (!detail || detail.scope === DEFAULT_SCOPE) {
      throw new ThemeStoreError(
        'invalid-payload',
        'globalThemeId must reference an installed system or user theme.',
      );
    }
    return detail;
  }

  function parsePartOverrides(rawPartThemes) {
    if (rawPartThemes === undefined || rawPartThemes === null) {
      return new Map();
    }
    if (!isPlainObject(rawPartThemes)) {
      throw new ThemeStoreError('invalid-payload', 'partThemes must be an object.');
    }
    const selected = new Map();
    for (const [partId, rawSource] of Object.entries(rawPartThemes)) {
      if (rawSource === undefined || rawSource === null || rawSource === '') {
        continue;
      }
      if (!PART_ID_SET.has(partId)) {
        throw new ThemeStoreError('invalid-payload', `Unknown theme part: ${partId}`);
      }
      const themeId = normalizeThemeId(rawSource);
      if (typeof themeId !== 'string' || !isUsableThemeId(themeId)) {
        throw new ThemeStoreError('invalid-payload', `Invalid override theme for ${partId}.`);
      }
      const sourceDetail = resolvedDetails.get(themeId);
      if (!sourceDetail) {
        throw new ThemeStoreError(
          'invalid-payload',
          `Unknown override theme "${themeId}" for ${partId}.`,
        );
      }
      selected.set(partId, sourceDetail);
    }
    const ordered = new Map();
    for (const partId of PART_IDS) {
      if (selected.has(partId)) {
        ordered.set(partId, selected.get(partId));
      }
    }
    return ordered;
  }

  function validateThemeName(rawName, excludeThemeId = null) {
    if (typeof rawName !== 'string') {
      throw new ThemeStoreError('invalid-name', 'Theme name must be a string.');
    }
    const name = rawName.trim();
    if (!name) {
      throw new ThemeStoreError('invalid-name', 'Theme name is required.');
    }
    if (name.length > MAX_THEME_NAME_LENGTH) {
      throw new ThemeStoreError(
        'invalid-name',
        `Theme name must be at most ${MAX_THEME_NAME_LENGTH} characters.`,
      );
    }
    const normalized = name.toLowerCase();
    const reserved = new Set(
      RESERVED_THEME_NAME_LABELS.map((label) => label.toLowerCase()),
    );
    if (reserved.has(normalized)) {
      throw new ThemeStoreError('reserved', `The theme name "${name}" is reserved.`);
    }
    const duplicate = descriptors.find(
      (descriptor) =>
        descriptor.id !== excludeThemeId &&
        descriptor.name.toLowerCase() === normalized,
    );
    if (duplicate) {
      throw new ThemeStoreError(
        'duplicate-name',
        `A theme named "${duplicate.name}" already exists.`,
      );
    }
    return name;
  }

  function resolveMutationTarget(rawThemeId) {
    if (typeof rawThemeId !== 'string' || !isUsableThemeId(rawThemeId)) {
      throw new ThemeStoreError('invalid-payload', 'A valid theme id is required.');
    }
    const themeId = normalizeThemeId(rawThemeId);
    const targetDetail = resolvedDetails.get(themeId);
    if (targetDetail) {
      if (targetDetail.scope !== USER_SCOPE) {
        throw new ThemeStoreError(
          'read-only',
          `Theme ${themeId} is read-only and cannot be modified.`,
        );
      }
      return targetDetail;
    }
    if (
      fs.existsSync(path.join(defaultDirectory, themeId)) ||
      fs.existsSync(path.join(systemDirectory, themeId))
    ) {
      throw new ThemeStoreError(
        'read-only',
        `Theme ${themeId} is read-only and cannot be modified.`,
      );
    }
    throw new ThemeStoreError('not-found', `Theme ${themeId} was not found.`);
  }

  function customThemeIdExists(themeId) {
    if (
      DEFAULT_THEME_SCHEMES.has(themeId) ||
      RESERVED_THEME_IDS.has(themeId) ||
      resolvedDetails.has(themeId)
    ) {
      return true;
    }
    return (
      fs.existsSync(path.join(defaultDirectory, themeId)) ||
      fs.existsSync(path.join(systemDirectory, themeId)) ||
      fs.existsSync(path.join(userDirectory, themeId))
    );
  }

  function generateCustomThemeId() {
    const base = `${CUSTOM_THEME_ID_PREFIX}${Date.now().toString(36)}`;
    let candidate = base;
    let suffix = 1;
    while (customThemeIdExists(candidate)) {
      suffix += 1;
      candidate = `${base}-${suffix}`;
    }
    return candidate;
  }

  function createTheme(payload) {
    refresh();
    if (!isPlainObject(payload)) {
      throw new ThemeStoreError('invalid-payload', 'Theme payload must be an object.');
    }
    const name = validateThemeName(payload.name);
    const globalDetail = resolveGlobalThemeDetail(payload.globalThemeId);
    const requestedAppearance = normalizeAppearance(payload.appearance);
    const appearance = globalDetail ? globalDetail.appearance : requestedAppearance;
    if (!appearance) {
      throw new ThemeStoreError(
        'invalid-payload',
        'A light or dark appearance is required when no user theme is selected as the base.',
      );
    }
    const overrides = parsePartOverrides(payload.partThemes);
    const baseDetail = getDefaultDetail(appearance);
    const sourceName = globalDetail ? globalDetail.name : baseDetail.name;
    const description = `由「${sourceName}」组合保存，含 ${overrides.size} 处区域覆盖。`;
    const themeId = generateCustomThemeId();
    const themePackage = buildThemePackage({
      name,
      description,
      version: '1.0.0',
      appearance,
      baseDetail,
      middleDetail: globalDetail,
      overrides,
    });
    const stagingDirectory = createStagingDirectory(themeId);
    try {
      writeStagedTheme(stagingDirectory, themePackage);
      const targetDirectory = path.join(userDirectory, themeId);
      if (fs.existsSync(targetDirectory)) {
        throw new ThemeStoreError('exists', 'A theme with this folder name is already installed.');
      }
      fs.renameSync(stagingDirectory, targetDirectory);
    } catch (error) {
      fs.rmSync(stagingDirectory, { recursive: true, force: true });
      if (error instanceof ThemeStoreError) {
        throw error;
      }
      throw new ThemeStoreError(
        'operation-failed',
        `Unable to create the theme: ${errorMessage(error)}`,
      );
    }

    refresh();
    const theme = descriptors.find((descriptor) => descriptor.id === themeId);
    if (!theme) {
      throw new ThemeStoreError('operation-failed', 'The created theme could not be loaded.');
    }
    return { themes: listThemes(), theme };
  }

  function updateTheme(payload) {
    refresh();
    if (!isPlainObject(payload)) {
      throw new ThemeStoreError('invalid-payload', 'Theme payload must be an object.');
    }
    const targetDetail = resolveMutationTarget(payload.id);
    const overrides = parsePartOverrides(payload.partThemes);
    const baseDetail = getDefaultDetail(targetDetail.appearance);
    const themePackage = buildThemePackage({
      name: targetDetail.name,
      description: targetDetail.description,
      version: targetDetail.version,
      appearance: targetDetail.appearance,
      baseDetail,
      middleDetail: targetDetail,
      overrides,
    });
    const themeId = targetDetail.id;
    const targetDirectory = path.join(userDirectory, themeId);
    const stagingDirectory = createStagingDirectory(themeId);
    const backupPath = reserveHiddenPath(userDirectory, '.legacy', themeId);
    try {
      writeStagedTheme(stagingDirectory, themePackage);
      if (!fs.existsSync(targetDirectory)) {
        throw new ThemeStoreError('not-found', `Theme ${themeId} was not found.`);
      }
      try {
        fs.renameSync(targetDirectory, backupPath);
      } catch (error) {
        throw new ThemeStoreError(
          'operation-failed',
          `Unable to back up theme ${themeId}: ${errorMessage(error)}`,
        );
      }
      try {
        fs.renameSync(stagingDirectory, targetDirectory);
      } catch (swapError) {
        try {
          fs.renameSync(backupPath, targetDirectory);
        } catch {
          // Keep the backup in place if restoring the original package fails.
        }
        throw new ThemeStoreError(
          'operation-failed',
          `Unable to replace theme ${themeId}: ${errorMessage(swapError)}`,
        );
      }
    } catch (error) {
      fs.rmSync(stagingDirectory, { recursive: true, force: true });
      if (error instanceof ThemeStoreError) {
        throw error;
      }
      throw new ThemeStoreError(
        'operation-failed',
        `Unable to update theme ${themeId}: ${errorMessage(error)}`,
      );
    }

    refresh();
    const theme = descriptors.find((descriptor) => descriptor.id === themeId);
    if (!theme) {
      throw new ThemeStoreError('operation-failed', 'The updated theme could not be loaded.');
    }
    return { themes: listThemes(), theme };
  }

  function renameTheme(payload) {
    refresh();
    if (!isPlainObject(payload)) {
      throw new ThemeStoreError('invalid-payload', 'Theme payload must be an object.');
    }
    const targetDetail = resolveMutationTarget(payload.id);
    const name = validateThemeName(payload.name, targetDetail.id);
    const manifestPath = path.join(userDirectory, targetDetail.id, THEME_MANIFEST_NAME);
    let manifest;
    try {
      manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    } catch (error) {
      throw new ThemeStoreError(
        'operation-failed',
        `Unable to read ${THEME_MANIFEST_NAME}: ${errorMessage(error)}`,
      );
    }
    if (!isPlainObject(manifest)) {
      throw new ThemeStoreError('operation-failed', 'The theme manifest is not an object.');
    }
    manifest.name = name;
    writeJsonAtomic(manifestPath, manifest);
    refresh();
    const theme = descriptors.find((descriptor) => descriptor.id === targetDetail.id);
    if (!theme) {
      throw new ThemeStoreError('operation-failed', 'The renamed theme could not be loaded.');
    }
    return { themes: listThemes(), theme };
  }

  return {
    directory: resolvedDirectory,
    ensureDefaultThemes,
    refresh,
    listThemes,
    resolveAsset,
    installTheme,
    createTheme,
    updateTheme,
    renameTheme,
  };
}

module.exports = {
  DEFAULT_THEME_SCHEMES,
  ThemeStoreError,
  createThemeStore,
};
