const fs = require('node:fs');
const path = require('node:path');
const {
  IGNORED_DIRECTORIES,
  IMAGE_MIME_TYPES,
  MARKDOWN_EXTENSIONS,
  MAX_MARKDOWN_FILE_BYTES,
  MAX_TREE_DEPTH,
  MAX_TREE_ENTRIES,
} = require('./constants.cjs');
const { t } = require('./i18n.cjs');

function isMarkdownFile(filePath) {
  const extension = path.extname(filePath).slice(1).toLowerCase();
  return MARKDOWN_EXTENSIONS.includes(extension);
}

function getImageMimeType(filePath) {
  const extension = path.extname(filePath).toLowerCase();
  return IMAGE_MIME_TYPES[extension] || null;
}

function decodeReference(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function splitLocalReference(reference) {
  const hashIndex = reference.indexOf('#');
  const beforeHash = hashIndex >= 0 ? reference.slice(0, hashIndex) : reference;
  const anchor = hashIndex >= 0 ? decodeReference(reference.slice(hashIndex + 1)) : null;
  const queryIndex = beforeHash.indexOf('?');
  const pathPart = decodeReference(queryIndex >= 0 ? beforeHash.slice(0, queryIndex) : beforeHash);
  return {
    pathPart,
    anchor: anchor || null,
  };
}

function isPathInside(parent, child) {
  const relative = path.relative(parent, child);
  return (
    relative === '' ||
    (relative !== '..' &&
      !relative.startsWith(`..${path.sep}`) &&
      !path.isAbsolute(relative))
  );
}

/**
 * 维护“已授权阅读范围”。Markdown 内相对链接、图片只允许访问这些目录及其子目录。
 */
function createPathGuard() {
  const roots = new Set();

  function addRoot(rootPath) {
    try {
      const realRoot = fs.realpathSync.native(path.resolve(rootPath));
      roots.add(realRoot);
    } catch {
      // 无法解析的路径不进入白名单
    }
  }

  function resolveAllowed(targetPath) {
    try {
      const realTarget = fs.realpathSync.native(path.resolve(targetPath));
      for (const root of roots) {
        if (isPathInside(root, realTarget)) {
          return realTarget;
        }
      }
    } catch {
      // 不存在的目标按不可访问处理
    }
    return null;
  }

  function resolveDirectory(directoryPath) {
    const realDirectory = resolveAllowed(directoryPath);
    if (!realDirectory) {
      return null;
    }
    try {
      return fs.statSync(realDirectory).isDirectory() ? realDirectory : null;
    } catch {
      return null;
    }
  }

  return {
    addRoot,
    resolveAllowed,
    resolveDirectory,
  };
}

async function getPathKind(targetPath) {
  try {
    const stat = await fs.promises.stat(targetPath);
    if (stat.isDirectory()) {
      return 'folder';
    }
    if (stat.isFile()) {
      return 'file';
    }
    return 'other';
  } catch {
    return 'missing';
  }
}

async function readMarkdownFile(filePath) {
  let absolutePath = path.resolve(filePath);
  try {
    absolutePath = await fs.promises.realpath(absolutePath);
  } catch {
    throw new Error(t('error.fileUnavailable'));
  }
  let stat;
  try {
    stat = await fs.promises.stat(absolutePath);
  } catch {
    throw new Error(t('error.fileUnavailable'));
  }

  if (!stat.isFile()) {
    throw new Error(t('error.notAFile'));
  }

  if (!isMarkdownFile(absolutePath)) {
    throw new Error(
      t('error.unsupportedFileTypes', {
        extensions: MARKDOWN_EXTENSIONS.map((item) => `.${item}`).join(' / '),
      }),
    );
  }

  if (stat.size > MAX_MARKDOWN_FILE_BYTES) {
    throw new Error(t('error.fileTooLarge'));
  }

  let content;
  try {
    content = await fs.promises.readFile(absolutePath, 'utf8');
  } catch {
    throw new Error(t('error.readFileFailed'));
  }

  return {
    path: absolutePath,
    name: path.basename(absolutePath),
    content: content.replace(/^\uFEFF/, ''),
    baseDir: path.dirname(absolutePath),
    size: stat.size,
    modifiedAt: stat.mtimeMs,
  };
}

function compareDirectoryEntries(left, right) {
  if (left.isDirectory() !== right.isDirectory()) {
    return left.isDirectory() ? -1 : 1;
  }
  return left.name.localeCompare(right.name, 'zh-CN', {
    numeric: true,
    sensitivity: 'base',
  });
}

/**
 * 递归列出文件夹中的 Markdown 文件。隐藏目录、符号链接与常见构建目录会被跳过，
 * 入口数与层级均设有上限，避免超大目录拖垮阅读器界面。
 */
async function listFolder(folderPath) {
  let absolutePath = path.resolve(folderPath);
  try {
    absolutePath = await fs.promises.realpath(absolutePath);
  } catch {
    throw new Error(t('error.folderUnavailable'));
  }
  let rootStat;
  try {
    rootStat = await fs.promises.stat(absolutePath);
  } catch {
    throw new Error(t('error.folderUnavailable'));
  }
  if (!rootStat.isDirectory()) {
    throw new Error(t('error.notAFolder'));
  }

  const state = {
    entries: 0,
    fileCount: 0,
    truncated: false,
  };

  async function walk(directoryPath, depth) {
    if (depth > MAX_TREE_DEPTH) {
      state.truncated = true;
      return [];
    }

    let directoryEntries;
    try {
      directoryEntries = await fs.promises.readdir(directoryPath, { withFileTypes: true });
    } catch (error) {
      if (depth === 0) {
        throw new Error(t('error.readFolderFailed'));
      }
      return [];
    }

    directoryEntries.sort(compareDirectoryEntries);
    const nodes = [];

    for (const entry of directoryEntries) {
      if (state.entries >= MAX_TREE_ENTRIES) {
        state.truncated = true;
        break;
      }
      if (entry.name.startsWith('.') || entry.isSymbolicLink()) {
        continue;
      }

      const entryPath = path.join(directoryPath, entry.name);

      if (entry.isDirectory()) {
        if (IGNORED_DIRECTORIES.has(entry.name)) {
          continue;
        }
        const children = await walk(entryPath, depth + 1);
        nodes.push({
          type: 'directory',
          name: entry.name,
          path: entryPath,
          children,
        });
        state.entries += 1;
      } else if (entry.isFile() && isMarkdownFile(entry.name)) {
        nodes.push({
          type: 'file',
          name: entry.name,
          path: entryPath,
        });
        state.entries += 1;
        state.fileCount += 1;
      }
    }

    return nodes;
  }

  const nodes = await walk(absolutePath, 0);
  return {
    path: absolutePath,
    name: path.basename(absolutePath) || absolutePath,
    nodes,
    fileCount: state.fileCount,
    truncated: state.truncated,
  };
}

function resolveLinkedFile({ baseDir, href, guard }) {
  const realBase = guard.resolveDirectory(baseDir);
  if (!realBase) {
    throw new Error(t('error.readingPositionUnavailable'));
  }

  const { pathPart, anchor } = splitLocalReference(href);
  if (!pathPart) {
    return null;
  }

  const hasWindowsDriveLetter = /^[a-zA-Z]:[\\/]/.test(pathPart);
  if (!hasWindowsDriveLetter && /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(pathPart)) {
    throw new Error(t('error.localLinkTypeUnsupported'));
  }

  const targetPath = path.resolve(realBase, pathPart);
  const realTarget = guard.resolveAllowed(targetPath);
  if (!realTarget) {
    throw new Error(t('error.localLinkOutsideScope'));
  }

  let stat;
  try {
    stat = fs.statSync(realTarget);
  } catch {
    throw new Error(t('error.localLinkMissing'));
  }
  if (!stat.isFile()) {
    throw new Error(t('error.localLinkNotFile'));
  }
  if (!isMarkdownFile(realTarget)) {
    throw new Error(t('error.localLinkUnsupportedFile'));
  }

  return {
    path: realTarget,
    anchor,
  };
}

function resolveLocalImage({ baseDir, src, guard }) {
  const realBase = guard.resolveDirectory(baseDir);
  if (!realBase || !src) {
    return null;
  }

  const { pathPart } = splitLocalReference(src);
  if (!pathPart) {
    return null;
  }

  const hasWindowsDriveLetter = /^[a-zA-Z]:[\\/]/.test(pathPart);
  if (!hasWindowsDriveLetter && /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(pathPart)) {
    return null;
  }

  const targetPath = path.resolve(realBase, pathPart);
  const mimeType = getImageMimeType(targetPath);
  if (!mimeType) {
    return null;
  }

  const realTarget = guard.resolveAllowed(targetPath);
  if (!realTarget) {
    return null;
  }

  try {
    if (!fs.statSync(realTarget).isFile()) {
      return null;
    }
  } catch {
    return null;
  }

  return {
    path: realTarget,
    mimeType,
  };
}

module.exports = {
  createPathGuard,
  getImageMimeType,
  getPathKind,
  isPathInside,
  isMarkdownFile,
  listFolder,
  readMarkdownFile,
  resolveLinkedFile,
  resolveLocalImage,
  splitLocalReference,
};
