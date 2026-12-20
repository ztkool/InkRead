const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createThemeStore } = require('../electron/theme-store.cjs');
const { getLanguage, setLanguage, t } = require('../electron/i18n.cjs');

const defaultsDirectory = path.join(
  __dirname,
  '..',
  'src',
  'themes',
  'defaults',
);

const MARKERS = {
  alphaSidebar: 'ALPHA_SIDEBAR',
  alphaToolbar: 'ALPHA_TOOLBAR',
  betaSidebar: 'BETA_SIDEBAR',
  betaToolbar: 'BETA_TOOLBAR',
  betaMarkdown: 'BETA_MARKDOWN',
  nightToolbar: 'NIGHT_TOOLBAR',
  nightH2: 'NIGHT_H2_BORDER',
  mistH2: 'MIST_H2_COLOR',
  pureDarkOverlay: 'PURE_DARK_OVERLAY',
  assetSidebar: 'ASSET_SIDEBAR',
  systemToolbar: 'SYSTEM_TOOLBAR',
};

function makeTempRoot(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'md-reader-theme-composition-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

function themePaths(root) {
  const themesDirectory = path.join(root, 'themes');
  return {
    themesDirectory,
    defaultDirectory: path.join(themesDirectory, 'default'),
    systemDirectory: path.join(themesDirectory, 'system'),
    userDirectory: path.join(themesDirectory, 'user'),
  };
}

function writeTheme(parentDirectory, themeId, options) {
  const themeDirectory = path.join(parentDirectory, themeId);
  fs.mkdirSync(themeDirectory, { recursive: true });
  for (const [relativePath, content] of Object.entries(options.files)) {
    const filePath = path.join(themeDirectory, ...relativePath.split('/'));
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, content, 'utf8');
  }
  fs.writeFileSync(
    path.join(themeDirectory, 'theme.json'),
    JSON.stringify(options.manifest, null, 2),
    'utf8',
  );
  return themeDirectory;
}

function readManifest(themeDirectory) {
  return JSON.parse(fs.readFileSync(path.join(themeDirectory, 'theme.json'), 'utf8'));
}

function readCss(themeDirectory, relativePath) {
  return fs.readFileSync(path.join(themeDirectory, ...relativePath.split('/')), 'utf8');
}

function hiddenEntries(directory, prefix) {
  return fs
    .readdirSync(directory)
    .filter((name) => name.startsWith(prefix))
    .sort();
}

function setupCompositionStore(t) {
  const root = makeTempRoot(t);
  const paths = themePaths(root);
  const store = createThemeStore({
    directory: paths.themesDirectory,
    defaultsDirectory,
  });
  store.refresh();

  writeTheme(paths.userDirectory, 'alpha', {
    manifest: {
      name: 'Alpha',
      description: 'Alpha 原生描述',
      version: '1.2.3',
      appearance: 'light',
      extends: 'default-light',
      parts: {
        'base.tokens': ['tokens.css'],
        'chrome.sidebar': ['sidebar.css'],
        'chrome.toolbar': ['toolbar.css'],
      },
    },
    files: {
      'tokens.css': ':root { --accent: #aa0000; --alpha-only: alpha; }\n',
      'sidebar.css': `.sidebar { /* ${MARKERS.alphaSidebar} */ background: rgb(10, 20, 30); }\n`,
      'toolbar.css': `.toolbar { /* ${MARKERS.alphaToolbar} */ background: rgb(11, 21, 31); }\n`,
    },
  });
  writeTheme(paths.userDirectory, 'beta', {
    manifest: {
      name: 'Beta',
      description: 'Beta 描述',
      version: '2.0.0',
      appearance: 'dark',
      extends: 'default-dark',
      parts: {
        'base.tokens': ['tokens.css'],
        'chrome.sidebar': ['sidebar.css'],
        'chrome.toolbar': ['toolbar.css'],
        'content.markdown': ['markdown.css'],
      },
    },
    files: {
      'tokens.css': ':root { --accent: #00aa00; --beta-only: beta; }\n',
      'sidebar.css': `.sidebar { /* ${MARKERS.betaSidebar} */ background: rgb(40, 50, 60); }\n`,
      'toolbar.css': `.toolbar { /* ${MARKERS.betaToolbar} */ background: rgb(41, 51, 61); }\n`,
      'markdown.css': `.markdown-body { /* ${MARKERS.betaMarkdown} */ color: rgb(70, 80, 90); }\n`,
    },
  });
  store.refresh();

  return {
    root,
    ...paths,
    store,
    alphaDirectory: path.join(paths.userDirectory, 'alpha'),
    betaDirectory: path.join(paths.userDirectory, 'beta'),
  };
}

