const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const { setLanguage, t } = require('../electron/i18n.cjs');
const { normalizeBaseName } = require('../electron/file-operations.cjs');
const { readMarkdownFile } = require('../electron/files.cjs');

test('main process messages follow the selected language', async () => {
  setLanguage('zh');
  try {
    assert.equal(t('menu.openFile'), '打开文件…');
    assert.equal(t('menu.saveFile'), '保存');
    assert.equal(t('menu.toggleSourceMode'), '切换原格式 / 视图格式');
    assert.equal(t('dialog.unsavedQuitTitle'), '有未保存的修改');
    assert.equal(t('dialog.unsavedQuitSave'), '保存并关闭');
    assert.throws(() => normalizeBaseName('  '), /名称不能为空/);

    setLanguage('en');
    assert.equal(t('menu.openFile'), 'Open File…');
    assert.equal(t('menu.saveFile'), 'Save');
    assert.equal(t('menu.toggleSourceMode'), 'Toggle Source / View Format');
    assert.equal(t('dialog.unsavedQuitTitle'), 'Unsaved Changes');
    assert.equal(t('dialog.unsavedQuitSave'), 'Save and Close');
    assert.throws(() => normalizeBaseName('  '), /Name can't be empty/);
    await assert.rejects(
      readMarkdownFile(path.join(os.tmpdir(), 'md-reader-i18n-missing-file.md')),
      /The file doesn't exist or isn't accessible/,
    );
  } finally {
    setLanguage('zh');
  }
});
