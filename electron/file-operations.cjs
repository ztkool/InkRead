const fs = require('node:fs');
const fsp = fs.promises;
const path = require('node:path');
const { MARKDOWN_EXTENSIONS } = require('./constants.cjs');
const { isMarkdownFile } = require('./files.cjs');
const { t } = require('./i18n.cjs');

const INVALID_NAME_CHARACTERS = /[<>:"/\\|?*\u0000-\u001f]/;
const RESERVED_WINDOWS_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i;
const SUPPORTED_EXTENSIONS = MARKDOWN_EXTENSIONS.map((extension) => `.${extension}`).join(' / ');

function errorMessage(error) {
  return error instanceof Error ? error.message : String(error);
}

function fsErrorMessage(error, actionKey) {
  switch (error?.code) {
    case 'EEXIST':
      return t('error.sameNameExists');
    case 'ENOENT':
      return t('error.targetMissing');
    case 'EACCES':
    case 'EPERM':
      return t('error.noPermission');
    case 'ENOTEMPTY':
      return t('error.folderNotEmpty');
    case 'ENOSPC':
      return t('error.noDiskSpace');
    case 'EXDEV':
      return t('error.crossDevice');
    default:
      return t('error.operationFailed', {
        action: t(actionKey),
        error: errorMessage(error),
      });
  }
}

function normalizeBaseName(rawName) {
  const name = String(rawName ?? '').trim();
  if (!name) {
    throw new Error(t('error.nameEmpty'));
  }
  if (name === '.' || name === '..') {
    throw new Error(t('error.nameInvalid'));
  }
  if (name.startsWith('.')) {
    throw new Error(t('error.nameStartsWithDot'));
  }
  if (name.endsWith('.')) {
    throw new Error(t('error.nameEndsWithDot'));
  }
  if (INVALID_NAME_CHARACTERS.test(name)) {
    throw new Error(t('error.nameInvalidChars'));
  }
  if (RESERVED_WINDOWS_NAMES.test(name)) {
    throw new Error(t('error.nameReserved'));
  }
  if (name.length > 200) {
    throw new Error(t('error.nameTooLong'));
  }
  return name;
}

function normalizeFileName(rawName, fallbackExtension = '.md') {
  let name = normalizeBaseName(rawName);
  if (!path.extname(name)) {
    name = `${name}${fallbackExtension}`;
  }
  if (!isMarkdownFile(name)) {
    throw new Error(t('error.extensionUnsupported', { extensions: SUPPORTED_EXTENSIONS }));
  }
  return name;
}

async function pathExists(targetPath) {
  try {
    await fsp.lstat(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function isSameEntry(sourcePath, targetPath) {
  const [sourceStat, targetStat] = await Promise.all([
    fsp.stat(sourcePath),
    fsp.stat(targetPath),
  ]);
  if (sourceStat.ino !== 0 || targetStat.ino !== 0) {
    return sourceStat.dev === targetStat.dev && sourceStat.ino === targetStat.ino;
  }
  try {
    return fs.realpathSync.native(sourcePath) === fs.realpathSync.native(targetPath);
  } catch {
    return false;
  }
}

async function createMarkdownFile({ parentDirectory, name }) {
  const baseName = normalizeFileName(name, '.md');
  const targetPath = path.join(parentDirectory, baseName);
  try {
    await fsp.writeFile(targetPath, '', { encoding: 'utf8', flag: 'wx' });
  } catch (error) {
    throw new Error(fsErrorMessage(error, 'action.createFile'));
  }
  return { path: targetPath, name: baseName };
}

async function createFolder({ parentDirectory, name }) {
  const baseName = normalizeBaseName(name);
  const targetPath = path.join(parentDirectory, baseName);
  try {
    await fsp.mkdir(targetPath);
  } catch (error) {
    throw new Error(fsErrorMessage(error, 'action.createFolder'));
  }
  return { path: targetPath, name: baseName };
}

async function renameEntry({ sourcePath, isDirectory, newName }) {
  const fallbackExtension = isDirectory ? '' : path.extname(sourcePath) || '.md';
  const baseName = isDirectory
    ? normalizeBaseName(newName)
    : normalizeFileName(newName, fallbackExtension);
  const targetPath = path.join(path.dirname(sourcePath), baseName);

  if (targetPath === sourcePath) {
    throw new Error(t('error.sameName'));
  }

  if (await pathExists(targetPath)) {
    if (!(await isSameEntry(sourcePath, targetPath))) {
      throw new Error(t('error.sameNameExists'));
    }
  }

  try {
    await fsp.rename(sourcePath, targetPath);
  } catch (error) {
    throw new Error(fsErrorMessage(error, 'action.rename'));
  }
  return { path: targetPath, name: baseName };
}

async function deleteEntry({ targetPath, isDirectory }) {
  try {
    if (isDirectory) {
      await fsp.rm(targetPath, { recursive: true, force: false });
    } else {
      await fsp.unlink(targetPath);
    }
  } catch (error) {
    throw new Error(fsErrorMessage(error, 'action.delete'));
  }
}

function isSamePathOrChild(parentPath, candidatePath) {
  const relative = path.relative(parentPath, candidatePath);
  return (
    relative === '' ||
    (relative !== '..' &&
      !relative.startsWith(`..${path.sep}`) &&
      !path.isAbsolute(relative))
  );
}

async function moveEntry({ sourcePath, isDirectory, targetDirectory }) {
  if (
    typeof sourcePath !== 'string' ||
    typeof targetDirectory !== 'string' ||
    !sourcePath ||
    !targetDirectory
  ) {
    throw new Error(t('error.invalidArgument'));
  }
  if (
    path.resolve(path.dirname(sourcePath)) === path.resolve(targetDirectory)
  ) {
    throw new Error(t('error.alreadyInFolder'));
  }
  if (isDirectory && isSamePathOrChild(sourcePath, targetDirectory)) {
    throw new Error(t('error.cannotMoveIntoSelf'));
  }

  const baseName = path.basename(sourcePath);
  const targetPath = path.join(targetDirectory, baseName);
  if (await pathExists(targetPath)) {
    throw new Error(t('error.targetSameName'));
  }
  try {
    await fsp.rename(sourcePath, targetPath);
  } catch (error) {
    throw new Error(fsErrorMessage(error, 'action.move'));
  }
  return { path: targetPath, name: baseName };
}

function splitNameForCopy(name, isDirectory) {
  if (isDirectory) {
    return { stem: name, extension: '' };
  }
  const extension = path.extname(name);
  if (!extension) {
    return { stem: name, extension: '' };
  }
  return {
    stem: name.slice(0, name.length - extension.length) || name,
    extension,
  };
}

async function copyEntry({ sourcePath, isDirectory, targetDirectory }) {
  if (
    typeof sourcePath !== 'string' ||
    typeof targetDirectory !== 'string' ||
    !sourcePath ||
    !targetDirectory
  ) {
    throw new Error(t('error.invalidArgument'));
  }
  if (isDirectory && isSamePathOrChild(sourcePath, targetDirectory)) {
    throw new Error(t('error.cannotCopyIntoSelf'));
  }

  const baseName = path.basename(sourcePath);
  const { stem, extension } = splitNameForCopy(baseName, isDirectory);
  let targetPath = path.join(targetDirectory, baseName);
  let copyIndex = 0;
  while (await pathExists(targetPath)) {
    copyIndex += 1;
    if (copyIndex > 999) {
      throw new Error(t('error.tooManyCopies'));
    }
    const suffix =
      copyIndex === 1
        ? t('file.copySuffix')
        : t('file.copySuffixNumbered', { number: copyIndex });
    targetPath = path.join(targetDirectory, `${stem}${suffix}${extension}`);
  }

  try {
    await fsp.cp(sourcePath, targetPath, {
      recursive: true,
      errorOnExist: true,
      force: false,
      preserveTimestamps: true,
    });
  } catch (error) {
    if (error?.code !== 'EEXIST') {
      try {
        await fsp.rm(targetPath, { recursive: true, force: true });
      } catch {
      }
    }
    throw new Error(fsErrorMessage(error, 'action.copy'));
  }
  return { path: targetPath, name: path.basename(targetPath) };
}

module.exports = {
  copyEntry,
  createFolder,
  createMarkdownFile,
  deleteEntry,
  moveEntry,
  normalizeBaseName,
  normalizeFileName,
  renameEntry,
};