test('createTheme from a default base writes a self-contained package with scoped tokens and override-source region CSS', (t) => {
  const { store, userDirectory, themesDirectory } = setupCompositionStore(t);
  const result = store.createTheme({
    name: '  Mixed Light  ',
    appearance: 'light',
    globalThemeId: null,
    partThemes: {
      'chrome.sidebar': 'beta',
      'content.markdown': 'beta',
    },
  });

  const { theme } = result;
  assert.match(theme.id, /^custom-[0-9a-z]+$/);
  assert.equal(theme.name, 'Mixed Light');
  assert.equal(theme.scope, 'user');
  assert.equal(theme.builtIn, false);
  assert.equal(theme.appearance, 'light');
  assert.equal(theme.baseScheme, 'light');
  assert.equal(theme.extends, null);
  assert.equal(theme.version, '1.0.0');
  assert.equal(
    theme.description,
    '由「默认浅色」组合保存，含 2 处区域覆盖。',
  );
  assert.equal(result.themes.length, 5);
  assert.ok(result.themes.find((item) => item.id === theme.id));
  assert.equal(theme.tokens['--bg'], '#f3efe6');
  assert.equal(theme.tokens['--beta-only'], undefined);
  assert.ok(
    Object.values(theme.parts)
      .flat()
      .every((url) => url.includes(`/theme/${theme.id}/`)),
  );

  const themeDirectory = path.join(userDirectory, theme.id);
  const manifest = readManifest(themeDirectory);
  assert.equal(Object.hasOwn(manifest, 'extends'), false);
  assert.equal(manifest.appearance, 'light');
  assert.equal(manifest.name, 'Mixed Light');
  assert.equal(manifest.description, theme.description);
  assert.deepEqual(manifest.parts['base.tokens'], ['tokens.css']);
  assert.deepEqual(manifest.parts['chrome.sidebar'], ['parts/chrome-sidebar.css']);
  assert.deepEqual(manifest.parts['content.markdown'], ['parts/content-markdown.css']);
  for (const relativePath of Object.values(manifest.parts).flat()) {
    assert.equal(
      fs.existsSync(path.join(themeDirectory, ...relativePath.split('/'))),
      true,
      relativePath,
    );
  }
  assert.deepEqual(hiddenEntries(userDirectory, '.staging-'), []);
  assert.equal(fs.existsSync(path.join(themesDirectory, 'system', theme.id)), false);

  const tokensCss = readCss(themeDirectory, 'tokens.css');
  assert.match(tokensCss, /--bg: #f3efe6;/);
  assert.equal(tokensCss.includes('--beta-only'), false);

  const sidebarCss = readCss(themeDirectory, 'parts/chrome-sidebar.css');
  assert.match(sidebarCss, /^\.sidebar\s*\{/);
  const sidebarScoped = sidebarCss.slice(0, sidebarCss.indexOf('}') + 1);
  assert.match(sidebarScoped, /--beta-only: beta;/);
  assert.match(sidebarScoped, /--accent: #00aa00;/);
  assert.match(sidebarScoped, /--theme-scope-bg: var\(--bg\);/);
  assert.ok(sidebarCss.includes(MARKERS.betaSidebar));
  assert.equal(sidebarCss.includes('mdlocal://'), false);

  const markdownCss = readCss(themeDirectory, 'parts/content-markdown.css');
  assert.match(markdownCss, /^\.markdown-body\s*\{/);
  assert.ok(markdownCss.includes(MARKERS.betaMarkdown));
  assert.match(markdownCss, /--beta-only: beta;/);

  const toolbarCss = readCss(themeDirectory, 'parts/chrome-toolbar.css');
  assert.equal(toolbarCss.includes('--beta-only'), false);
  assert.equal(toolbarCss.includes(MARKERS.betaToolbar), false);
  assert.equal(toolbarCss.includes(MARKERS.alphaToolbar), false);
});

test('createTheme uses the selected user theme for appearance, tokens, and non-overridden base layers', (t) => {
  const { store, userDirectory } = setupCompositionStore(t);
  const result = store.createTheme({
    name: 'Alpha Mix',
    appearance: 'dark',
    globalThemeId: 'alpha',
    partThemes: { 'chrome.toolbar': 'beta' },
  });
  const { theme } = result;
  assert.equal(theme.appearance, 'light');
  assert.equal(theme.baseScheme, 'light');
  assert.equal(theme.description, '由「Alpha」组合保存，含 1 处区域覆盖。');
  assert.equal(theme.extends, null);
  assert.equal(theme.tokens['--accent'], '#aa0000');
  assert.equal(theme.tokens['--alpha-only'], 'alpha');
  assert.equal(theme.tokens['--beta-only'], undefined);

  const themeDirectory = path.join(userDirectory, theme.id);
  const manifest = readManifest(themeDirectory);
  assert.equal(manifest.appearance, 'light');
  assert.equal(Object.hasOwn(manifest, 'extends'), false);
  const tokensCss = readCss(themeDirectory, 'tokens.css');
  assert.match(tokensCss, /--alpha-only: alpha;/);
  assert.equal(tokensCss.includes('--beta-only'), false);

  const toolbarCss = readCss(themeDirectory, 'parts/chrome-toolbar.css');
  assert.match(toolbarCss, /^\.toolbar\s*\{/);
  const toolbarScope = toolbarCss.slice(0, toolbarCss.indexOf('}') + 1);
  assert.match(toolbarScope, /--beta-only: beta;/);
  assert.match(toolbarScope, /--theme-scope-bg: var\(--bg\);/);
  assert.equal(toolbarCss.includes(MARKERS.alphaToolbar), false);
  assert.ok(toolbarCss.includes(MARKERS.betaToolbar));
  assert.equal(toolbarCss.includes('mdlocal://'), false);

  const sidebarCss = readCss(themeDirectory, 'parts/chrome-sidebar.css');
  assert.ok(sidebarCss.includes(MARKERS.alphaSidebar));
  assert.equal(sidebarCss.includes('--beta-only'), false);
});

test('createTheme merges base.tokens overrides and skips scoped CSS for base.tokens', (t) => {
  const { store, userDirectory } = setupCompositionStore(t);
  const result = store.createTheme({
    name: 'Token Mix',
    appearance: 'light',
    globalThemeId: 'alpha',
    partThemes: { 'base.tokens': 'beta' },
  });
  const { theme } = result;
  assert.equal(theme.appearance, 'light');
  assert.equal(theme.description, '由「Alpha」组合保存，含 1 处区域覆盖。');
  assert.equal(theme.tokens['--accent'], '#00aa00');
  assert.equal(theme.tokens['--alpha-only'], 'alpha');
  assert.equal(theme.tokens['--beta-only'], 'beta');
  assert.equal(theme.tokens['--bg'], '#101216');

  const themeDirectory = path.join(userDirectory, theme.id);
  const tokensCss = readCss(themeDirectory, 'tokens.css');
  assert.match(tokensCss, /--alpha-only: alpha;/);
  assert.match(tokensCss, /--beta-only: beta;/);
  assert.match(tokensCss, /--accent: #00aa00;/);
  assert.match(tokensCss, /--bg: #101216;/);
  assert.equal(tokensCss.includes('mdlocal://'), false);

  const toolbarCss = readCss(themeDirectory, 'parts/chrome-toolbar.css');
  assert.ok(toolbarCss.includes(MARKERS.alphaToolbar));
  assert.equal(toolbarCss.includes(MARKERS.betaToolbar), false);
  assert.equal(toolbarCss.includes('--beta-only'), false);
});

test('per-region overrides replace global/base region CSS with the override source region layers', (t) => {
  const root = makeTempRoot(t);
  const { themesDirectory, userDirectory } = themePaths(root);
  const store = createThemeStore({ directory: themesDirectory, defaultsDirectory });
  store.refresh();

  writeTheme(userDirectory, 'night-flight', {
    manifest: {
      name: '夜航测试',
      description: '深色全局主题',
      version: '1.0.0',
      appearance: 'dark',
      extends: 'dark',
      parts: {
        'base.tokens': ['tokens.css'],
        'chrome.toolbar': ['toolbar.css'],
        'content.markdown': ['markdown.css'],
      },
    },
    files: {
      'tokens.css': ':root { --accent: #e0a55d; --night-only: night; }\n',
      'toolbar.css': `.toolbar { /* ${MARKERS.nightToolbar} */ background: rgb(5, 10, 15); }\n`,
      'markdown.css': `.markdown-body h2 { /* ${MARKERS.nightH2} */ border-left: 3px solid #e0a55d; border-radius: 6px; }\n`,
    },
  });
  writeTheme(userDirectory, 'mist', {
    manifest: {
      name: '青岚测试',
      description: '浅色正文来源',
      version: '1.0.0',
      appearance: 'light',
      extends: 'default-light',
      parts: {
        'base.tokens': ['tokens.css'],
        'content.markdown': ['markdown.css'],
      },
    },
    files: {
      'tokens.css': ':root { --accent: #3f7e6c; --mist-only: mist; }\n',
      'markdown.css': `.markdown-body h2 { /* ${MARKERS.mistH2} */ color: rgb(20, 40, 35); }\n`,
    },
  });
  writeTheme(userDirectory, 'pure-dark', {
    manifest: {
      name: '纯深色测试',
      description: '不继承默认主题的深色来源',
      version: '1.0.0',
      appearance: 'dark',
      parts: {
        'base.tokens': ['tokens.css'],
        'overlay.settings': ['settings.css'],
      },
    },
    files: {
      'tokens.css': ':root { --accent: #c0ffee; --pure-dark-only: yes; }\n',
      'settings.css': `.settings-sheet { /* ${MARKERS.pureDarkOverlay} */ color: rgb(200, 200, 200); }\n`,
    },
  });
  store.refresh();

  const nightMix = store.createTheme({
    name: '夜航 + 青岚正文',
    appearance: 'dark',
    globalThemeId: 'night-flight',
    partThemes: { 'content.markdown': 'mist' },
  });
  assert.equal(nightMix.theme.appearance, 'dark');
  assert.equal(
    nightMix.theme.description,
    '由「夜航测试」组合保存，含 1 处区域覆盖。',
  );
  assert.equal(nightMix.theme.tokens['--accent'], '#e0a55d');
  assert.equal(nightMix.theme.tokens['--night-only'], 'night');
  assert.equal(nightMix.theme.tokens['--mist-only'], undefined);

  const nightMixDirectory = path.join(userDirectory, nightMix.theme.id);
  const nightTokensCss = readCss(nightMixDirectory, 'tokens.css');
  assert.match(nightTokensCss, /--accent: #e0a55d;/);
  assert.match(nightTokensCss, /--night-only: night;/);
  assert.equal(nightTokensCss.includes('--mist-only'), false);

  const markdownCss = readCss(nightMixDirectory, 'parts/content-markdown.css');
  assert.match(markdownCss, /^\.markdown-body\s*\{/);
  const markdownScope = markdownCss.slice(0, markdownCss.indexOf('}') + 1);
  assert.match(markdownScope, /--accent: #3f7e6c;/);
  assert.match(markdownScope, /--mist-only: mist;/);
  assert.match(markdownScope, /--theme-scope-bg: var\(--bg\);/);
  assert.equal(markdownCss.includes('--night-only'), false);
  assert.ok(markdownCss.includes(MARKERS.mistH2));
  assert.ok(markdownCss.includes('color: rgb(20, 40, 35)'));
  assert.equal(markdownCss.includes(MARKERS.nightH2), false);
  assert.equal(markdownCss.includes('border-left: 3px solid #e0a55d'), false);
  assert.equal(markdownCss.includes(MARKERS.nightToolbar), false);
  assert.equal(
    markdownCss.split('font-family: var(--markdown-font').length - 1,
    1,
  );

  const toolbarCss = readCss(nightMixDirectory, 'parts/chrome-toolbar.css');
  assert.ok(toolbarCss.includes(MARKERS.nightToolbar));
  assert.equal(toolbarCss.includes(MARKERS.mistH2), false);
  assert.equal(toolbarCss.includes('--mist-only'), false);

  const crossAppearance = store.createTheme({
    name: '浅色底 + 深色弹窗',
    appearance: 'light',
    globalThemeId: null,
    partThemes: { 'overlay.settings': 'pure-dark' },
  });
  assert.equal(crossAppearance.theme.appearance, 'light');
  assert.equal(crossAppearance.theme.tokens['--bg'], '#f3efe6');
  assert.equal(crossAppearance.theme.tokens['--pure-dark-only'], undefined);
  assert.equal(crossAppearance.theme.description, '由「默认浅色」组合保存，含 1 处区域覆盖。');

  const crossDirectory = path.join(userDirectory, crossAppearance.theme.id);
  const crossTokensCss = readCss(crossDirectory, 'tokens.css');
  assert.equal(crossTokensCss.includes('--pure-dark-only'), false);

  const overlayCss = readCss(crossDirectory, 'parts/overlay-settings.css');
  assert.match(
    overlayCss,
    /^\.settings-tab-view,\s*\.settings-modal-backdrop,\s*\.settings-modal\s*\{/,
  );
  const overlayScope = overlayCss.slice(0, overlayCss.indexOf('}') + 1);
  assert.match(overlayScope, /--accent: #c0ffee;/);
  assert.match(overlayScope, /--pure-dark-only: yes;/);
  assert.match(overlayScope, /--theme-scope-bg: var\(--bg\);/);
  assert.ok(overlayCss.includes(MARKERS.pureDarkOverlay));
  assert.ok(
    overlayCss.includes('rgba(0, 0, 0, 0.55)'),
    'override source fallback must be the default theme for the source appearance (dark)',
  );
});

test('createTheme rebases relative CSS assets and copies them into the generated package', (t) => {
  const { store, userDirectory } = setupCompositionStore(t);
  writeTheme(userDirectory, 'asset-source', {
    manifest: {
      name: 'Asset Source',
      appearance: 'light',
      extends: 'light',
      parts: {
        'base.tokens': ['tokens.css'],
        'chrome.sidebar': ['sidebar.css'],
      },
    },
    files: {
      'tokens.css': ':root { --asset-accent: #abcdef; }\n',
      'sidebar.css': `.sidebar { /* ${MARKERS.assetSidebar} */ background-image: url("assets/pattern.svg"); }\n`,
      'assets/pattern.svg':
        '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="#123456"/></svg>',
    },
  });
  store.refresh();

  const result = store.createTheme({
    name: 'Asset Mix',
    appearance: 'light',
    globalThemeId: null,
    partThemes: { 'chrome.sidebar': 'asset-source' },
  });
  const { theme } = result;
  const themeDirectory = path.join(userDirectory, theme.id);
  const sidebarCss = readCss(themeDirectory, 'parts/chrome-sidebar.css');
  assert.match(sidebarCss, /^\.sidebar\s*\{/);
  assert.match(sidebarCss, /--asset-accent: #abcdef;/);
  assert.ok(sidebarCss.includes(MARKERS.assetSidebar));
  assert.ok(
    sidebarCss.includes('url("../assets/asset-source/assets/pattern.svg")'),
  );
  assert.equal(sidebarCss.includes('url("assets/pattern.svg")'), false);
  assert.equal(sidebarCss.includes('mdlocal://'), false);

  const copiedAssetPath = path.join(
    themeDirectory,
    'assets',
    'asset-source',
    'assets',
    'pattern.svg',
  );
  assert.equal(fs.existsSync(copiedAssetPath), true);
  assert.match(fs.readFileSync(copiedAssetPath, 'utf8'), /<svg/);
  assert.match(
    store.resolveAsset(theme.id, 'assets/asset-source/assets/pattern.svg')?.mimeType ?? '',
    /^image\//,
  );
  assert.equal(
    readCss(themeDirectory, 'tokens.css').includes('--asset-accent'),
    false,
  );
});

test('createTheme validates payloads, names across all scopes, and references without touching the store', (t) => {
  const { store, userDirectory } = setupCompositionStore(t);
  const initialThemes = store.listThemes().map((theme) => theme.id);
  const initialDirectories = fs.readdirSync(userDirectory).sort();

  const assertCreateError = (payload, expectedCode) => {
    assert.throws(
      () => store.createTheme(payload),
      (error) => {
        assert.equal(error.code, expectedCode, error.message);
        return true;
      },
    );
  };

  assertCreateError(null, 'invalid-payload');
  assertCreateError([], 'invalid-payload');
  assertCreateError(
    { name: '', appearance: 'light', globalThemeId: null, partThemes: {} },
    'invalid-name',
  );
  assertCreateError(
    { name: '   ', appearance: 'light', globalThemeId: null, partThemes: {} },
    'invalid-name',
  );
  assertCreateError(
    { name: 123, appearance: 'light', globalThemeId: null, partThemes: {} },
    'invalid-name',
  );
  assertCreateError(
    {
      name: 'x'.repeat(41),
      appearance: 'light',
      globalThemeId: null,
      partThemes: {},
    },
    'invalid-name',
  );
  assertCreateError(
    { name: '浅色', appearance: 'light', globalThemeId: null, partThemes: {} },
    'reserved',
  );
  assertCreateError(
    { name: '跟随系统', appearance: 'light', globalThemeId: null, partThemes: {} },
    'reserved',
  );
  assertCreateError(
    { name: 'LIGHT', appearance: 'light', globalThemeId: null, partThemes: {} },
    'reserved',
  );
  assertCreateError(
    { name: 'Follow System', appearance: 'light', globalThemeId: null, partThemes: {} },
    'reserved',
  );
  assertCreateError(
    { name: 'alpha', appearance: 'light', globalThemeId: null, partThemes: {} },
    'duplicate-name',
  );
  assertCreateError(
    { name: 'ALPHA', appearance: 'light', globalThemeId: null, partThemes: {} },
    'duplicate-name',
  );
  assertCreateError(
    { name: 'BETA', appearance: 'light', globalThemeId: null, partThemes: {} },
    'duplicate-name',
  );
  assertCreateError(
    { name: '默认浅色', appearance: 'light', globalThemeId: null, partThemes: {} },
    'duplicate-name',
  );
  assertCreateError(
    { name: '默认深色', appearance: 'light', globalThemeId: null, partThemes: {} },
    'duplicate-name',
  );
  assertCreateError(
    { name: 'Bad App', appearance: 'sepia', globalThemeId: null, partThemes: {} },
    'invalid-payload',
  );
  assertCreateError(
    { name: 'No App', globalThemeId: null, partThemes: {} },
    'invalid-payload',
  );
  assertCreateError(
    {
      name: 'Bad Global App',
      appearance: 'sepia',
      globalThemeId: 'alpha',
      partThemes: {},
    },
    'invalid-payload',
  );
  for (const globalId of [
    'light',
    'dark',
    'default-light',
    'default-dark',
    'does-not-exist',
    '../alpha',
  ]) {
    assertCreateError(
      {
        name: `Bad Global ${globalId}`,
        appearance: 'light',
        globalThemeId: globalId,
        partThemes: {},
      },
      'invalid-payload',
    );
  }
  assertCreateError(
    {
      name: 'Array Parts',
      appearance: 'light',
      globalThemeId: null,
      partThemes: [],
    },
    'invalid-payload',
  );
  assertCreateError(
    {
      name: 'Unknown Part',
      appearance: 'light',
      globalThemeId: null,
      partThemes: { 'chrome.unknown': 'alpha' },
    },
    'invalid-payload',
  );
  assertCreateError(
    {
      name: 'Unknown Source',
      appearance: 'light',
      globalThemeId: null,
      partThemes: { 'chrome.sidebar': 'does-not-exist' },
    },
    'invalid-payload',
  );
  assertCreateError(
    {
      name: 'Bad Source Id',
      appearance: 'light',
      globalThemeId: null,
      partThemes: { 'chrome.sidebar': '../alpha' },
    },
    'invalid-payload',
  );

  assert.deepEqual(store.listThemes().map((theme) => theme.id), initialThemes);
  assert.deepEqual(fs.readdirSync(userDirectory).sort(), initialDirectories);

  const emptyOverride = store.createTheme({
    name: 'Empty Override',
    globalThemeId: 'alpha',
    partThemes: { 'chrome.sidebar': '' },
  });
  assert.equal(emptyOverride.theme.appearance, 'light');
  assert.equal(
    emptyOverride.theme.description,
    '由「Alpha」组合保存，含 0 处区域覆盖。',
  );
  const emptyOverrideDirectory = path.join(userDirectory, emptyOverride.theme.id);
  const emptySidebar = readCss(emptyOverrideDirectory, 'parts/chrome-sidebar.css');
  assert.ok(emptySidebar.includes(MARKERS.alphaSidebar));
  assert.equal(emptySidebar.includes('--beta-only'), false);

  const noPartMap = store.createTheme({
    name: 'No Part Map',
    appearance: 'light',
    globalThemeId: null,
  });
  assert.equal(noPartMap.theme.description, '由「默认浅色」组合保存，含 0 处区域覆盖。');
  assert.equal(noPartMap.theme.extends, null);

  const maxLength = store.createTheme({
    name: 'x'.repeat(40),
    appearance: 'light',
    globalThemeId: null,
    partThemes: {},
  });
  assert.equal(maxLength.theme.name, 'x'.repeat(40));

  const aliasMix = store.createTheme({
    name: 'Alias Override',
    appearance: 'light',
    globalThemeId: null,
    partThemes: {
      'chrome.sidebar': 'default-light',
      'content.markdown': 'default-dark',
    },
  });
  assert.equal(
    aliasMix.theme.description,
    '由「默认浅色」组合保存，含 2 处区域覆盖。',
  );
  const aliasMixDirectory = path.join(userDirectory, aliasMix.theme.id);
  const aliasSidebar = readCss(aliasMixDirectory, 'parts/chrome-sidebar.css');
  assert.match(aliasSidebar, /^\.sidebar\s*\{/);
  assert.match(aliasSidebar, /--bg: #f3efe6;/);
  const aliasMarkdown = readCss(aliasMixDirectory, 'parts/content-markdown.css');
  assert.match(aliasMarkdown, /^\.markdown-body\s*\{/);
  assert.match(aliasMarkdown, /--bg: #101216;/);
});

test('createTheme accepts an installed system theme as the global base and keeps system/default targets read-only', (t) => {
  const { store, systemDirectory, userDirectory } = setupCompositionStore(t);
  writeTheme(systemDirectory, 'sys-base', {
    manifest: {
      name: 'System Base',
      description: 'Installed dark base',
      version: '1.0.0',
      appearance: 'dark',
      extends: 'default-dark',
      parts: {
        'base.tokens': ['tokens.css'],
        'chrome.toolbar': ['toolbar.css'],
      },
    },
    files: {
      'tokens.css': ':root { --accent: #123456; --sys-only: system; }\n',
      'toolbar.css': `.toolbar { /* ${MARKERS.systemToolbar} */ background: rgb(7, 8, 9); }\n`,
    },
  });
  store.refresh();
  assert.equal(readManifest(path.join(systemDirectory, 'sys-base')).extends, 'dark');

  assert.throws(
    () => store.updateTheme({ id: 'sys-base', partThemes: {} }),
    (error) => error.code === 'read-only',
  );
  assert.throws(
    () => store.renameTheme({ id: 'sys-base', name: 'Renamed' }),
    (error) => error.code === 'read-only',
  );

  const result = store.createTheme({
    name: 'Uses System Global',
    appearance: 'light',
    globalThemeId: 'sys-base',
    partThemes: {
      'chrome.sidebar': 'alpha',
      'content.markdown': 'default-dark',
    },
  });
  const { theme } = result;
  assert.equal(theme.appearance, 'dark');
  assert.equal(theme.baseScheme, 'dark');
  assert.equal(theme.description, '由「System Base」组合保存，含 2 处区域覆盖。');
  assert.equal(theme.tokens['--accent'], '#123456');
  assert.equal(theme.tokens['--sys-only'], 'system');

  const themeDirectory = path.join(userDirectory, theme.id);
  const tokensCss = readCss(themeDirectory, 'tokens.css');
  assert.match(tokensCss, /--accent: #123456;/);
  assert.match(tokensCss, /--sys-only: system;/);

  const toolbarCss = readCss(themeDirectory, 'parts/chrome-toolbar.css');
  assert.ok(toolbarCss.includes(MARKERS.systemToolbar));
  assert.equal(toolbarCss.includes('--sys-only'), false);

  const sidebarCss = readCss(themeDirectory, 'parts/chrome-sidebar.css');
  assert.match(sidebarCss, /^\.sidebar\s*\{/);
  assert.match(sidebarCss, /--alpha-only: alpha;/);
  assert.ok(sidebarCss.includes(MARKERS.alphaSidebar));
  assert.equal(sidebarCss.includes(MARKERS.systemToolbar), false);
  assert.equal(sidebarCss.includes('--sys-only'), false);

  const markdownCss = readCss(themeDirectory, 'parts/content-markdown.css');
  assert.match(markdownCss, /^\.markdown-body\s*\{/);
  assert.match(markdownCss, /--bg: #101216;/);
  assert.match(markdownCss, /--theme-scope-bg: var\(--bg\);/);

  assert.throws(
    () =>
      store.createTheme({
        name: 'system base',
        appearance: 'light',
        globalThemeId: null,
        partThemes: {},
      }),
    (error) => error.code === 'duplicate-name',
  );
});

test('updateTheme flattens a user theme, backs up the previous package, and layers overrides', (t) => {
  const { store, userDirectory, alphaDirectory } = setupCompositionStore(t);
  const previousManifest = readManifest(alphaDirectory);
  assert.equal(previousManifest.extends, 'light');
  const previousTokens = readCss(alphaDirectory, 'tokens.css');
  const previousSidebar = readCss(alphaDirectory, 'sidebar.css');

  const result = store.updateTheme({
    id: 'alpha',
    partThemes: { 'chrome.toolbar': 'beta', 'base.tokens': 'beta' },
  });
  const { theme } = result;

  assert.equal(theme.id, 'alpha');
  assert.equal(theme.name, 'Alpha');
  assert.equal(theme.description, 'Alpha 原生描述');
  assert.equal(theme.version, '1.2.3');
  assert.equal(theme.scope, 'user');
  assert.equal(theme.appearance, 'light');
  assert.equal(theme.baseScheme, 'light');
  assert.equal(theme.extends, null);
  assert.equal(theme.tokens['--accent'], '#00aa00');
  assert.equal(theme.tokens['--alpha-only'], 'alpha');
  assert.equal(theme.tokens['--beta-only'], 'beta');
  assert.equal(theme.tokens['--bg'], '#101216');
  assert.ok(
    Object.values(theme.parts)
      .flat()
      .every((url) => url.includes('/theme/alpha/')),
  );

  const manifest = readManifest(alphaDirectory);
  assert.equal(Object.hasOwn(manifest, 'extends'), false);
  assert.equal(manifest.name, 'Alpha');
  assert.equal(manifest.description, 'Alpha 原生描述');
  assert.equal(manifest.version, '1.2.3');
  assert.equal(manifest.appearance, 'light');
  for (const relativePath of Object.values(manifest.parts).flat()) {
    assert.equal(
      fs.existsSync(path.join(alphaDirectory, ...relativePath.split('/'))),
      true,
      relativePath,
    );
  }

  const tokensCss = readCss(alphaDirectory, 'tokens.css');
  assert.match(tokensCss, /--alpha-only: alpha;/);
  assert.match(tokensCss, /--beta-only: beta;/);
  assert.match(tokensCss, /--accent: #00aa00;/);
  assert.match(tokensCss, /--bg: #101216;/);

  const sidebarCss = readCss(alphaDirectory, 'parts/chrome-sidebar.css');
  assert.ok(sidebarCss.includes(MARKERS.alphaSidebar));
  assert.equal(sidebarCss.includes('--beta-only'), false);
  assert.equal(sidebarCss.includes(MARKERS.betaSidebar), false);

  const toolbarCss = readCss(alphaDirectory, 'parts/chrome-toolbar.css');
  assert.match(toolbarCss, /^\.toolbar\s*\{/);
  assert.match(toolbarCss.slice(0, toolbarCss.indexOf('}') + 1), /--beta-only: beta;/);
  assert.equal(toolbarCss.includes(MARKERS.alphaToolbar), false);
  assert.ok(toolbarCss.includes(MARKERS.betaToolbar));
  assert.equal(toolbarCss.includes('mdlocal://'), false);

  const backups = hiddenEntries(userDirectory, '.legacy-alpha-');
  assert.equal(backups.length, 1);
  const backupDirectory = path.join(userDirectory, backups[0]);
  const backupManifest = readManifest(backupDirectory);
  assert.equal(backupManifest.extends, 'light');
  assert.equal(backupManifest.name, previousManifest.name);
  assert.equal(readCss(backupDirectory, 'tokens.css'), previousTokens);
  assert.equal(readCss(backupDirectory, 'sidebar.css'), previousSidebar);
  assert.deepEqual(hiddenEntries(userDirectory, '.staging-'), []);
  assert.equal(
    result.themes.some((item) => item.id.startsWith('.legacy-')),
    false,
  );

  const idsAfterUpdate = result.themes.map((item) => item.id);
  assert.deepEqual(idsAfterUpdate, ['alpha', 'beta', 'dark', 'light']);

  const assertUpdateError = (payload, expectedCode) => {
    assert.throws(
      () => store.updateTheme(payload),
      (error) => {
        assert.equal(error.code, expectedCode, error.message);
        return true;
      },
    );
  };
  for (const target of ['light', 'dark', 'default-light', 'default-dark']) {
    assertUpdateError({ id: target, partThemes: {} }, 'read-only');
  }
  assertUpdateError({ id: 'does-not-exist', partThemes: {} }, 'not-found');
  assertUpdateError({ id: '../alpha', partThemes: {} }, 'invalid-payload');
  assertUpdateError(null, 'invalid-payload');
  assertUpdateError(
    { id: 'alpha', partThemes: { 'chrome.sidebar': 'does-not-exist' } },
    'invalid-payload',
  );
  assert.equal(hiddenEntries(userDirectory, '.legacy-alpha-').length, 1);
  assert.deepEqual(readManifest(alphaDirectory), manifest);
});

test('renameTheme updates only the manifest name for user themes and enforces name and scope rules', (t) => {
  const { store, userDirectory, alphaDirectory, betaDirectory } = setupCompositionStore(t);
  const previousManifest = readManifest(alphaDirectory);
  const previousTokens = readCss(alphaDirectory, 'tokens.css');

  const result = store.renameTheme({ id: 'alpha', name: '  Alpha Renamed  ' });
  assert.equal(result.theme.id, 'alpha');
  assert.equal(result.theme.name, 'Alpha Renamed');
  assert.equal(result.theme.description, 'Alpha 原生描述');
  assert.equal(result.theme.version, '1.2.3');
  assert.equal(result.theme.appearance, 'light');
  assert.equal(result.theme.extends, 'light');
  assert.equal(result.themes.find((item) => item.id === 'alpha').name, 'Alpha Renamed');
  assert.equal(result.themes.find((item) => item.id === 'beta').name, 'Beta');

  const manifest = readManifest(alphaDirectory);
  assert.equal(manifest.name, 'Alpha Renamed');
  assert.equal(manifest.extends, previousManifest.extends);
  assert.equal(manifest.description, previousManifest.description);
  assert.equal(manifest.version, previousManifest.version);
  assert.deepEqual(manifest.parts, previousManifest.parts);
  assert.equal(readCss(alphaDirectory, 'tokens.css'), previousTokens);
  assert.deepEqual(hiddenEntries(userDirectory, '.staging-'), []);

  const assertRenameError = (payload, expectedCode) => {
    assert.throws(
      () => store.renameTheme(payload),
      (error) => {
        assert.equal(error.code, expectedCode, error.message);
        return true;
      },
    );
  };
  const betaManifestBefore = readManifest(betaDirectory);
  assertRenameError({ id: 'beta', name: 'alpha renamed' }, 'duplicate-name');
  assertRenameError({ id: 'beta', name: 'ALPHA RENAMED' }, 'duplicate-name');
  assertRenameError({ id: 'alpha', name: '默认深色' }, 'duplicate-name');
  assertRenameError({ id: 'alpha', name: '深色' }, 'reserved');
  assertRenameError({ id: 'alpha', name: '   ' }, 'invalid-name');
  assertRenameError({ id: 'alpha', name: 'x'.repeat(41) }, 'invalid-name');
  assertRenameError({ id: 'alpha', name: 123 }, 'invalid-name');
  for (const target of ['light', 'dark', 'default-light', 'default-dark']) {
    assertRenameError({ id: target, name: 'New Name' }, 'read-only');
  }
  assertRenameError({ id: 'does-not-exist', name: 'New Name' }, 'not-found');
  assertRenameError({ id: '../alpha', name: 'New Name' }, 'invalid-payload');
  assertRenameError(null, 'invalid-payload');

  const unchangedManifest = readManifest(alphaDirectory);
  assert.equal(unchangedManifest.name, 'Alpha Renamed');
  assert.deepEqual(unchangedManifest.parts, previousManifest.parts);
  assert.deepEqual(readManifest(betaDirectory), betaManifestBefore);
});

test('theme error translation keys exist in Chinese and English', () => {
  const previousLanguage = getLanguage();
  try {
    const keys = [
      'theme.readOnly',
      'theme.invalidName',
      'theme.duplicateName',
      'theme.notFound',
      'theme.invalidRequest',
      'theme.operationFailed',
      'theme.reservedName',
      'theme.alreadyInstalled',
    ];
    for (const language of ['zh', 'en']) {
      setLanguage(language);
      for (const key of keys) {
        const message = t(key);
        assert.notEqual(message, key, `${language} missing ${key}`);
        assert.ok(message.trim().length > 0);
      }
      assert.ok(t('theme.operationFailed', { error: 'boom' }).includes('boom'));
    }
  } finally {
    setLanguage(previousLanguage);
  }
});
