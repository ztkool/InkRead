const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createThemeStore } = require('../electron/theme-store.cjs');

const defaultsDirectory = path.join(
  __dirname,
  '..',
  'src',
  'themes',
  'defaults',
);

function makeTempRoot(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'md-reader-theme-store-'));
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

function writeTheme(parentDirectory, themeId, options = {}) {
  const themeDirectory = path.join(parentDirectory, themeId);
  fs.mkdirSync(themeDirectory, { recursive: true });
  const files = options.files ?? {
    'theme.css': ':root { --bg: #fafafa; --accent: #b85c38; }\n',
  };
  for (const [relativePath, content] of Object.entries(files)) {
    const filePath = path.join(themeDirectory, ...relativePath.split('/'));
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, content, 'utf8');
  }
  const manifest = options.manifest ?? {
    name: themeId,
    parts: { 'base.tokens': ['theme.css'] },
  };
  fs.writeFileSync(
    path.join(themeDirectory, 'theme.json'),
    options.rawManifest ?? JSON.stringify(manifest, null, 2),
    'utf8',
  );
  return themeDirectory;
}

function writeManifest(themeDirectory, manifest) {
  fs.writeFileSync(
    path.join(themeDirectory, 'theme.json'),
    JSON.stringify(manifest, null, 2),
    'utf8',
  );
}

function readManifest(themeDirectory) {
  return JSON.parse(fs.readFileSync(path.join(themeDirectory, 'theme.json'), 'utf8'));
}

function copySeedAsOldDefault(themesDirectory, scopeDirectoryName, seedId, oldId) {
  const target = path.join(themesDirectory, scopeDirectoryName, oldId);
  fs.cpSync(path.join(defaultsDirectory, seedId), target, { recursive: true });
  const manifest = readManifest(target);
  manifest.seedRevision = 3;
  manifest.version = '2.1.0';
  if (seedId === 'dark') {
    manifest.extends = 'default-light';
  }
  writeManifest(target, manifest);
  return target;
}

test('seeds light/dark defaults into default/ and scans user/ and system/ with descriptor fields and tokens', (t) => {
  const root = makeTempRoot(t);
  const { themesDirectory, defaultDirectory, systemDirectory, userDirectory } =
    themePaths(root);
  const store = createThemeStore({ directory: themesDirectory, defaultsDirectory });
  const initialThemes = store.refresh();

  assert.equal(initialThemes.length, 2);
  const light = initialThemes.find((theme) => theme.id === 'light');
  const dark = initialThemes.find((theme) => theme.id === 'dark');
  assert.ok(light);
  assert.ok(dark);

  assert.equal(light.scope, 'default');
  assert.equal(light.builtIn, true);
  assert.equal(light.appearance, 'light');
  assert.equal(light.baseScheme, 'light');
  assert.equal(light.extends, null);
  assert.equal(light.version, '2.2.0');
  assert.equal(light.tokens['--bg'], '#f3efe6');
  assert.equal(light.tokens['--markdown-font'], 'var(--font-serif)');
  assert.ok(Object.keys(light.tokens).every((name) => name.startsWith('--')));
  assert.match(
    light.parts['base.tokens'][0],
    /^mdlocal:\/\/theme\/light\/theme\.css\?v=/,
  );
  const lightManifest = readManifest(path.join(defaultDirectory, 'light'));
  assert.equal(lightManifest.seedRevision, 4);
  assert.equal(lightManifest.version, '2.2.0');

  assert.equal(dark.scope, 'default');
  assert.equal(dark.builtIn, true);
  assert.equal(dark.appearance, 'dark');
  assert.equal(dark.baseScheme, 'dark');
  assert.equal(dark.extends, 'light');
  assert.equal(dark.tokens['--bg'], '#101216');
  assert.match(
    dark.parts['base.tokens'][0],
    /^mdlocal:\/\/theme\/light\/theme\.css\?/,
  );
  assert.match(
    dark.parts['base.tokens'].at(-1),
    /^mdlocal:\/\/theme\/dark\/theme\.css\?/,
  );
  assert.deepEqual(fs.readdirSync(themesDirectory).sort(), ['default', 'system', 'user']);
  assert.deepEqual(fs.readdirSync(defaultDirectory).sort(), ['dark', 'light']);
  assert.equal(
    fs.existsSync(path.join(defaultDirectory, 'dark', 'theme.json')),
    true,
  );

  writeTheme(userDirectory, 'my-theme', {
    manifest: {
      name: 'My Theme',
      description: 'Sidebar skin',
      version: '1.2.0',
      appearance: 'light',
      extends: 'light',
      parts: {
        'base.tokens': ['theme.css'],
        'chrome.sidebar': ['sidebar.css'],
      },
    },
    files: {
      'theme.css': ':root { --accent: #123456; }\n',
      'sidebar.css': '.sidebar { background: rgb(1, 2, 3); }\n',
    },
  });
  writeTheme(systemDirectory, 'sys-theme', {
    manifest: {
      name: 'System Theme',
      description: 'Read-only installed theme',
      version: '1.0.0',
      appearance: 'dark',
      extends: 'default-dark',
      parts: { 'base.tokens': ['theme.css'] },
    },
    files: { 'theme.css': ':root { --accent: #654321; }\n' },
  });
  fs.writeFileSync(path.join(userDirectory, '.DS_Store'), 'ignored', 'utf8');
  fs.mkdirSync(path.join(userDirectory, '.hidden-theme'), { recursive: true });

  const themes = store.refresh();
  assert.equal(themes.length, 4);
  const custom = themes.find((theme) => theme.id === 'my-theme');
  assert.ok(custom);
  assert.equal(custom.scope, 'user');
  assert.equal(custom.builtIn, false);
  assert.equal(custom.appearance, 'light');
  assert.equal(custom.baseScheme, 'light');
  assert.equal(custom.extends, 'light');
  assert.equal(custom.tokens['--bg'], '#f3efe6');
  assert.equal(custom.tokens['--accent'], '#123456');
  assert.match(
    custom.parts['chrome.sidebar'].at(-1),
    /^mdlocal:\/\/theme\/my-theme\/sidebar\.css\?v=/,
  );
  assert.match(
    custom.parts['chrome.sidebar'][0],
    /^mdlocal:\/\/theme\/light\/parts\/chrome-sidebar\.css\?v=/,
  );

  const systemTheme = themes.find((theme) => theme.id === 'sys-theme');
  assert.ok(systemTheme);
  assert.equal(systemTheme.scope, 'system');
  assert.equal(systemTheme.builtIn, false);
  assert.equal(systemTheme.description, 'Read-only installed theme');
  assert.equal(systemTheme.appearance, 'dark');
  assert.equal(systemTheme.extends, 'dark');
  assert.equal(systemTheme.tokens['--accent'], '#654321');
  assert.equal(
    readManifest(path.join(systemDirectory, 'sys-theme')).extends,
    'dark',
  );
  assert.equal(store.listThemes().some((theme) => theme.id === '.hidden-theme'), false);
});

