const fs = require('node:fs');
const path = require('node:path');
const initSqlJs = require('sql.js');
const {
  DEFAULT_SETTINGS,
  MAX_RECENT_FILES,
  RECENT_FILES_RESPONSE_LIMIT,
} = require('./constants.cjs');
const { resolveSettings, sanitizeSettingsPatch } = require('./settings.cjs');

const SCHEMA_VERSION = 1;
const SESSION_LAST_FILE_KEY = 'session.last_file';
const SESSION_OPEN_TABS_KEY = 'session.open_tabs';
const SESSION_LAST_FOLDER_KEY = 'session.last_folder';
const SESSION_OPEN_FOLDERS_KEY = 'session.open_folders';
const WINDOW_BOUNDS_KEY = 'window.bounds';

function normalizeOpenFileList(value) {
  if (!Array.isArray(value)) {
    return null;
  }
  const seen = new Set();
  const files = [];
  for (const filePath of value) {
    if (typeof filePath !== 'string' || !filePath || seen.has(filePath)) {
      continue;
    }
    seen.add(filePath);
    files.push(filePath);
  }
  return files;
}

async function createDatabase({ filePath, SqlJsConfig } = {}) {
  if (!filePath) {
    throw new Error('缺少配置文件路径');
  }

  const absolutePath = path.resolve(filePath);
  fs.mkdirSync(path.dirname(absolutePath), { recursive: true });

  const SQL = await initSqlJs(
    SqlJsConfig || {
      locateFile: () => require.resolve('sql.js/dist/sql-wasm.wasm'),
    },
  );

  let database;
  let recoveredFrom = null;

  if (fs.existsSync(absolutePath)) {
    try {
      database = new SQL.Database(fs.readFileSync(absolutePath));
      const integrity = database.exec('PRAGMA quick_check');
      if (integrity[0]?.values?.[0]?.[0] !== 'ok') {
        throw new Error('数据库完整性检查失败');
      }
    } catch (error) {
      try {
        database?.close();
      } catch {
      }
      recoveredFrom = `${absolutePath}.corrupt-${Date.now()}`;
      fs.renameSync(absolutePath, recoveredFrom);
      console.warn(`[database] 配置文件无法读取，已备份为 ${recoveredFrom}`);
      database = new SQL.Database();
    }
  } else {
    database = new SQL.Database();
  }

  function run(sql, params = []) {
    database.run(sql, params);
  }

  function query(sql, params = []) {
    const statement = database.prepare(sql);
    try {
      statement.bind(params);
      const rows = [];
      while (statement.step()) {
        rows.push(statement.getAsObject());
      }
      return rows;
    } finally {
      statement.free();
    }
  }

  function persist() {
    const exported = database.export();
    const temporaryPath = `${absolutePath}.tmp`;
    fs.writeFileSync(temporaryPath, Buffer.from(exported));
    fs.renameSync(temporaryPath, absolutePath);
  }

  function ensureSchema() {
    run(`
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )
    `);
    run(`
      CREATE TABLE IF NOT EXISTS recent_files (
        path TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        last_opened_at INTEGER NOT NULL,
        scroll_ratio REAL NOT NULL DEFAULT 0
      )
    `);
    run('CREATE INDEX IF NOT EXISTS idx_recent_files_last_opened_at ON recent_files(last_opened_at DESC)');
    run(`PRAGMA user_version = ${SCHEMA_VERSION}`);
  }

  ensureSchema();
  persist();

  function getRawSetting(key) {
    const rows = query('SELECT value FROM settings WHERE key = ?', [key]);
    if (rows.length === 0) {
      return undefined;
    }
    try {
      return JSON.parse(rows[0].value);
    } catch {
      return undefined;
    }
  }

  function setRawSetting(key, value) {
    run(
      'INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES (?, ?, ?)',
      [key, JSON.stringify(value), new Date().toISOString()],
    );
    persist();
  }

  function getSettings() {
    const storedSettings = {};
    const rows = query('SELECT key, value FROM settings');
    for (const row of rows) {
      if (!Object.prototype.hasOwnProperty.call(DEFAULT_SETTINGS, row.key)) {
        continue;
      }
      try {
        storedSettings[row.key] = JSON.parse(row.value);
      } catch {
        // 单条配置损坏时忽略，由默认值兜底
      }
    }
    return resolveSettings(storedSettings);
  }

  function updateSettings(patch) {
    const sanitized = sanitizeSettingsPatch(patch);
    const entries = Object.entries(sanitized);
    if (entries.length > 0) {
      const updatedAt = new Date().toISOString();
      run('BEGIN');
      try {
        for (const [key, value] of entries) {
          run(
            'INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES (?, ?, ?)',
            [key, JSON.stringify(value), updatedAt],
          );
        }
        run('COMMIT');
      } catch (error) {
        run('ROLLBACK');
        throw error;
      }
      persist();
    }
    return getSettings();
  }

  function getSession() {
    const lastFile = getRawSetting(SESSION_LAST_FILE_KEY);
    const legacyLastFolder = getRawSetting(SESSION_LAST_FOLDER_KEY);
    const storedOpenFiles = normalizeOpenFileList(getRawSetting(SESSION_OPEN_TABS_KEY));
    const openFiles =
      storedOpenFiles ??
      (typeof lastFile === 'string' && lastFile ? [lastFile] : []);
    const storedOpenFolders = normalizeOpenFileList(
      getRawSetting(SESSION_OPEN_FOLDERS_KEY),
    );
    const openFolders =
      storedOpenFolders ??
      (typeof legacyLastFolder === 'string' && legacyLastFolder
        ? [legacyLastFolder]
        : []);
    return {
      lastFile: typeof lastFile === 'string' && lastFile ? lastFile : null,
      openFiles,
      openFolders,
    };
  }

  function setSessionFile(filePath) {
    setRawSetting(SESSION_LAST_FILE_KEY, filePath);
  }

  function setSessionTabs(filePaths, activeFilePath) {
    const files = normalizeOpenFileList(filePaths) ?? [];
    const activeFile =
      typeof activeFilePath === 'string' && files.includes(activeFilePath)
        ? activeFilePath
        : null;
    const updatedAt = new Date().toISOString();
    run('BEGIN');
    try {
      run(
        'INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES (?, ?, ?)',
        [SESSION_OPEN_TABS_KEY, JSON.stringify(files), updatedAt],
      );
      if (activeFile) {
        run(
          'INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES (?, ?, ?)',
          [SESSION_LAST_FILE_KEY, JSON.stringify(activeFile), updatedAt],
        );
      } else {
        run('DELETE FROM settings WHERE key = ?', [SESSION_LAST_FILE_KEY]);
      }
      run('COMMIT');
    } catch (error) {
      run('ROLLBACK');
      throw error;
    }
    persist();
  }

  function setSessionFolders(folderPaths) {
    setRawSetting(SESSION_OPEN_FOLDERS_KEY, normalizeOpenFileList(folderPaths) ?? []);
  }

  function matchesStoredPath(storedPath, targetPath, isDirectory) {
    if (storedPath === targetPath) {
      return true;
    }
    return isDirectory && storedPath.startsWith(`${targetPath}${path.sep}`);
  }

  function remapStoredPath(storedPath, oldPath, newPath, isDirectory) {
    if (storedPath === oldPath) {
      return newPath;
    }
    if (isDirectory && storedPath.startsWith(`${oldPath}${path.sep}`)) {
      return `${newPath}${storedPath.slice(oldPath.length)}`;
    }
    return storedPath;
  }

  function renameStoredPaths(oldPath, newPath, isDirectory) {
    const recentRows = query(
      'SELECT path, last_opened_at, scroll_ratio FROM recent_files',
    );
    const affectedRows = recentRows.filter((row) =>
      matchesStoredPath(row.path, oldPath, isDirectory),
    );
    const lastFile = getRawSetting(SESSION_LAST_FILE_KEY);
    const lastFileAffected =
      typeof lastFile === 'string' &&
      matchesStoredPath(lastFile, oldPath, isDirectory);
    const storedOpenFiles = normalizeOpenFileList(
      getRawSetting(SESSION_OPEN_TABS_KEY),
    );
    const openFilesAffected =
      storedOpenFiles?.some((filePath) =>
        matchesStoredPath(filePath, oldPath, isDirectory),
      ) ?? false;

    if (affectedRows.length === 0 && !lastFileAffected && !openFilesAffected) {
      return;
    }

    run('BEGIN');
    try {
      for (const row of affectedRows) {
        const nextPath = remapStoredPath(row.path, oldPath, newPath, isDirectory);
        run('DELETE FROM recent_files WHERE path = ?', [row.path]);
        run(
          'INSERT OR REPLACE INTO recent_files (path, name, last_opened_at, scroll_ratio) VALUES (?, ?, ?, ?)',
          [nextPath, path.basename(nextPath), row.last_opened_at, row.scroll_ratio],
        );
      }
      if (lastFileAffected) {
        run(
          'INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES (?, ?, ?)',
          [
            SESSION_LAST_FILE_KEY,
            JSON.stringify(remapStoredPath(lastFile, oldPath, newPath, isDirectory)),
            new Date().toISOString(),
          ],
        );
      }
      if (storedOpenFiles && openFilesAffected) {
        const nextOpenFiles = normalizeOpenFileList(
          storedOpenFiles.map((filePath) =>
            remapStoredPath(filePath, oldPath, newPath, isDirectory),
          ),
        );
        run(
          'INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES (?, ?, ?)',
          [
            SESSION_OPEN_TABS_KEY,
            JSON.stringify(nextOpenFiles),
            new Date().toISOString(),
          ],
        );
      }
      run('COMMIT');
    } catch (error) {
      run('ROLLBACK');
      throw error;
    }
    persist();
  }

  function removeStoredPaths(targetPath, isDirectory) {
    const recentRows = query('SELECT path FROM recent_files');
    const affectedRows = recentRows.filter((row) =>
      matchesStoredPath(row.path, targetPath, isDirectory),
    );
    const lastFile = getRawSetting(SESSION_LAST_FILE_KEY);
    const lastFileAffected =
      typeof lastFile === 'string' &&
      matchesStoredPath(lastFile, targetPath, isDirectory);
    const storedOpenFiles = normalizeOpenFileList(
      getRawSetting(SESSION_OPEN_TABS_KEY),
    );
    const openFilesAffected =
      storedOpenFiles?.some((filePath) =>
        matchesStoredPath(filePath, targetPath, isDirectory),
      ) ?? false;

    if (affectedRows.length === 0 && !lastFileAffected && !openFilesAffected) {
      return;
    }

    run('BEGIN');
    try {
      for (const row of affectedRows) {
        run('DELETE FROM recent_files WHERE path = ?', [row.path]);
      }
      if (lastFileAffected) {
        run('DELETE FROM settings WHERE key = ?', [SESSION_LAST_FILE_KEY]);
      }
      if (storedOpenFiles && openFilesAffected) {
        const nextOpenFiles = storedOpenFiles.filter(
          (filePath) => !matchesStoredPath(filePath, targetPath, isDirectory),
        );
        run(
          'INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES (?, ?, ?)',
          [
            SESSION_OPEN_TABS_KEY,
            JSON.stringify(nextOpenFiles),
            new Date().toISOString(),
          ],
        );
      }
      run('COMMIT');
    } catch (error) {
      run('ROLLBACK');
      throw error;
    }
    persist();
  }

  function getWindowBounds() {
    const bounds = getRawSetting(WINDOW_BOUNDS_KEY);
    if (!bounds || typeof bounds !== 'object' || Array.isArray(bounds)) {
      return null;
    }
    return bounds;
  }

  function setWindowBounds(bounds) {
    setRawSetting(WINDOW_BOUNDS_KEY, bounds);
  }

  function getRecentFiles(limit = RECENT_FILES_RESPONSE_LIMIT) {
    return query(
      'SELECT path, name, last_opened_at, scroll_ratio FROM recent_files ORDER BY last_opened_at DESC LIMIT ?',
      [limit],
    ).map((row) => ({
      path: row.path,
      name: row.name,
      lastOpenedAt: Number(row.last_opened_at),
      scrollRatio: Number(row.scroll_ratio) || 0,
    }));
  }

  function getRecentFile(filePath) {
    const rows = query(
      'SELECT path, name, last_opened_at, scroll_ratio FROM recent_files WHERE path = ?',
      [filePath],
    );
    if (rows.length === 0) {
      return null;
    }
    const row = rows[0];
    return {
      path: row.path,
      name: row.name,
      lastOpenedAt: Number(row.last_opened_at),
      scrollRatio: Number(row.scroll_ratio) || 0,
    };
  }

  function addRecentFile(filePath, name) {
    const now = Date.now();
    run('BEGIN');
    try {
      run(
        'INSERT OR IGNORE INTO recent_files (path, name, last_opened_at, scroll_ratio) VALUES (?, ?, ?, 0)',
        [filePath, name, now],
      );
      run(
        'UPDATE recent_files SET name = ?, last_opened_at = ? WHERE path = ?',
        [name, now, filePath],
      );
      run(
        'DELETE FROM recent_files WHERE path NOT IN (SELECT path FROM recent_files ORDER BY last_opened_at DESC LIMIT ?)',
        [MAX_RECENT_FILES],
      );
      run('COMMIT');
    } catch (error) {
      run('ROLLBACK');
      throw error;
    }
    persist();
  }

  function saveScrollRatio(filePath, ratio) {
    const safeRatio = Math.min(1, Math.max(0, Number(ratio) || 0));
    run('UPDATE recent_files SET scroll_ratio = ? WHERE path = ?', [safeRatio, filePath]);
    if (database.getRowsModified() > 0) {
      persist();
    }
  }

  function removeRecentFile(filePath) {
    run('DELETE FROM recent_files WHERE path = ?', [filePath]);
    if (database.getRowsModified() > 0) {
      persist();
    }
  }

  function clearRecentFiles() {
    run('DELETE FROM recent_files');
    persist();
  }

  function getSqliteVersion() {
    const rows = query('SELECT sqlite_version() AS version');
    return rows.length > 0 ? String(rows[0].version) : null;
  }

  function dispose() {
    database.close();
  }

  return {
    filePath: absolutePath,
    recoveredFrom,
    getSettings,
    updateSettings,
    getSession,
    setSessionFile,
    setSessionTabs,
    setSessionFolders,
    renameStoredPaths,
    removeStoredPaths,
    getWindowBounds,
    setWindowBounds,
    getRecentFiles,
    getRecentFile,
    addRecentFile,
    saveScrollRatio,
    removeRecentFile,
    clearRecentFiles,
    getSqliteVersion,
    dispose,
  };
}

module.exports = {
  createDatabase,
};
