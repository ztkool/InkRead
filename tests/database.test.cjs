const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const initSqlJs = require('sql.js');
const { createDatabase } = require('../electron/database.cjs');

function tempPath(name = 'reader.db') {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'md-reader-database-'));
  return {
    root,
    filePath: path.join(root, name),
  };
}

test('settings, session and recent files persist in a .db file', async () => {
  const { root, filePath } = tempPath();
  let database;
  try {
    database = await createDatabase({ filePath });
    assert.equal(database.filePath, filePath);
    assert.equal(fs.existsSync(filePath), true);
    assert.equal(database.getSettings().theme, 'system');
    assert.equal(database.getSettings().language, 'zh');
    assert.equal(database.getSettings().autoSave, true);
    assert.equal(database.getSettings().viewMode, 'edit');
    assert.equal(database.getSettings().renderHtml, true);
    assert.equal(database.getSession().lastFile, null);
    assert.deepEqual(database.getSession().openFiles, []);
    assert.deepEqual(database.getSession().openFolders, []);
    assert.equal(typeof database.getSqliteVersion(), 'string');

    const updated = database.updateSettings({
      theme: 'dark',
      globalTheme: 'my-theme',
      partThemes: { 'chrome.sidebar': 'my-theme' },
      fontSize: 99,
      sidebarOpen: false,
      language: 'en',
      autoSave: false,
      viewMode: 'read',
      renderHtml: false,
    });
    assert.equal(updated.theme, 'dark');
    assert.equal(updated.globalTheme, 'my-theme');
    assert.deepEqual(updated.partThemes, { 'chrome.sidebar': 'my-theme' });
    assert.equal(updated.fontSize, 24);
    assert.equal(updated.sidebarOpen, false);
    assert.equal(updated.language, 'en');
    assert.equal(updated.autoSave, false);
    assert.equal(updated.viewMode, 'read');
    assert.equal(updated.renderHtml, false);

    database.setSessionFile('/notes/guide.md');
    database.setSessionFolders(['/notes']);
    database.setWindowBounds({ x: 10, y: 20, width: 1200, height: 800 });
    database.addRecentFile('/notes/guide.md', 'guide.md');
    database.saveScrollRatio('/notes/guide.md', 0.42);

    assert.deepEqual(database.getSession(), {
      lastFile: '/notes/guide.md',
      openFiles: ['/notes/guide.md'],
      openFolders: ['/notes'],
    });
    assert.deepEqual(database.getWindowBounds(), {
      x: 10,
      y: 20,
      width: 1200,
      height: 800,
    });
    assert.equal(database.getRecentFile('/notes/guide.md').scrollRatio, 0.42);

    database.dispose();
    database = await createDatabase({ filePath });

    assert.equal(database.getSettings().theme, 'dark');
    assert.equal(database.getSettings().globalTheme, 'my-theme');
    assert.deepEqual(database.getSettings().partThemes, {
      'chrome.sidebar': 'my-theme',
    });
    assert.equal(database.getSettings().fontSize, 24);
    assert.equal(database.getSettings().language, 'en');
    assert.equal(database.getSettings().autoSave, false);
    assert.equal(database.getSettings().viewMode, 'read');
    assert.equal(database.getSettings().renderHtml, false);
    assert.equal(database.getRecentFiles()[0].path, '/notes/guide.md');
    assert.equal(database.getRecentFiles()[0].scrollRatio, 0.42);
    assert.equal(database.getSession().lastFile, '/notes/guide.md');
    assert.deepEqual(database.getSession().openFiles, ['/notes/guide.md']);
    assert.deepEqual(database.getSession().openFolders, ['/notes']);

    database.removeRecentFile('/notes/guide.md');
    assert.equal(database.getRecentFiles().length, 0);
    assert.equal(database.getRecentFile('/notes/guide.md'), null);

    database.addRecentFile('/notes/other.md', 'other.md');
    database.clearRecentFiles();
    assert.deepEqual(database.getRecentFiles(), []);
  } finally {
    try {
      database?.dispose();
    } catch {
    }
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('a corrupt database is backed up and replaced with defaults', async () => {
  const { root, filePath } = tempPath('broken.db');
  let database;
  try {
    fs.writeFileSync(filePath, 'not a sqlite database');
    database = await createDatabase({ filePath });
    assert.match(database.recoveredFrom, /broken\.db\.corrupt-\d+$/);
    assert.equal(fs.existsSync(database.recoveredFrom), true);
    assert.equal(database.getSettings().theme, 'system');
    assert.equal(database.getRecentFiles().length, 0);
  } finally {
    try {
      database?.dispose();
    } catch {
    }
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('open folders persist, deduplicate, and clear from session', async () => {
  const { root, filePath } = tempPath();
  let database;
  try {
    database = await createDatabase({ filePath });
    database.setSessionFolders(['/notes', '/notes', '/archive', '']);
    assert.deepEqual(database.getSession().openFolders, ['/notes', '/archive']);

    database.setSessionFolders([]);
    assert.deepEqual(database.getSession().openFolders, []);
    database.dispose();
    database = await createDatabase({ filePath });
    assert.deepEqual(database.getSession().openFolders, []);
  } finally {
    try {
      database?.dispose();
    } catch {
    }
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('legacy last_folder is read as one open folder', async () => {
  const { root, filePath } = tempPath();
  let database;
  try {
    database = await createDatabase({ filePath });
    database.dispose();
    database = null;

    const SQL = await initSqlJs({
      locateFile: () => require.resolve('sql.js/dist/sql-wasm.wasm'),
    });
    const rawDatabase = new SQL.Database(fs.readFileSync(filePath));
    try {
      rawDatabase.run(
        'INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES (?, ?, ?)',
        ['session.last_folder', JSON.stringify('/notes'), new Date().toISOString()],
      );
      fs.writeFileSync(filePath, Buffer.from(rawDatabase.export()));
    } finally {
      rawDatabase.close();
    }

    database = await createDatabase({ filePath });
    assert.deepEqual(database.getSession().openFolders, ['/notes']);
    database.setSessionFolders(['/archive']);
    assert.deepEqual(database.getSession().openFolders, ['/archive']);
  } finally {
    try {
      database?.dispose();
    } catch {
    }
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('renameStoredPaths and removeStoredPaths keep recent files and session in sync', async () => {
  const { root, filePath } = tempPath();
  let database;
  try {
    database = await createDatabase({ filePath });
    database.setSessionFile('/notes/a.md');
    database.addRecentFile('/notes/a.md', 'a.md');
    database.addRecentFile('/notes/sub/b.md', 'b.md');
    database.addRecentFile('/other/c.md', 'c.md');
    database.saveScrollRatio('/notes/a.md', 0.35);

    database.renameStoredPaths('/notes', '/archive', true);
    assert.deepEqual(database.getSession(), {
      lastFile: '/archive/a.md',
      openFiles: ['/archive/a.md'],
      openFolders: [],
    });
    assert.deepEqual(
      database
        .getRecentFiles()
        .map((file) => file.path)
        .sort(),
      ['/archive/a.md', '/archive/sub/b.md', '/other/c.md'],
    );
    assert.equal(database.getRecentFile('/archive/a.md').name, 'a.md');
    assert.equal(database.getRecentFile('/archive/a.md').scrollRatio, 0.35);

    database.removeStoredPaths('/archive/sub', true);
    assert.deepEqual(
      database
        .getRecentFiles()
        .map((file) => file.path)
        .sort(),
      ['/archive/a.md', '/other/c.md'],
    );

    database.renameStoredPaths('/archive/a.md', '/archive/a-renamed.md', false);
    assert.equal(database.getSession().lastFile, '/archive/a-renamed.md');
    assert.deepEqual(database.getSession().openFiles, ['/archive/a-renamed.md']);
    assert.equal(database.getRecentFile('/archive/a.md'), null);
    assert.equal(database.getRecentFile('/archive/a-renamed.md').scrollRatio, 0.35);

    database.removeStoredPaths('/archive/a-renamed.md', false);
    assert.equal(database.getSession().lastFile, null);
    assert.deepEqual(database.getSession().openFiles, []);
    assert.deepEqual(
      database.getRecentFiles().map((file) => file.path),
      ['/other/c.md'],
    );

    database.dispose();
    database = await createDatabase({ filePath });
    assert.equal(database.getSession().lastFile, null);
    assert.deepEqual(database.getSession().openFiles, []);
    assert.deepEqual(database.getSession().openFolders, []);
    assert.deepEqual(
      database.getRecentFiles().map((file) => file.path),
      ['/other/c.md'],
    );
  } finally {
    try {
      database?.dispose();
    } catch {
    }
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('open document tabs persist and follow rename and delete operations', async () => {
  const { root, filePath } = tempPath();
  let database;
  try {
    database = await createDatabase({ filePath });
    database.setSessionTabs(
      ['/notes/a.md', '/notes/b.md', '/notes/a.md', ''],
      '/notes/b.md',
    );
    assert.deepEqual(database.getSession(), {
      lastFile: '/notes/b.md',
      openFiles: ['/notes/a.md', '/notes/b.md'],
      openFolders: [],
    });

    database.renameStoredPaths('/notes', '/archive', true);
    assert.deepEqual(database.getSession(), {
      lastFile: '/archive/b.md',
      openFiles: ['/archive/a.md', '/archive/b.md'],
      openFolders: [],
    });

    database.removeStoredPaths('/archive/b.md', false);
    assert.deepEqual(database.getSession(), {
      lastFile: null,
      openFiles: ['/archive/a.md'],
      openFolders: [],
    });

    database.setSessionTabs(['/archive/a.md'], '/archive/not-open.md');
    assert.deepEqual(database.getSession(), {
      lastFile: null,
      openFiles: ['/archive/a.md'],
      openFolders: [],
    });

    database.dispose();
    database = await createDatabase({ filePath });
    assert.deepEqual(database.getSession().openFiles, ['/archive/a.md']);
    assert.equal(database.getSession().lastFile, null);
  } finally {
    try {
      database?.dispose();
    } catch {
    }
    fs.rmSync(root, { recursive: true, force: true });
  }
});