test('extracts tokens with comments, inherited chains, fallback defaults, and validates appearance', (t) => {
  const root = makeTempRoot(t);
  const { themesDirectory, userDirectory } = themePaths(root);
  const store = createThemeStore({ directory: themesDirectory, defaultsDirectory });
  store.refresh();

  writeTheme(userDirectory, 'token-parent', {
    manifest: {
      name: 'Token Parent',
      extends: 'default-dark',
      parts: { 'base.tokens': ['tokens.css'] },
    },
    files: {
      'tokens.css': `/* parent comment */
:root {
  /* --commented-out: nope; */
  --custom-parent: parent;
  --font-ui: 'A', 'B',
     sans-serif;
}
`,
    },
  });
  writeTheme(userDirectory, 'token-child', {
    manifest: {
      name: 'Token Child',
      extends: 'token-parent',
      parts: { 'base.tokens': ['tokens.css'] },
    },
    files: {
      'tokens.css': ':root { --custom-child: child; --bg: #010203; }\n',
    },
  });
  writeTheme(userDirectory, 'plain-light', {
    manifest: { name: 'Plain Light', parts: { 'base.tokens': ['tokens.css'] } },
    files: { 'tokens.css': ':root { --accent: #abcdef; }\n' },
  });
  writeTheme(userDirectory, 'alias-user', {
    manifest: {
      name: 'Alias User',
      appearance: 'light',
      extends: 'default-light',
      parts: { 'base.tokens': ['tokens.css'] },
    },
    files: { 'tokens.css': ':root { --alias-token: yes; }\n' },
  });
  writeTheme(userDirectory, 'bad-appearance', {
    manifest: {
      name: 'Bad Appearance',
      appearance: 'sepia',
      parts: { 'base.tokens': ['tokens.css'] },
    },
    files: { 'tokens.css': ':root { --accent: #000000; }\n' },
  });

  const themes = store.refresh();
  const byId = new Map(themes.map((theme) => [theme.id, theme]));

  const parent = byId.get('token-parent');
  assert.ok(parent);
  assert.equal(parent.appearance, 'dark');
  assert.equal(parent.extends, 'dark');
  assert.equal(
    readManifest(path.join(userDirectory, 'token-parent')).extends,
    'dark',
  );
  assert.equal(parent.tokens['--bg'], '#101216');
  assert.equal(parent.tokens['--custom-parent'], 'parent');
  assert.equal(parent.tokens['--font-ui'], "'A', 'B', sans-serif");
  assert.equal(parent.tokens['--commented-out'], undefined);

  const child = byId.get('token-child');
  assert.ok(child);
  assert.equal(child.appearance, 'dark');
  assert.equal(child.tokens['--custom-parent'], 'parent');
  assert.equal(child.tokens['--custom-child'], 'child');
  assert.equal(child.tokens['--bg'], '#010203');

  const plainLight = byId.get('plain-light');
  assert.ok(plainLight);
  assert.equal(plainLight.appearance, 'light');
  assert.equal(plainLight.tokens['--bg'], '#f3efe6');
  assert.equal(plainLight.tokens['--accent'], '#abcdef');

  const aliasUser = byId.get('alias-user');
  assert.ok(aliasUser);
  assert.equal(aliasUser.extends, 'light');
  assert.equal(aliasUser.appearance, 'light');
  assert.equal(aliasUser.tokens['--alias-token'], 'yes');
  assert.equal(aliasUser.tokens['--bg'], '#f3efe6');
  assert.equal(
    readManifest(path.join(userDirectory, 'alias-user')).extends,
    'light',
  );

  assert.equal(byId.has('bad-appearance'), false);
});

