const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const DRAFT_FILE_SUFFIX = '.json';

function hashPath(filePath) {
  return crypto.createHash('sha256').update(filePath, 'utf8').digest('hex');
}

function remapPath(storedPath, oldPath, newPath, isDirectory) {
  if (storedPath === oldPath) {
    return newPath;
  }
  if (isDirectory && storedPath.startsWith(`${oldPath}${path.sep}`)) {
    return `${newPath}${storedPath.slice(oldPath.length)}`;
  }
  return storedPath;
}

function createDraftStore({ directory } = {}) {
  if (typeof directory !== 'string' || !directory.trim()) {
    throw new Error('Missing draft cache directory');
  }
  const cacheDirectory = path.resolve(directory);

  function normalizeTarget(filePath) {
    if (typeof filePath !== 'string' || !filePath.trim()) {
      throw new Error('Missing draft path');
    }
    return path.resolve(filePath);
  }

  function draftFileFor(targetPath) {
    return path.join(
      cacheDirectory,
      `${hashPath(targetPath)}${DRAFT_FILE_SUFFIX}`,
    );
  }

  function listDraftFiles() {
    try {
      return fs
        .readdirSync(cacheDirectory)
        .filter((name) => name.endsWith(DRAFT_FILE_SUFFIX));
    } catch {
      return [];
    }
  }

  function readRecord(fileName) {
    let parsed;
    try {
      parsed = JSON.parse(
        fs.readFileSync(path.join(cacheDirectory, fileName), 'utf8'),
      );
    } catch {
      return null;
    }
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      typeof parsed.path !== 'string' ||
      typeof parsed.content !== 'string' ||
      typeof parsed.updatedAt !== 'number'
    ) {
      return null;
    }
    return {
      path: parsed.path,
      content: parsed.content,
      updatedAt: parsed.updatedAt,
    };
  }

  function writeRecord(targetPath, content, updatedAt) {
    const targetFile = draftFileFor(targetPath);
    const temporaryFile = `${targetFile}.${process.pid}.${Date.now()}.${Math.random()
      .toString(36)
      .slice(2)}.tmp`;
    fs.mkdirSync(cacheDirectory, { recursive: true });
    try {
      fs.writeFileSync(
        temporaryFile,
        JSON.stringify({
          version: 1,
          path: targetPath,
          content,
          updatedAt,
        }),
        'utf8',
      );
      fs.renameSync(temporaryFile, targetFile);
    } catch (error) {
      try {
        fs.rmSync(temporaryFile, { force: true });
      } catch {
      }
      throw error;
    }
  }

  function get(filePath) {
    if (typeof filePath !== 'string' || !filePath.trim()) {
      return null;
    }
    const targetPath = path.resolve(filePath);
    const record = readRecord(
      path.basename(draftFileFor(targetPath)),
    );
    if (!record || record.path !== targetPath) {
      return null;
    }
    return record;
  }

  function set(filePath, content) {
    const targetPath = normalizeTarget(filePath);
    if (typeof content !== 'string') {
      throw new Error('Invalid draft content');
    }
    const updatedAt = Date.now();
    writeRecord(targetPath, content, updatedAt);
    return { path: targetPath, updatedAt };
  }

  function remove(filePath) {
    let targetPath;
    try {
      targetPath = normalizeTarget(filePath);
    } catch {
      return false;
    }
    try {
      fs.rmSync(draftFileFor(targetPath), { force: true });
      return true;
    } catch {
      return false;
    }
  }

  function deleteIfContentMatches(filePath, content) {
    const draft = get(filePath);
    if (!draft || draft.content !== content) {
      return false;
    }
    return remove(draft.path);
  }

  function renamePath(oldPath, newPath, isDirectory) {
    if (typeof oldPath !== 'string' || typeof newPath !== 'string') {
      return 0;
    }
    const oldTarget = path.resolve(oldPath);
    const newTarget = path.resolve(newPath);
    if (oldTarget === newTarget) {
      return 0;
    }
    let renamed = 0;
    for (const fileName of listDraftFiles()) {
      const record = readRecord(fileName);
      if (!record) {
        continue;
      }
      const storedPath = path.resolve(record.path);
      const mappedPath = remapPath(
        storedPath,
        oldTarget,
        newTarget,
        Boolean(isDirectory),
      );
      if (mappedPath === storedPath) {
        continue;
      }
      try {
        writeRecord(mappedPath, record.content, record.updatedAt);
        fs.rmSync(path.join(cacheDirectory, fileName), { force: true });
        renamed += 1;
      } catch {
      }
    }
    return renamed;
  }

  function removePath(targetPath, isDirectory) {
    if (typeof targetPath !== 'string') {
      return 0;
    }
    const normalizedTarget = path.resolve(targetPath);
    let removed = 0;
    for (const fileName of listDraftFiles()) {
      const record = readRecord(fileName);
      if (!record) {
        continue;
      }
      const storedPath = path.resolve(record.path);
      const matches =
        storedPath === normalizedTarget ||
        (isDirectory &&
          storedPath.startsWith(`${normalizedTarget}${path.sep}`));
      if (!matches) {
        continue;
      }
      try {
        fs.rmSync(path.join(cacheDirectory, fileName), { force: true });
        removed += 1;
      } catch {
      }
    }
    return removed;
  }

  function clear() {
    try {
      fs.rmSync(cacheDirectory, { recursive: true, force: true });
      return true;
    } catch {
      return false;
    }
  }

  return {
    directory: cacheDirectory,
    get,
    set,
    delete: remove,
    deleteIfContentMatches,
    renamePath,
    removePath,
    clear,
  };
}

module.exports = {
  createDraftStore,
};
