const test = require('node:test');
const assert = require('node:assert/strict');
const { resolveSettings, sanitizeSettingsPatch } = require('../electron/settings.cjs');

test('sanitizeSettingsPatch keeps only valid enum values', () => {
  assert.deepEqual(
    sanitizeSettingsPatch({
      theme: 'midnight',
      fontFamily: 'comic',
      language: 'fr',
    }),
    {},
  );

  assert.deepEqual(
    sanitizeSettingsPatch({
      theme: 'dark',
      fontFamily: 'mono',
      language: 'en',
    }),
    {
      theme: 'dark',
      fontFamily: 'mono',
      language: 'en',
    },
  );
});

test('language setting accepts only zh and en', () => {
  assert.deepEqual(sanitizeSettingsPatch({ language: 'en' }), { language: 'en' });
  assert.deepEqual(sanitizeSettingsPatch({ language: 'zh' }), { language: 'zh' });
  assert.deepEqual(sanitizeSettingsPatch({ language: 'fr' }), {});
});

test('autoSave setting accepts only booleans', () => {
  assert.deepEqual(sanitizeSettingsPatch({ autoSave: false }), { autoSave: false });
  assert.deepEqual(sanitizeSettingsPatch({ autoSave: 'yes' }), {});
  assert.deepEqual(sanitizeSettingsPatch({ autoSave: 1 }), {});
});

test('viewMode setting accepts only edit and read', () => {
  assert.deepEqual(sanitizeSettingsPatch({ viewMode: 'read' }), { viewMode: 'read' });
  assert.deepEqual(sanitizeSettingsPatch({ viewMode: 'edit' }), { viewMode: 'edit' });
  assert.deepEqual(sanitizeSettingsPatch({ viewMode: 'preview' }), {});
});

test('renderHtml setting accepts only booleans', () => {
  assert.deepEqual(sanitizeSettingsPatch({ renderHtml: false }), { renderHtml: false });
  assert.deepEqual(sanitizeSettingsPatch({ renderHtml: true }), { renderHtml: true });
  assert.deepEqual(sanitizeSettingsPatch({ renderHtml: 'yes' }), {});
});

test('sanitizeSettingsPatch clamps and aligns numeric settings', () => {
  assert.deepEqual(
    sanitizeSettingsPatch({
      fontSize: 99,
      lineHeight: 0.2,
      contentWidth: 5000,
    }),
    {
      fontSize: 24,
      lineHeight: 1.4,
      contentWidth: 1080,
    },
  );

  assert.deepEqual(
    sanitizeSettingsPatch({
      fontSize: 16.2,
      lineHeight: 1.77,
      contentWidth: 815,
    }),
    {
      fontSize: 16,
      lineHeight: 1.75,
      contentWidth: 820,
    },
  );
});

test('sanitizeSettingsPatch ignores invalid types and unknown keys', () => {
  assert.deepEqual(
    sanitizeSettingsPatch({
      sidebarOpen: 'yes',
      tocOpen: 1,
      lastFile: '/tmp/secret.md',
      unknown: true,
      fontSize: Number.NaN,
    }),
    {},
  );
});

test('resolveSettings fills defaults for missing or corrupt values', () => {
  assert.deepEqual(resolveSettings(null), {
    theme: 'system',
    globalTheme: '',
    partThemes: {},
    fontFamily: 'serif',
    fontSize: 17,
    lineHeight: 1.8,
    contentWidth: 820,
    sidebarOpen: true,
    tocOpen: false,
    language: 'zh',
    autoSave: true,
    viewMode: 'edit',
    renderHtml: true,
  });

  assert.deepEqual(
    resolveSettings({
      theme: 'light',
      fontSize: 'bad',
      sidebarOpen: false,
    }),
    {
      theme: 'light',
      globalTheme: '',
      partThemes: {},
      fontFamily: 'serif',
      fontSize: 17,
      lineHeight: 1.8,
      contentWidth: 820,
      sidebarOpen: false,
      tocOpen: false,
      language: 'zh',
      autoSave: true,
      viewMode: 'edit',
      renderHtml: true,
    },
  );
});

test('theme plugin settings sanitize theme ids and part overrides', () => {
  assert.deepEqual(sanitizeSettingsPatch({ globalTheme: '' }), { globalTheme: '' });
  assert.deepEqual(sanitizeSettingsPatch({ globalTheme: 'my-theme' }), {
    globalTheme: 'my-theme',
  });
  assert.deepEqual(sanitizeSettingsPatch({ globalTheme: '../escape' }), {});
  assert.deepEqual(sanitizeSettingsPatch({ globalTheme: 'light' }), {});
  assert.deepEqual(sanitizeSettingsPatch({ globalTheme: 'dark' }), {});
  assert.deepEqual(sanitizeSettingsPatch({ globalTheme: 'default-light' }), {});
  assert.deepEqual(sanitizeSettingsPatch({ globalTheme: 'default-dark' }), {});

  assert.deepEqual(
    sanitizeSettingsPatch({
      partThemes: {
        'chrome.sidebar': 'my-theme',
        'chrome.toolbar': 'light',
        'chrome.tabs': 'dark',
        'chrome.shell': 'default-light',
        'content.markdown': 'default-dark',
        'bad key': 'ignored',
        'overlay.about-dialog': '1',
      },
    }),
    {
      partThemes: {
        'chrome.sidebar': 'my-theme',
        'chrome.toolbar': 'light',
        'chrome.tabs': 'dark',
        'chrome.shell': 'light',
        'content.markdown': 'dark',
        'overlay.about-dialog': '1',
      },
    },
  );
  assert.deepEqual(sanitizeSettingsPatch({ partThemes: {} }), { partThemes: {} });
  assert.deepEqual(sanitizeSettingsPatch({ partThemes: ['not-an-object'] }), {});
  assert.deepEqual(
    sanitizeSettingsPatch({ partThemes: { 'content.markdown': '..' } }),
    { partThemes: {} },
  );
});

test('resolveSettings normalizes legacy default theme references', () => {
  assert.deepEqual(
    resolveSettings({
      theme: 'light',
      globalTheme: 'default-light',
      partThemes: {
        'chrome.sidebar': 'default-dark',
        'content.markdown': 'light',
        'overlay.settings': 'my-theme',
      },
    }),
    {
      theme: 'light',
      globalTheme: '',
      partThemes: {
        'chrome.sidebar': 'dark',
        'content.markdown': 'light',
        'overlay.settings': 'my-theme',
      },
      fontFamily: 'serif',
      fontSize: 17,
      lineHeight: 1.8,
      contentWidth: 820,
      sidebarOpen: true,
      tocOpen: false,
      language: 'zh',
      autoSave: true,
      viewMode: 'edit',
      renderHtml: true,
    },
  );

  assert.deepEqual(
    resolveSettings({
      globalTheme: 'dark',
      partThemes: { 'chrome.toolbar': 'default-light' },
    }),
    {
      theme: 'system',
      globalTheme: '',
      partThemes: { 'chrome.toolbar': 'light' },
      fontFamily: 'serif',
      fontSize: 17,
      lineHeight: 1.8,
      contentWidth: 820,
      sidebarOpen: true,
      tocOpen: false,
      language: 'zh',
      autoSave: true,
      viewMode: 'edit',
      renderHtml: true,
    },
  );
});