test('repairs invalid defaults and ignores invalid, reserved, or unknown entries', (t) => {
  const root = makeTempRoot(t);
  const { themesDirectory, defaultDirectory, systemDirectory, userDirectory } =
    themePaths(root);
  const store = createThemeStore({ directory: themesDirectory, defaultsDirectory });
  store.refresh();

  fs.writeFileSync(
    path.join(defaultDirectory, 'light', 'theme.json'),
    '{ broken',
    'utf8',
  );
  writeTheme(defaultDirectory, 'extra', {
    manifest: { name: 'Extra Default', parts: { 'base.tokens': ['theme.css'] } },
  });
  writeTheme(systemDirectory, 'light', {
    manifest: { name: 'Reserved System Light', parts: { 'base.tokens': ['theme.css'] } },
  });
  writeTheme(userDirectory, 'default-dark', {
    manifest: { name: 'Reserved User Dark', parts: { 'base.tokens': ['theme.css'] } },
  });
  writeTheme(userDirectory, 'bad-json', { rawManifest: '{ not-json' });
  writeTheme(userDirectory, 'missing-style', {
    manifest: {
      name: 'Missing Style',
      parts: { 'base.tokens': ['missing.css'] },
    },
    files: { 'theme.css': ':root { --bg: #ffffff; }\n' },
  });
  fs.writeFileSync(path.join(systemDirectory, '.DS_Store'), 'ignored', 'utf8');

  const themes = store.refresh();
  assert.ok(themes.find((theme) => theme.id === 'light'));
  assert.ok(themes.find((theme) => theme.id === 'dark'));
  assert.equal(themes.some((theme) => theme.id === 'extra'), false);
  assert.equal(themes.some((theme) => theme.id === 'bad-json'), false);
  assert.equal(themes.some((theme) => theme.id === 'missing-style'), false);
  assert.equal(themes.length, 2);

  const rootEntries = fs.readdirSync(themesDirectory);
  assert.equal(
    rootEntries.filter((name) => name.startsWith('.broken-light-')).length,
    1,
  );
  assert.equal(
    fs.existsSync(path.join(defaultDirectory, 'extra')),
    true,
  );
  store.refresh();
  assert.equal(
    fs.readdirSync(themesDirectory).filter((name) => name.startsWith('.broken-light-'))
      .length,
    1,
  );
});

test('serves whitelisted assets across scopes and blocks traversal', (t) => {
  const root = makeTempRoot(t);
  const { themesDirectory, systemDirectory, userDirectory } = themePaths(root);
  const store = createThemeStore({ directory: themesDirectory, defaultsDirectory });
  store.refresh();
  writeTheme(userDirectory, 'asset-theme', {
    manifest: {
      name: 'Asset Theme',
      appearance: 'light',
      parts: { 'base.tokens': ['theme.css'] },
    },
    files: {
      'theme.css': ':root { --accent: #123456; }\n',
      'assets/bg.png': 'not-a-real-png',
      'notes.txt': 'private',
    },
  });
  writeTheme(systemDirectory, 'system-asset', {
    manifest: { name: 'System Asset', parts: { 'base.tokens': ['theme.css'] } },
    files: {
      'theme.css': ':root { --accent: #654321; }\n',
      'assets/pattern.svg': '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
    },
  });
  store.refresh();

  assert.equal(
    store.resolveAsset('light', 'theme.css')?.mimeType,
    'text/css; charset=utf-8',
  );
  assert.equal(
    store.resolveAsset('dark', 'theme.css')?.mimeType,
    'text/css; charset=utf-8',
  );
  assert.match(store.resolveAsset('asset-theme', 'assets/bg.png')?.mimeType ?? '', /^image\//);
  assert.match(
    store.resolveAsset('system-asset', 'assets/pattern.svg')?.mimeType ?? '',
    /^image\//,
  );
  assert.equal(store.resolveAsset('asset-theme', 'notes.txt'), null);
  assert.equal(store.resolveAsset('asset-theme', 'theme.json'), null);
  assert.equal(store.resolveAsset('asset-theme', '../secret.txt'), null);
  assert.equal(store.resolveAsset('asset-theme', '/etc/passwd'), null);
  assert.equal(store.resolveAsset('unknown-theme', 'theme.css'), null);
  assert.equal(store.resolveAsset('default-light', 'theme.css'), null);
});

test('installs themes into system/ and rejects collisions, reserved IDs, and unresolved parents', (t) => {
  const root = makeTempRoot(t);
  const { themesDirectory, defaultDirectory, systemDirectory, userDirectory } =
    themePaths(root);
  const sourcesDirectory = path.join(root, 'sources');
  const store = createThemeStore({ directory: themesDirectory, defaultsDirectory });
  store.refresh();

  const source = writeTheme(sourcesDirectory, 'installed-theme', {
    manifest: {
      name: 'Installed Theme',
      description: 'Imported from folder',
      version: '1.0.0',
      appearance: 'dark',
      extends: 'default-dark',
      parts: {
        'base.tokens': ['tokens.css'],
        'chrome.sidebar': ['sidebar.css'],
      },
    },
    files: {
      'tokens.css': ':root { --accent: #123456; }\n',
      'sidebar.css': '.sidebar { color: rgb(1, 2, 3); }\n',
    },
  });
  const installed = store.installTheme(source);
  assert.equal(installed.id, 'installed-theme');
  assert.equal(installed.name, 'Installed Theme');
  assert.equal(installed.scope, 'system');
  assert.equal(installed.builtIn, false);
  assert.equal(installed.appearance, 'dark');
  assert.equal(installed.baseScheme, 'dark');
  assert.equal(installed.extends, 'dark');
  assert.equal(
    fs.existsSync(path.join(systemDirectory, 'installed-theme', 'theme.json')),
    true,
  );
  assert.equal(fs.existsSync(path.join(userDirectory, 'installed-theme')), false);
  assert.equal(
    readManifest(path.join(systemDirectory, 'installed-theme')).extends,
    'dark',
  );
  assert.ok(store.listThemes().find((theme) => theme.id === 'installed-theme'));

  assert.throws(
    () => store.installTheme(source),
    (error) => error.code === 'exists',
  );
  assert.throws(
    () => store.updateTheme({ id: 'installed-theme', partThemes: {} }),
    (error) => error.code === 'read-only',
  );
  assert.throws(
    () => store.renameTheme({ id: 'installed-theme', name: 'Renamed' }),
    (error) => error.code === 'read-only',
  );

  writeTheme(userDirectory, 'taken-name', {
    manifest: { name: 'Taken', parts: { 'base.tokens': ['theme.css'] } },
    files: { 'theme.css': ':root { --accent: #111111; }\n' },
  });
  const userCollisionSource = writeTheme(sourcesDirectory, 'taken-name', {
    manifest: { name: 'Taken Copy', parts: { 'base.tokens': ['theme.css'] } },
    files: { 'theme.css': ':root { --accent: #222222; }\n' },
  });
  store.refresh();
  assert.throws(
    () => store.installTheme(userCollisionSource),
    (error) => error.code === 'exists',
  );

  const lightSource = writeTheme(sourcesDirectory, 'light', {
    manifest: { name: 'Flat Light', parts: { 'base.tokens': ['theme.css'] } },
    files: { 'theme.css': ':root { --bg: #ffffff; }\n' },
  });
  assert.throws(
    () => store.installTheme(lightSource),
    (error) => error.code === 'exists',
  );
  assert.equal(fs.existsSync(path.join(systemDirectory, 'light')), false);
  assert.equal(fs.existsSync(path.join(defaultDirectory, 'light')), true);

  for (const reservedId of ['default-light', 'default-dark', 'system', 'default']) {
    const reservedSource = writeTheme(sourcesDirectory, reservedId, {
      manifest: { name: `Reserved ${reservedId}`, parts: { 'base.tokens': ['theme.css'] } },
      files: { 'theme.css': ':root { --accent: #333333; }\n' },
    });
    assert.throws(
      () => store.installTheme(reservedSource),
      (error) => error.code === 'reserved',
      reservedId,
    );
    assert.equal(fs.existsSync(path.join(systemDirectory, reservedId)), false);
  }

  const invalidSource = writeTheme(sourcesDirectory, 'invalid-theme', {
    manifest: { name: 'Invalid', parts: { 'base.tokens': ['missing.css'] } },
    files: { 'theme.css': ':root { --bg: #ffffff; }\n' },
  });
  assert.throws(
    () => store.installTheme(invalidSource),
    (error) => error.code === 'invalid-source',
  );

  const orphanSource = writeTheme(sourcesDirectory, 'orphan-theme', {
    manifest: {
      name: 'Orphan',
      extends: 'missing-parent',
      parts: { 'base.tokens': ['theme.css'] },
    },
    files: { 'theme.css': ':root { --bg: #ffffff; }\n' },
  });
  assert.throws(
    () => store.installTheme(orphanSource),
    (error) => error.code === 'invalid-source',
  );
  assert.equal(fs.existsSync(path.join(systemDirectory, 'orphan-theme')), false);
});

test('preserves valid edits to seeded default themes when seedRevision matches', (t) => {
  const root = makeTempRoot(t);
  const { themesDirectory, defaultDirectory } = themePaths(root);
  const store = createThemeStore({ directory: themesDirectory, defaultsDirectory });
  store.refresh();

  fs.writeFileSync(
    path.join(defaultDirectory, 'light', 'theme.css'),
    ':root {\n  --bg: #f3efe6;\n  --accent: #112233;\n}\n',
    'utf8',
  );
  const themes = store.refresh();
  const light = themes.find((theme) => theme.id === 'light');
  assert.ok(light);
  assert.equal(light.tokens['--accent'], '#112233');
  assert.match(
    fs.readFileSync(path.join(defaultDirectory, 'light', 'theme.css'), 'utf8'),
    /#112233/,
  );
  assert.equal(
    fs.readdirSync(themesDirectory).filter((name) => name.startsWith('.broken-')).length,
    0,
  );
});

test('resolves extends inheritance and per-part overrides across scopes', (t) => {
  const root = makeTempRoot(t);
  const { themesDirectory, userDirectory } = themePaths(root);
  const store = createThemeStore({ directory: themesDirectory, defaultsDirectory });
  store.refresh();

  writeTheme(userDirectory, 'parent-theme', {
    manifest: {
      name: 'Parent Theme',
      appearance: 'light',
      parts: {
        'base.tokens': ['tokens.css'],
        'chrome.sidebar': ['sidebar.css'],
      },
    },
    files: {
      'tokens.css': ':root { --custom-parent: parent; }\n',
      'sidebar.css': '.sidebar { color: rgb(1, 1, 1); }\n',
    },
  });
  writeTheme(userDirectory, 'child-theme', {
    manifest: {
      name: 'Child Theme',
      extends: 'parent-theme',
      parts: {
        'base.tokens': ['child-tokens.css'],
        'chrome.sidebar': ['child-sidebar.css'],
      },
    },
    files: {
      'child-tokens.css': ':root { --custom-child: child; }\n',
      'child-sidebar.css': '.sidebar { color: rgb(2, 2, 2); }\n',
    },
  });
  writeTheme(userDirectory, 'override-theme', {
    manifest: {
      name: 'Override Theme',
      extends: 'parent-theme',
      parts: {
        'base.tokens': ['override-tokens.css'],
        'chrome.sidebar': ['override-sidebar.css'],
      },
    },
    files: {
      'override-tokens.css': ':root { --custom-override: override; }\n',
      'override-sidebar.css': '.sidebar { color: rgb(3, 3, 3); }\n',
    },
  });

  const themes = store.refresh();
  const dark = themes.find((theme) => theme.id === 'dark');
  assert.ok(dark);
  assert.equal(dark.extends, 'light');
  assert.equal(dark.appearance, 'dark');
  assert.equal(dark.baseScheme, 'dark');
  assert.equal(dark.scope, 'default');

  const darkSettings = dark.parts['overlay.settings'];
  const lightSettingsIndex = darkSettings.findIndex((url) => url.includes('/theme/light/'));
  const darkSettingsIndex = darkSettings.findIndex((url) => url.includes('/theme/dark/'));
  assert.ok(lightSettingsIndex >= 0);
  assert.ok(darkSettingsIndex > lightSettingsIndex);

  const child = themes.find((theme) => theme.id === 'child-theme');
  assert.ok(child);
  assert.equal(child.extends, 'parent-theme');
  assert.equal(child.scope, 'user');
  assert.equal(child.appearance, 'light');
  assert.equal(child.baseScheme, 'light');
  assert.equal(child.tokens['--custom-parent'], 'parent');
  assert.equal(child.tokens['--custom-child'], 'child');
  assert.match(
    child.parts['chrome.sidebar'][0],
    /^mdlocal:\/\/theme\/parent-theme\/sidebar\.css\?/,
  );
  assert.match(
    child.parts['chrome.sidebar'].at(-1),
    /^mdlocal:\/\/theme\/child-theme\/child-sidebar\.css\?/,
  );
  assert.equal(child.parts['chrome.sidebar'].length, 2);

  const override = themes.find((theme) => theme.id === 'override-theme');
  assert.ok(override);
  assert.equal(override.tokens['--custom-parent'], 'parent');
  assert.equal(override.tokens['--custom-override'], 'override');
  assert.match(
    override.parts['chrome.sidebar'][0],
    /^mdlocal:\/\/theme\/parent-theme\/sidebar\.css\?/,
  );
  assert.match(
    override.parts['chrome.sidebar'].at(-1),
    /^mdlocal:\/\/theme\/override-theme\/override-sidebar\.css\?/,
  );
});

test('skips themes with missing or cyclic parents', (t) => {
  const root = makeTempRoot(t);
  const { themesDirectory, userDirectory } = themePaths(root);
  const store = createThemeStore({ directory: themesDirectory, defaultsDirectory });
  store.refresh();

  writeTheme(userDirectory, 'missing-parent', {
    manifest: {
      name: 'Missing Parent',
      extends: 'does-not-exist',
      parts: { 'base.tokens': ['theme.css'] },
    },
  });
  writeTheme(userDirectory, 'cycle-a', {
    manifest: {
      name: 'Cycle A',
      extends: 'cycle-b',
      parts: { 'base.tokens': ['theme.css'] },
    },
  });
  writeTheme(userDirectory, 'cycle-b', {
    manifest: {
      name: 'Cycle B',
      extends: 'cycle-a',
      parts: { 'base.tokens': ['theme.css'] },
    },
  });

  const themes = store.refresh();
  assert.equal(themes.length, 2);
  assert.equal(themes.some((theme) => theme.id === 'missing-parent'), false);
  assert.equal(themes.some((theme) => theme.id === 'cycle-a'), false);
  assert.equal(themes.some((theme) => theme.id === 'cycle-b'), false);
});

test('upgrades outdated default seeds in default/ with backups at root', (t) => {
  const root = makeTempRoot(t);
  const { themesDirectory, defaultDirectory } = themePaths(root);
  const store = createThemeStore({ directory: themesDirectory, defaultsDirectory });
  store.refresh();
  fs.mkdirSync(path.join(themesDirectory, '.legacy-default-light-555'), { recursive: true });

  writeManifest(path.join(defaultDirectory, 'light'), {
    name: '默认浅色',
    description: '旧版默认浅色',
    version: '2.1.0',
    seedRevision: 3,
    parts: { 'base.tokens': ['theme.css'] },
  });
  writeManifest(path.join(defaultDirectory, 'dark'), {
    name: '默认深色',
    description: '旧版默认深色',
    version: '2.1.0',
    seedRevision: 3,
    extends: 'default-light',
    parts: { 'base.tokens': ['theme.css'] },
  });

  const themes = store.refresh();
  const lightManifest = readManifest(path.join(defaultDirectory, 'light'));
  const darkManifest = readManifest(path.join(defaultDirectory, 'dark'));
  assert.equal(lightManifest.seedRevision, 4);
  assert.equal(lightManifest.version, '2.2.0');
  assert.ok(lightManifest.parts['chrome.sidebar']);
  assert.equal(darkManifest.seedRevision, 4);
  assert.equal(darkManifest.version, '2.2.0');
  assert.equal(darkManifest.extends, 'light');
  assert.equal(fs.existsSync(path.join(defaultDirectory, 'light', 'parts')), true);

  const rootEntries = fs.readdirSync(themesDirectory);
  assert.equal(rootEntries.filter((name) => name.startsWith('.legacy-light-')).length, 1);
  assert.equal(rootEntries.filter((name) => name.startsWith('.legacy-dark-')).length, 1);
  assert.equal(rootEntries.includes('.legacy-default-light-555'), true);
  assert.equal(rootEntries.includes('default-light'), false);
  assert.equal(rootEntries.includes('default-dark'), false);

  const dark = themes.find((theme) => theme.id === 'dark');
  assert.ok(dark);
  assert.ok(dark.parts['chrome.sidebar'].length > 0);
  assert.match(
    dark.parts['base.tokens'].at(-1),
    /^mdlocal:\/\/theme\/dark\/theme\.css\?/,
  );
  assert.ok(themes.find((theme) => theme.id === 'light').parts['base.controls']);
});

test('migrates the previous structured layout into default/, user/, and keeps system installed themes', (t) => {
  const root = makeTempRoot(t);
  const { themesDirectory, defaultDirectory, systemDirectory, userDirectory } =
    themePaths(root);
  fs.mkdirSync(themesDirectory, { recursive: true });
  copySeedAsOldDefault(themesDirectory, 'system', 'light', 'default-light');
  copySeedAsOldDefault(themesDirectory, 'system', 'dark', 'default-dark');
  writeTheme(systemDirectory, 'sys-installed', {
    manifest: {
      name: 'System Installed',
      appearance: 'dark',
      extends: 'default-dark',
      parts: { 'base.tokens': ['tokens.css'] },
    },
    files: { 'tokens.css': ':root { --accent: #123456; }\n' },
  });
  writeTheme(userDirectory, 'user-old', {
    manifest: {
      name: 'User Old',
      appearance: 'light',
      extends: 'default-light',
      parts: { 'base.tokens': ['tokens.css'] },
    },
    files: { 'tokens.css': ':root { --accent: #abcdef; }\n' },
  });
  writeTheme(userDirectory, 'user-modern', {
    manifest: {
      name: 'User Modern',
      appearance: 'light',
      extends: 'light',
      parts: { 'base.tokens': ['tokens.css'] },
    },
    files: { 'tokens.css': ':root { --accent: #fedcba; }\n' },
  });
  for (const name of ['.legacy-default-light-111', '.broken-default-dark-222', '.legacy-old-333']) {
    fs.mkdirSync(path.join(themesDirectory, name), { recursive: true });
  }
  fs.writeFileSync(path.join(themesDirectory, '.DS_Store'), 'ignored', 'utf8');

  const store = createThemeStore({ directory: themesDirectory, defaultsDirectory });
  const themes = store.refresh();
  assert.deepEqual(
    themes.map((theme) => `${theme.id}:${theme.scope}`),
    [
      'dark:default',
      'light:default',
      'sys-installed:system',
      'user-modern:user',
      'user-old:user',
    ],
  );
  assert.deepEqual(fs.readdirSync(defaultDirectory).sort(), ['dark', 'light']);
  assert.deepEqual(fs.readdirSync(systemDirectory).sort(), ['sys-installed']);
  assert.deepEqual(fs.readdirSync(userDirectory).sort(), ['user-modern', 'user-old']);

  assert.equal(readManifest(path.join(defaultDirectory, 'light')).seedRevision, 4);
  assert.equal(readManifest(path.join(defaultDirectory, 'dark')).extends, 'light');
  assert.equal(readManifest(path.join(systemDirectory, 'sys-installed')).extends, 'dark');
  assert.equal(readManifest(path.join(userDirectory, 'user-old')).extends, 'light');
  assert.equal(readManifest(path.join(userDirectory, 'user-modern')).extends, 'light');

  const rootEntries = fs.readdirSync(themesDirectory).sort();
  assert.equal(rootEntries.filter((name) => name.startsWith('.legacy-light-')).length, 1);
  assert.equal(rootEntries.filter((name) => name.startsWith('.legacy-dark-')).length, 1);
  for (const name of ['.legacy-default-light-111', '.broken-default-dark-222', '.legacy-old-333', '.DS_Store']) {
    assert.equal(rootEntries.includes(name), true, name);
  }
  assert.equal(rootEntries.includes('system'), true);
  assert.equal(rootEntries.includes('user'), true);
  assert.equal(rootEntries.includes('default'), true);
  assert.equal(rootEntries.includes('default-light'), false);
  assert.equal(rootEntries.includes('default-dark'), false);

  const byId = new Map(themes.map((theme) => [theme.id, theme]));
  assert.equal(byId.get('sys-installed').tokens['--accent'], '#123456');
  assert.equal(byId.get('user-old').tokens['--accent'], '#abcdef');
  assert.equal(byId.get('user-modern').tokens['--accent'], '#fedcba');

  store.refresh();
  assert.deepEqual(fs.readdirSync(themesDirectory).sort(), rootEntries);
});

test('migrates legacy flat root themes and backs up colliding root sources', (t) => {
  const root = makeTempRoot(t);
  const { themesDirectory, defaultDirectory, systemDirectory, userDirectory } =
    themePaths(root);
  fs.mkdirSync(themesDirectory, { recursive: true });
  fs.cpSync(path.join(defaultsDirectory, 'light'), path.join(themesDirectory, 'default-light'), {
    recursive: true,
  });
  fs.cpSync(path.join(defaultsDirectory, 'dark'), path.join(themesDirectory, 'default-dark'), {
    recursive: true,
  });
  writeTheme(themesDirectory, 'legacy-user', {
    manifest: {
      name: 'Legacy User',
      appearance: 'light',
      extends: 'default-light',
      parts: { 'base.tokens': ['tokens.css'] },
    },
    files: { 'tokens.css': ':root { --accent: #123456; }\n' },
  });
  writeTheme(themesDirectory, 'invalid-legacy', { rawManifest: '{ not-json' });
  fs.mkdirSync(path.join(themesDirectory, '.legacy-default-light-999'), { recursive: true });
  fs.writeFileSync(path.join(themesDirectory, '.DS_Store'), 'ignored', 'utf8');

  const store = createThemeStore({ directory: themesDirectory, defaultsDirectory });
  const themes = store.refresh();
  assert.deepEqual(
    themes.map((theme) => `${theme.id}:${theme.scope}`),
    ['dark:default', 'legacy-user:user', 'light:default'],
  );
  assert.deepEqual(fs.readdirSync(defaultDirectory).sort(), ['dark', 'light']);
  assert.deepEqual(fs.readdirSync(userDirectory).sort(), ['legacy-user']);
  assert.equal(
    readManifest(path.join(userDirectory, 'legacy-user')).extends,
    'light',
  );
  assert.equal(fs.existsSync(path.join(themesDirectory, 'legacy-user')), false);
  assert.equal(fs.existsSync(path.join(themesDirectory, 'default-light')), false);
  assert.equal(fs.existsSync(path.join(themesDirectory, 'default-dark')), false);
  assert.equal(fs.existsSync(path.join(themesDirectory, 'invalid-legacy')), true);
  assert.equal(
    fs.existsSync(path.join(themesDirectory, '.legacy-default-light-999')),
    true,
  );
  assert.equal(fs.existsSync(path.join(themesDirectory, '.DS_Store')), true);
  const rootAfterFirst = fs.readdirSync(themesDirectory).sort();
  store.refresh();
  assert.deepEqual(fs.readdirSync(themesDirectory).sort(), rootAfterFirst);

  // Collisions: existing default/light and user/legacy-user must win; root sources are backed up.
  writeTheme(themesDirectory, 'default-light', {
    manifest: { name: 'Legacy Flat Default', parts: { 'base.tokens': ['theme.css'] } },
    files: { 'theme.css': ':root { --bg: #000000; }\n' },
  });
  writeTheme(themesDirectory, 'legacy-user', {
    manifest: {
      name: 'Legacy Root User',
      appearance: 'light',
      parts: { 'base.tokens': ['theme.css'] },
    },
    files: { 'theme.css': ':root { --accent: #222222; }\n' },
  });
  writeTheme(themesDirectory, 'flat-new', {
    manifest: {
      name: 'Flat New',
      appearance: 'light',
      extends: 'default-light',
      parts: { 'base.tokens': ['theme.css'] },
    },
    files: { 'theme.css': ':root { --accent: #fedcba; }\n' },
  });
  fs.mkdirSync(path.join(themesDirectory, '.legacy-existing-444'), { recursive: true });

  const themesAfterCollision = store.refresh();
  assert.equal(
    themesAfterCollision.find((theme) => theme.id === 'legacy-user').name,
    'Legacy User',
  );
  assert.ok(themesAfterCollision.find((theme) => theme.id === 'flat-new'));
  assert.equal(
    readManifest(path.join(defaultDirectory, 'light')).name,
    '默认浅色',
  );
  assert.equal(
    readManifest(path.join(defaultDirectory, 'light')).seedRevision,
    4,
  );
  assert.equal(
    readManifest(path.join(userDirectory, 'flat-new')).extends,
    'light',
  );
  const rootAfterCollision = fs.readdirSync(themesDirectory).sort();
  assert.equal(
    rootAfterCollision.filter((name) => name.startsWith('.legacy-default-light-')).length,
    2,
  );
  assert.equal(
    rootAfterCollision.filter((name) => name.startsWith('.legacy-legacy-user-')).length,
    1,
  );
  assert.equal(rootAfterCollision.includes('.legacy-existing-444'), true);
  assert.equal(rootAfterCollision.includes('default-light'), false);
  assert.equal(rootAfterCollision.includes('legacy-user'), false);
  assert.equal(rootAfterCollision.includes('flat-new'), false);
  store.refresh();
  assert.deepEqual(fs.readdirSync(themesDirectory).sort(), rootAfterCollision);
  assert.equal(fs.existsSync(path.join(systemDirectory, 'flat-new')), false);
});

test('scans default → system → user with earlier scope winning and reserved/unknown entries ignored', (t) => {
  const root = makeTempRoot(t);
  const { themesDirectory, defaultDirectory, systemDirectory, userDirectory } =
    themePaths(root);
  const store = createThemeStore({ directory: themesDirectory, defaultsDirectory });
  store.refresh();

  writeTheme(defaultDirectory, 'extra', {
    manifest: { name: 'Extra Default', parts: { 'base.tokens': ['theme.css'] } },
  });
  writeTheme(systemDirectory, 'dup', {
    manifest: { name: 'System Dup', parts: { 'base.tokens': ['theme.css'] } },
  });
  writeTheme(userDirectory, 'dup', {
    manifest: { name: 'User Dup', parts: { 'base.tokens': ['theme.css'] } },
  });
  writeTheme(systemDirectory, 'light', {
    manifest: { name: 'System Light Collision', parts: { 'base.tokens': ['theme.css'] } },
  });
  writeTheme(userDirectory, 'default-dark', {
    manifest: { name: 'User Alias Collision', parts: { 'base.tokens': ['theme.css'] } },
  });
  // A colliding previous-layout default source backs up at root while default/light stays.
  writeTheme(systemDirectory, 'default-light', {
    manifest: { name: 'Legacy Structured Light', parts: { 'base.tokens': ['theme.css'] } },
    files: { 'theme.css': ':root { --bg: #000000; }\n' },
  });

  const themes = store.refresh();
  assert.deepEqual(
    themes.map((theme) => `${theme.id}:${theme.scope}`),
    ['dark:default', 'dup:system', 'light:default'],
  );
  assert.equal(themes.find((theme) => theme.id === 'dup').name, 'System Dup');
  assert.equal(fs.existsSync(path.join(systemDirectory, 'default-light')), false);
  assert.equal(
    fs.readdirSync(themesDirectory).filter((name) => name.startsWith('.legacy-default-light-'))
      .length,
    1,
  );
  assert.equal(fs.existsSync(path.join(defaultDirectory, 'extra')), true);
  store.refresh();
  assert.equal(
    fs.readdirSync(themesDirectory).filter((name) => name.startsWith('.legacy-default-light-'))
      .length,
    1,
  );
});
