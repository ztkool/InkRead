const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const {
  app,
  BrowserWindow,
  Menu,
  clipboard,
  dialog,
  ipcMain,
  nativeImage,
  protocol,
  screen,
  shell,
} = require('electron');
const {
  MARKDOWN_EXTENSIONS,
  MAX_MARKDOWN_FILE_BYTES,
  RECENT_FILES_RESPONSE_LIMIT,
} = require('./constants.cjs');
const { createDatabase } = require('./database.cjs');
const { createDraftStore } = require('./drafts.cjs');
const { createThemeStore } = require('./theme-store.cjs');
const {
  createPathGuard,
  getPathKind,
  isPathInside,
  isMarkdownFile,
  listFolder,
  readMarkdownFile,
  resolveLinkedFile,
  resolveLocalImage,
} = require('./files.cjs');
const {
  copyEntry,
  createFolder,
  createMarkdownFile,
  deleteEntry,
  moveEntry,
  renameEntry,
} = require('./file-operations.cjs');
const { getLanguage, setLanguage, t } = require('./i18n.cjs');

// Keep the userData folder on the English brand name while all visible app
// names follow the interface language. This path must never depend on the
// selected UI language.
const USER_DATA_NAME = 'InkRead';
const APP_ID = 'local.moread.markdown-reader';
const RENDERER_PATH = path.join(__dirname, '..', 'dist', 'renderer', 'index.html');
const APP_ICON_PATH = path.join(__dirname, '..', 'assets', 'icons', 'icon.png');

app.setName(USER_DATA_NAME);
if (process.platform === 'win32') {
  app.setAppUserModelId(APP_ID);
}

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'mdlocal',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
    },
  },
]);

let mainWindow = null;
let database = null;
let databasePath = null;
let draftStore = null;
let themeStore = null;
let guard = createPathGuard();
let boundsSaveTimer = null;
let quitRequested = false;
let watchedFile = {
  filePath: null,
  listener: null,
  writeMtimeMs: null,
  writeSize: null,
};
const openFolders = new Set();
const openFilePaths = new Set();
const watchedFolders = new Map();

function resolveDatabasePath() {
  const override = process.env.MD_READER_DATABASE_PATH;
  if (override && override.trim()) {
    return path.resolve(override);
  }
  return path.join(app.getPath('userData'), 'markdown-reader.db');
}

function errorMessage(error) {
  return error instanceof Error ? error.message : String(error);
}

function deleteDraftSafely(filePath) {
  if (!draftStore) {
    return;
  }
  try {
    draftStore.delete(filePath);
  } catch (error) {
    console.warn('[draft] 无法删除本地草稿', error);
  }
}

function renameDraftsSafely(fromPath, toPath, isDirectory) {
  if (!draftStore) {
    return;
  }
  try {
    draftStore.renamePath(fromPath, toPath, isDirectory);
  } catch (error) {
    console.warn('[draft] 无法同步重命名后的本地草稿', error);
  }
}

function removeDraftsSafely(targetPath, isDirectory) {
  if (!draftStore) {
    return;
  }
  try {
    draftStore.removePath(targetPath, isDirectory);
  } catch (error) {
    console.warn('[draft] 无法清理本地草稿', error);
  }
}

function clearDraftCache() {
  if (!draftStore) {
    return;
  }
  try {
    if (!draftStore.clear()) {
      console.warn('[draft] 无法清空本地草稿缓存');
    }
  } catch (error) {
    console.warn('[draft] 无法清空本地草稿缓存', error);
  }
}

function applyApplicationIcon() {
  if (process.platform !== 'darwin' || !app.dock) {
    return;
  }
  const image = nativeImage.createFromPath(APP_ICON_PATH);
  if (image.isEmpty()) {
    console.warn('[icon] 无法加载应用图标');
    return;
  }
  app.dock.setIcon(image);
}

function sendToRenderer(channel, ...args) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, ...args);
  }
}

function sendMenuAction(action) {
  sendToRenderer('menu:action', action);
}

function openExternalSafe(rawUrl) {
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    return false;
  }
  if (!['http:', 'https:', 'mailto:'].includes(url.protocol)) {
    return false;
  }
  void shell.openExternal(url.toString()).catch((error) => {
    console.error('[shell] 无法打开外部链接', error);
  });
  return true;
}

function registerProtocolHandler() {
  protocol.handle('mdlocal', async (request) => {
    try {
      const url = new URL(request.url);
      if (url.hostname === 'theme') {
        const encodedSegments = url.pathname.split('/').slice(1);
        if (encodedSegments.length < 2) {
          return new Response('Not found', { status: 404 });
        }
        let segments;
        try {
          segments = encodedSegments.map((segment) => decodeURIComponent(segment));
        } catch {
          return new Response('Not found', { status: 404 });
        }
        const [themeId, ...relativeParts] = segments;
        const resolved = themeStore?.resolveAsset(themeId, relativeParts.join('/'));
        if (!resolved) {
          return new Response('Not found', { status: 404 });
        }
        const data = await fs.promises.readFile(resolved.path);
        return new Response(data, {
          status: 200,
          headers: {
            'Content-Type': resolved.mimeType,
            'Cache-Control': 'no-store',
          },
        });
      }
      if (url.hostname !== 'image') {
        return new Response('Not found', { status: 404 });
      }
      const baseDir = url.searchParams.get('base') || '';
      const source = url.searchParams.get('src') || '';
      const resolved = resolveLocalImage({ baseDir, src: source, guard });
      if (!resolved) {
        return new Response('Not found', { status: 404 });
      }
      const data = await fs.promises.readFile(resolved.path);
      return new Response(data, {
        status: 200,
        headers: {
          'Content-Type': resolved.mimeType,
          'Cache-Control': 'no-store',
        },
      });
    } catch {
      return new Response('Not found', { status: 404 });
    }
  });
}

function recommendedWindowBounds() {
  const workArea = screen.getPrimaryDisplay().workArea;
  const saved = database?.getWindowBounds();
  const fallbackWidth = Math.min(1380, workArea.width);
  const fallbackHeight = Math.min(880, workArea.height);

  if (!saved) {
    return {
      width: fallbackWidth,
      height: fallbackHeight,
    };
  }

  const width = Math.min(workArea.width, Math.max(980, Number(saved.width) || fallbackWidth));
  const height = Math.min(workArea.height, Math.max(640, Number(saved.height) || fallbackHeight));
  const x = Number(saved.x);
  const y = Number(saved.y);

  if (Number.isFinite(x) && Number.isFinite(y)) {
    const visible = screen.getAllDisplays().some((display) => {
      const area = display.workArea;
      const overlapWidth = Math.max(0, Math.min(x + width, area.x + area.width) - Math.max(x, area.x));
      const overlapHeight = Math.max(0, Math.min(y + height, area.y + area.height) - Math.max(y, area.y));
      return overlapWidth * overlapHeight >= 10000;
    });
    if (visible) {
      return { x: Math.round(x), y: Math.round(y), width, height };
    }
  }

  return { width, height };
}

function saveWindowBoundsNow() {
  if (!database || !mainWindow || mainWindow.isDestroyed()) {
    return;
  }
  if (mainWindow.isMinimized() || mainWindow.isFullScreen() || mainWindow.isMaximized()) {
    return;
  }
  database.setWindowBounds(mainWindow.getBounds());
}

function scheduleWindowBoundsSave() {
  if (boundsSaveTimer) {
    clearTimeout(boundsSaveTimer);
  }
  boundsSaveTimer = setTimeout(() => {
    boundsSaveTimer = null;
    saveWindowBoundsNow();
  }, 450);
}

function createWindow() {
  const savedBounds = recommendedWindowBounds();
  const windowOptions = {
    ...savedBounds,
    minWidth: 960,
    minHeight: 640,
    show: false,
    title: t('brand.name'),
    icon: APP_ICON_PATH,
    backgroundColor: '#f4f0e8',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: process.platform === 'darwin' ? { x: 16, y: 18 } : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  };

  mainWindow = new BrowserWindow(windowOptions);
  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });
  mainWindow.on('resize', scheduleWindowBoundsSave);
  mainWindow.on('move', scheduleWindowBoundsSave);
  mainWindow.on('close', () => {
    if (boundsSaveTimer) {
      clearTimeout(boundsSaveTimer);
      boundsSaveTimer = null;
    }
    saveWindowBoundsNow();
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    openExternalSafe(url);
    return { action: 'deny' };
  });
  const rendererUrl = pathToFileURL(RENDERER_PATH).href;
  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    if (targetUrl === rendererUrl || targetUrl.startsWith(`${rendererUrl}#`)) {
      return;
    }
    event.preventDefault();
    if (/^https?:/i.test(targetUrl)) {
      openExternalSafe(targetUrl);
    }
  });
  mainWindow.webContents.on('will-prevent-unload', (event) => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      return;
    }
    const shouldQuit = quitRequested;
    const response = dialog.showMessageBoxSync(mainWindow, {
      type: 'warning',
      buttons: [
        t('dialog.unsavedQuitCancel'),
        t('dialog.unsavedQuitDiscard'),
        t('dialog.unsavedQuitSave'),
      ],
      defaultId: 2,
      cancelId: 0,
      noLink: true,
      message: t('dialog.unsavedQuitTitle'),
      detail: t('dialog.unsavedQuitDesc'),
    });
    if (response === 1) {
      clearDraftCache();
      event.preventDefault();
      return;
    }
    if (response === 2) {
      quitRequested = false;
      mainWindow.webContents.send('window:save-and-close', { quit: shouldQuit });
      return;
    }
    quitRequested = false;
  });

  void mainWindow.loadFile(RENDERER_PATH);
}

function buildApplicationMenu() {
  const isMac = process.platform === 'darwin';
  const appName = t('brand.name');
  const template = [
    ...(isMac
      ? [
          {
            label: appName,
            submenu: [
              {
                label: t('menu.aboutApp', { appName }),
                click: () => sendMenuAction('about'),
              },
              { type: 'separator' },
              { role: 'services', label: t('menu.services') },
              { type: 'separator' },
              { role: 'hide', label: t('menu.hide', { appName }) },
              { role: 'hideOthers', label: t('menu.hideOthers') },
              { role: 'unhide', label: t('menu.showAll') },
              { type: 'separator' },
              { role: 'quit', label: t('menu.quit', { appName }) },
            ],
          },
        ]
      : []),
    {
      label: t('menu.file'),
      submenu: [
        {
          label: t('menu.openFile'),
          accelerator: 'CmdOrCtrl+O',
          click: () => sendMenuAction('open-file'),
        },
        {
          label: t('menu.openFolder'),
          accelerator: 'CmdOrCtrl+Shift+O',
          click: () => sendMenuAction('open-folder'),
        },
        {
          label: t('menu.saveFile'),
          accelerator: 'CmdOrCtrl+S',
          click: () => sendMenuAction('save-file'),
        },
        ...(isMac
          ? []
          : [
              { type: 'separator' },
              {
                label: t('menu.quitApp'),
                accelerator: 'CmdOrCtrl+Q',
                click: () => app.quit(),
              },
            ]),
      ],
    },
    {
      label: t('menu.edit'),
      submenu: [
        { role: 'undo', label: t('menu.undo') },
        { role: 'redo', label: t('menu.redo') },
        { type: 'separator' },
        { role: 'cut', label: t('menu.cut') },
        { role: 'copy', label: t('menu.copy') },
        { role: 'paste', label: t('menu.paste') },
        { type: 'separator' },
        { role: 'selectAll', label: t('menu.selectAll') },
      ],
    },
    {
      label: t('menu.view'),
      submenu: [
        {
          label: t('menu.toggleSidebar'),
          accelerator: 'CmdOrCtrl+B',
          click: () => sendMenuAction('toggle-sidebar'),
        },
        {
          label: t('menu.toggleContents'),
          accelerator: 'CmdOrCtrl+Shift+L',
          click: () => sendMenuAction('toggle-toc'),
        },
        {
          label: t('menu.toggleSourceMode'),
          accelerator: 'CmdOrCtrl+/',
          click: () => sendMenuAction('toggle-source-mode'),
        },
        { type: 'separator' },
        { role: 'togglefullscreen', label: t('menu.toggleFullscreen') },
      ],
    },
    {
      label: t('menu.window'),
      submenu: [
        { role: 'minimize', label: t('menu.minimize') },
        { role: 'zoom', label: t('menu.zoom') },
        ...(isMac
          ? [{ type: 'separator' }, { role: 'front', label: t('menu.front') }]
          : [{ type: 'separator' }, { role: 'close', label: t('menu.closeWindow') }]),
      ],
    },
    ...(!isMac
      ? [
          {
            label: t('menu.help'),
            submenu: [
              {
                label: t('menu.aboutApp', { appName }),
                click: () => sendMenuAction('about'),
              },
            ],
          },
        ]
      : []),
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function unwatchCurrentFile() {
  if (watchedFile.filePath && watchedFile.listener) {
    fs.unwatchFile(watchedFile.filePath, watchedFile.listener);
  }
  watchedFile = { filePath: null, listener: null, writeMtimeMs: null, writeSize: null };
}

function watchCurrentFile(filePath) {
  if (watchedFile.filePath === filePath) {
    return;
  }
  unwatchCurrentFile();
  const listener = (current, previous) => {
    if (watchedFile.filePath !== filePath) {
      return;
    }
    if (current.mtimeMs === previous.mtimeMs && current.size === previous.size) {
      return;
    }
    if (!current.isFile()) {
      return;
    }
    if (
      watchedFile.writeMtimeMs === current.mtimeMs &&
      watchedFile.writeSize === current.size
    ) {
      return;
    }
    sendToRenderer('file:changed', filePath);
  };
  fs.watchFile(filePath, { persistent: false, interval: 900 }, listener);
  watchedFile = { filePath, listener, writeMtimeMs: null, writeSize: null };
}

function unwatchFolder(folderPath) {
  const watched = watchedFolders.get(folderPath);
  if (!watched) {
    return;
  }
  if (watched.debounceTimer) {
    clearTimeout(watched.debounceTimer);
  }
  if (watched.watcher) {
    try {
      watched.watcher.close();
    } catch {
    }
  }
  watchedFolders.delete(folderPath);
}

function unwatchAllFolders() {
  for (const folderPath of [...watchedFolders.keys()]) {
    unwatchFolder(folderPath);
  }
}

function watchFolder(folderPath) {
  if (watchedFolders.has(folderPath)) {
    return;
  }
  const entry = { watcher: null, debounceTimer: null };
  try {
    entry.watcher = fs.watch(folderPath, { recursive: true, persistent: false }, () => {
      if (watchedFolders.get(folderPath) !== entry) {
        return;
      }
      if (entry.debounceTimer) {
        clearTimeout(entry.debounceTimer);
      }
      entry.debounceTimer = setTimeout(() => {
        entry.debounceTimer = null;
        if (watchedFolders.get(folderPath) === entry) {
          sendToRenderer('folder:changed', folderPath);
        }
      }, 180);
    });
  } catch (error) {
    console.error(`[folder-watch] 无法监听文件夹 ${folderPath}：${errorMessage(error)}`);
    return;
  }
  entry.watcher.on('error', (error) => {
    console.error('[folder-watch] 文件夹监听出错', error);
  });
  watchedFolders.set(folderPath, entry);
}

function isSameOrInsidePath(candidatePath, targetPath, isDirectory) {
  if (!candidatePath) {
    return false;
  }
  if (candidatePath === targetPath) {
    return true;
  }
  return isDirectory && candidatePath.startsWith(`${targetPath}${path.sep}`);
}

function resolveManagedPath(targetPath, { allowRoot = false } = {}) {
  if (openFolders.size === 0) {
    throw new Error(t('error.folderFirst'));
  }
  if (typeof targetPath !== 'string' || !targetPath.trim()) {
    throw new Error(t('error.missingTargetPath'));
  }
  const realTarget = guard.resolveAllowed(targetPath);
  if (!realTarget) {
    throw new Error(t('error.targetMissing'));
  }
  if (![...openFolders].some((folderPath) => isPathInside(folderPath, realTarget))) {
    throw new Error(t('error.onlyManagedFolder'));
  }
  if (!allowRoot && openFolders.has(realTarget)) {
    throw new Error(t('error.cannotModifyRoot'));
  }
  return realTarget;
}

function assertNoOpenFolderInside(targetPath, isDirectory) {
  if (!isDirectory) {
    return;
  }
  for (const folderPath of openFolders) {
    if (isPathInside(targetPath, folderPath)) {
      throw new Error(t('error.openFolderInUse'));
    }
  }
}

function resolveManagedDirectory(targetPath) {
  const realDirectory = resolveManagedPath(targetPath, { allowRoot: true });
  let stat;
  try {
    stat = fs.statSync(realDirectory);
  } catch {
    throw new Error(t('error.targetFolderMissing'));
  }
  if (!stat.isDirectory()) {
    throw new Error(t('error.targetNotFolder'));
  }
  return realDirectory;
}

async function reloadOpenFolders() {
  const folders = [];
  for (const folderPath of [...openFolders]) {
    try {
      folders.push(await listFolder(folderPath));
    } catch {
      openFolders.delete(folderPath);
      unwatchFolder(folderPath);
    }
  }
  return folders;
}

function fileMutationResult(folders, extras = {}) {
  return {
    folders,
    recentFiles: database.getRecentFiles(RECENT_FILES_RESPONSE_LIMIT),
    createdPath: null,
    createdName: null,
    renamedFrom: null,
    renamedTo: null,
    deletedPath: null,
    deletedName: null,
    ...extras,
  };
}

function remapOpenFilePaths(fromPath, toPath, isDirectory) {
  for (const openPath of [...openFilePaths]) {
    if (openPath === fromPath) {
      openFilePaths.delete(openPath);
      openFilePaths.add(toPath);
      continue;
    }
    if (isDirectory && openPath.startsWith(`${fromPath}${path.sep}`)) {
      openFilePaths.delete(openPath);
      openFilePaths.add(`${toPath}${openPath.slice(fromPath.length)}`);
    }
  }
}

function removeOpenFilePaths(targetPath, isDirectory) {
  for (const openPath of [...openFilePaths]) {
    if (
      openPath === targetPath ||
      (isDirectory && openPath.startsWith(`${targetPath}${path.sep}`))
    ) {
      openFilePaths.delete(openPath);
    }
  }
}

async function createManagedEntry(kind, parentPath, name) {
  if (typeof parentPath !== 'string' || typeof name !== 'string') {
    throw new Error(t('error.invalidArgument'));
  }
  const parentDirectory = resolveManagedDirectory(parentPath);
  let created;
  if (kind === 'file') {
    created = await createMarkdownFile({ parentDirectory, name });
  } else if (kind === 'folder') {
    created = await createFolder({ parentDirectory, name });
  } else {
    throw new Error(t('error.unsupportedCreateType'));
  }
  const folders = await reloadOpenFolders();
  return fileMutationResult(folders, {
    createdPath: path.join(parentPath, created.name),
    createdName: created.name,
  });
}

async function renameManagedEntry(entryPath, newName) {
  if (typeof entryPath !== 'string' || typeof newName !== 'string') {
    throw new Error(t('error.invalidArgument'));
  }
  const realSource = resolveManagedPath(entryPath);
  let stat;
  try {
    stat = await fs.promises.stat(realSource);
  } catch {
    throw new Error(t('error.targetMissing'));
  }
  const isDirectory = stat.isDirectory();
  assertNoOpenFolderInside(realSource, isDirectory);
  const renamed = await renameEntry({
    sourcePath: realSource,
    isDirectory,
    newName,
  });
  const renamedFrom = entryPath;
  const renamedTo = path.join(path.dirname(entryPath), renamed.name);
  const renamedTargetPath = path.join(path.dirname(realSource), renamed.name);
  let realRenamedTarget = renamedTargetPath;
  try {
    realRenamedTarget = fs.realpathSync.native(renamedTargetPath);
  } catch {
    // 保存路径时仍使用可解析的目标路径
  }
  remapOpenFilePaths(realSource, realRenamedTarget, isDirectory);
  database.renameStoredPaths(renamedFrom, renamedTo, isDirectory);
  renameDraftsSafely(renamedFrom, renamedTo, isDirectory);
  if (
    isSameOrInsidePath(watchedFile.filePath, renamedFrom, isDirectory) ||
    isSameOrInsidePath(watchedFile.filePath, realSource, isDirectory)
  ) {
    unwatchCurrentFile();
  }
  const folders = await reloadOpenFolders();
  return fileMutationResult(folders, { renamedFrom, renamedTo });
}

async function deleteManagedEntry(entryPath) {
  if (typeof entryPath !== 'string') {
    throw new Error(t('error.invalidArgument'));
  }
  const realTarget = resolveManagedPath(entryPath);
  let stat;
  try {
    stat = await fs.promises.stat(realTarget);
  } catch {
    throw new Error(t('error.targetMissing'));
  }
  const isDirectory = stat.isDirectory();
  assertNoOpenFolderInside(realTarget, isDirectory);
  if (process.env.MD_READER_PERMANENT_DELETE === '1') {
    await deleteEntry({ targetPath: realTarget, isDirectory });
  } else {
    try {
      await shell.trashItem(realTarget);
    } catch (error) {
      throw new Error(t('error.trashFailed', { error: errorMessage(error) }));
    }
  }
  removeOpenFilePaths(realTarget, isDirectory);
  database.removeStoredPaths(entryPath, isDirectory);
  removeDraftsSafely(entryPath, isDirectory);
  if (
    isSameOrInsidePath(watchedFile.filePath, entryPath, isDirectory) ||
    isSameOrInsidePath(watchedFile.filePath, realTarget, isDirectory)
  ) {
    unwatchCurrentFile();
  }
  const folders = await reloadOpenFolders();
  return fileMutationResult(folders, {
    deletedPath: entryPath,
    deletedName: path.basename(entryPath),
  });
}

async function moveManagedEntry(entryPath, targetDirectoryPath) {
  if (typeof entryPath !== 'string' || typeof targetDirectoryPath !== 'string') {
    throw new Error(t('error.invalidArgument'));
  }
  const realSource = resolveManagedPath(entryPath);
  let stat;
  try {
    stat = await fs.promises.stat(realSource);
  } catch {
    throw new Error(t('error.targetMissing'));
  }
  const isDirectory = stat.isDirectory();
  assertNoOpenFolderInside(realSource, isDirectory);
  const realTargetDirectory = resolveManagedDirectory(targetDirectoryPath);
  const moved = await moveEntry({
    sourcePath: realSource,
    isDirectory,
    targetDirectory: realTargetDirectory,
  });

  const movedFrom = entryPath;
  const movedTo = path.join(targetDirectoryPath, moved.name);
  remapOpenFilePaths(realSource, path.join(realTargetDirectory, moved.name), isDirectory);
  database.renameStoredPaths(movedFrom, movedTo, isDirectory);
  renameDraftsSafely(movedFrom, movedTo, isDirectory);
  if (
    isSameOrInsidePath(watchedFile.filePath, movedFrom, isDirectory) ||
    isSameOrInsidePath(watchedFile.filePath, realSource, isDirectory)
  ) {
    unwatchCurrentFile();
  }
  const folders = await reloadOpenFolders();
  return fileMutationResult(folders, { renamedFrom: movedFrom, renamedTo: movedTo });
}

async function copyManagedEntry(entryPath, targetDirectoryPath) {
  if (typeof entryPath !== 'string' || typeof targetDirectoryPath !== 'string') {
    throw new Error(t('error.invalidArgument'));
  }
  const realSource = resolveManagedPath(entryPath);
  let stat;
  try {
    stat = await fs.promises.stat(realSource);
  } catch {
    throw new Error(t('error.targetMissing'));
  }
  const realTargetDirectory = resolveManagedDirectory(targetDirectoryPath);
  const copied = await copyEntry({
    sourcePath: realSource,
    isDirectory: stat.isDirectory(),
    targetDirectory: realTargetDirectory,
  });
  const folders = await reloadOpenFolders();
  return fileMutationResult(folders, {
    createdPath: path.join(targetDirectoryPath, copied.name),
    createdName: copied.name,
  });
}

async function revealManagedEntry(entryPath) {
  if (typeof entryPath !== 'string') {
    throw new Error(t('error.invalidArgument'));
  }
  const realTarget = resolveManagedPath(entryPath, { allowRoot: true });
  try {
    await fs.promises.stat(realTarget);
  } catch {
    throw new Error(t('error.targetMissing'));
  }
  shell.showItemInFolder(realTarget);
}

async function openFileByPath(filePath, anchor = null) {
  if (typeof filePath !== 'string' || !filePath.trim()) {
    throw new Error(t('error.missingFilePath'));
  }

  const document = await readMarkdownFile(filePath);
  guard.addRoot(document.baseDir);
  openFilePaths.add(document.path);
  database.addRecentFile(document.path, document.name);
  database.setSessionFile(document.path);
  watchCurrentFile(document.path);

  const recent = database.getRecentFile(document.path);
  let draft = draftStore ? draftStore.get(document.path) : null;
  if (draft) {
    if (draft.content === document.content) {
      deleteDraftSafely(document.path);
      draft = null;
    } else {
      draft = { content: draft.content, updatedAt: draft.updatedAt };
    }
  }
  return {
    document: {
      ...document,
      scrollRatio: recent?.scrollRatio ?? 0,
      anchor,
    },
    draft,
    recentFiles: database.getRecentFiles(RECENT_FILES_RESPONSE_LIMIT),
  };
}

async function saveMarkdownFileByPath(filePath, content) {
  if (typeof filePath !== 'string' || !filePath.trim()) {
    throw new Error(t('error.missingFilePath'));
  }
  if (typeof content !== 'string') {
    throw new Error(t('error.invalidArgument'));
  }
  if (Buffer.byteLength(content, 'utf8') > MAX_MARKDOWN_FILE_BYTES) {
    throw new Error(t('error.saveFileTooLarge'));
  }

  const realTarget = guard.resolveAllowed(filePath);
  if (!realTarget || !openFilePaths.has(realTarget)) {
    throw new Error(t('error.fileNotOpen'));
  }
  if (!isMarkdownFile(realTarget)) {
    throw new Error(t('error.fileNotOpen'));
  }

  let currentStat;
  try {
    currentStat = await fs.promises.stat(realTarget);
  } catch {
    throw new Error(t('error.fileUnavailable'));
  }
  if (!currentStat.isFile()) {
    throw new Error(t('error.notAFile'));
  }

  try {
    await fs.promises.writeFile(realTarget, content, 'utf8');
  } catch {
    throw new Error(t('error.saveFileFailed'));
  }

  let savedStat;
  try {
    savedStat = await fs.promises.stat(realTarget);
  } catch {
    throw new Error(t('error.saveFileFailed'));
  }
  if (watchedFile.filePath === realTarget) {
    watchedFile.writeMtimeMs = savedStat.mtimeMs;
    watchedFile.writeSize = savedStat.size;
  }
  try {
    draftStore?.deleteIfContentMatches(realTarget, content);
  } catch (error) {
    console.warn('[draft] 保存后无法清理本地草稿', error);
  }
  return {
    path: realTarget,
    size: savedStat.size,
    modifiedAt: savedStat.mtimeMs,
  };
}

async function openFolderByPath(folderPath) {
  if (typeof folderPath !== 'string' || !folderPath.trim()) {
    throw new Error(t('error.missingFolderPath'));
  }
  const folder = await listFolder(folderPath);
  guard.addRoot(folder.path);
  const realRoot = guard.resolveAllowed(folder.path);
  if (!realRoot) {
    throw new Error(t('error.cannotAccessFolder'));
  }
  openFolders.add(realRoot);
  watchFolder(realRoot);
  return folder;
}

async function refreshFolderByPath(folderPath) {
  if (typeof folderPath !== 'string' || !folderPath.trim()) {
    throw new Error(t('error.missingFolderPath'));
  }
  if (!openFolders.has(folderPath)) {
    throw new Error(t('error.folderUnavailable'));
  }
  return listFolder(folderPath);
}

function removeFolderByPath(folderPath) {
  if (typeof folderPath !== 'string' || !folderPath.trim()) {
    throw new Error(t('error.missingFolderPath'));
  }
  openFolders.delete(folderPath);
  unwatchFolder(folderPath);
}

async function openFileDialog() {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: t('dialog.openFileTitle'),
    properties: ['openFile'],
    filters: [
      {
        name: t('dialog.markdownFilter'),
        extensions: MARKDOWN_EXTENSIONS,
      },
    ],
  });
  if (result.canceled || result.filePaths.length === 0) {
    return null;
  }
  return openFileByPath(result.filePaths[0]);
}

async function openFolderDialog() {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: t('dialog.openFolderTitle'),
    properties: ['openDirectory'],
  });
  if (result.canceled || result.filePaths.length === 0) {
    return null;
  }
  return openFolderByPath(result.filePaths[0]);
}

function themeStoreErrorMessage(error, fallbackKey = 'theme.operationFailed') {
  const code =
    error && typeof error === 'object' && typeof error.code === 'string'
      ? error.code
      : '';
  if (code === 'invalid-source') {
    return t('theme.invalidPackage');
  }
  if (code === 'reserved') {
    return t('theme.reservedName');
  }
  if (code === 'exists') {
    return t('theme.alreadyInstalled');
  }
  if (code === 'read-only') {
    return t('theme.readOnly');
  }
  if (code === 'invalid-name') {
    return t('theme.invalidName');
  }
  if (code === 'duplicate-name') {
    return t('theme.duplicateName');
  }
  if (code === 'not-found') {
    return t('theme.notFound');
  }
  if (code === 'invalid-payload') {
    return t('theme.invalidRequest');
  }
  return t(fallbackKey, { error: errorMessage(error) });
}

function runThemeAction(action, fallbackKey = 'theme.operationFailed') {
  try {
    return action();
  } catch (error) {
    throw new Error(themeStoreErrorMessage(error, fallbackKey));
  }
}

async function installThemeFromDialog() {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: t('dialog.importThemeTitle'),
    properties: ['openDirectory'],
  });
  if (result.canceled || result.filePaths.length === 0) {
    return null;
  }
  try {
    const installed = themeStore.installTheme(result.filePaths[0]);
    return {
      themes: themeStore.listThemes(),
      installedId: installed.id,
      installedName: installed.name,
    };
  } catch (error) {
    throw new Error(themeStoreErrorMessage(error, 'theme.installFailed'));
  }
}

function registerIpcHandlers() {
  const handle = (channel, handler) => {
    ipcMain.handle(channel, async (event, ...args) => {
      try {
        return { ok: true, data: await handler(event, ...args) };
      } catch (error) {
        console.error(`[ipc:${channel}]`, error);
        return { ok: false, error: errorMessage(error) };
      }
    });
  };

  handle('app:bootstrap', () => {
    themeStore.refresh();
    const session = database.getSession();
    return {
      settings: database.getSettings(),
      recentFiles: database.getRecentFiles(RECENT_FILES_RESPONSE_LIMIT),
      session,
      themes: themeStore.listThemes(),
      appInfo: {
        name: t('brand.name'),
        version: app.getVersion(),
        electron: process.versions.electron,
        chrome: process.versions.chrome,
        node: process.versions.node,
        sqlite: database.getSqliteVersion(),
        platform: process.platform,
        databasePath: database.filePath,
        dataDirectory: app.getPath('userData'),
        themeDirectory: themeStore.directory,
        recoveredFrom: database.recoveredFrom,
      },
    };
  });

  handle('settings:update', (_event, patch) => {
    const settings = database.updateSettings(patch);
    if (settings.language !== getLanguage()) {
      setLanguage(settings.language);
      buildApplicationMenu();
    }
    return settings;
  });

  handle('theme:list', () => {
    themeStore.refresh();
    return themeStore.listThemes();
  });

  handle('theme:open-directory', async () => {
    themeStore.refresh();
    const message = await shell.openPath(themeStore.directory);
    if (message) {
      throw new Error(message);
    }
  });

  handle('theme:install', () => installThemeFromDialog());
  handle('theme:create', (_event, payload) =>
    runThemeAction(() => themeStore.createTheme(payload)),
  );
  handle('theme:update', (_event, payload) =>
    runThemeAction(() => themeStore.updateTheme(payload)),
  );
  handle('theme:rename', (_event, payload) =>
    runThemeAction(() => themeStore.renameTheme(payload)),
  );

  handle('session:save-tabs', (_event, filePaths, activeFilePath) => {
    if (Array.isArray(filePaths)) {
      const keep = new Set(
        filePaths.filter((filePath) => typeof filePath === 'string' && filePath),
      );
      for (const openFilePath of [...openFilePaths]) {
        if (!keep.has(openFilePath)) {
          openFilePaths.delete(openFilePath);
        }
      }
    }
    database.setSessionTabs(filePaths, activeFilePath);
    if (typeof activeFilePath === 'string' && activeFilePath) {
      watchCurrentFile(activeFilePath);
    } else {
      unwatchCurrentFile();
    }
  });

  handle('session:save-folders', (_event, folderPaths) => {
    database.setSessionFolders(folderPaths);
  });

  handle('file:open-dialog', () => openFileDialog());

  handle('file:open', (_event, filePath) => openFileByPath(filePath));

  handle('file:save', (_event, filePath, content) =>
    saveMarkdownFileByPath(filePath, content),
  );

  handle('draft:save', (_event, filePath, content) => {
    if (typeof filePath !== 'string' || !filePath.trim()) {
      throw new Error(t('error.missingFilePath'));
    }
    if (typeof content !== 'string') {
      throw new Error(t('error.invalidArgument'));
    }
    const realTarget = guard.resolveAllowed(filePath);
    if (
      !realTarget ||
      !openFilePaths.has(realTarget) ||
      !isMarkdownFile(realTarget)
    ) {
      throw new Error(t('error.fileNotOpen'));
    }
    if (Buffer.byteLength(content, 'utf8') > MAX_MARKDOWN_FILE_BYTES) {
      throw new Error(t('error.draftTooLarge'));
    }
    draftStore.set(realTarget, content);
  });

  handle('draft:delete', (_event, filePath) => {
    if (typeof filePath !== 'string' || !filePath.trim()) {
      throw new Error(t('error.missingFilePath'));
    }
    let target = path.resolve(filePath);
    try {
      target = fs.realpathSync.native(target);
    } catch {
      // 文档可能已不在磁盘上，仍按传入路径清理缓存
    }
    deleteDraftSafely(target);
  });

  handle('file:open-linked', async (_event, baseDir, href) => {
    const target = resolveLinkedFile({ baseDir, href, guard });
    if (!target) {
      return null;
    }
    return openFileByPath(target.path, target.anchor);
  });

  handle('file:path-kind', (_event, targetPath) => {
    if (typeof targetPath !== 'string' || !targetPath) {
      return 'missing';
    }
    return getPathKind(targetPath);
  });

  handle('folder:open-dialog', () => openFolderDialog());

  handle('folder:open', (_event, folderPath) => openFolderByPath(folderPath));

  handle('folder:refresh', (_event, folderPath) => refreshFolderByPath(folderPath));

  handle('folder:remove', (_event, folderPath) => removeFolderByPath(folderPath));

  handle('entry:create-file', (_event, parentPath, name) =>
    createManagedEntry('file', parentPath, name),
  );

  handle('entry:create-folder', (_event, parentPath, name) =>
    createManagedEntry('folder', parentPath, name),
  );

  handle('entry:rename', (_event, entryPath, newName) =>
    renameManagedEntry(entryPath, newName),
  );

  handle('entry:delete', (_event, entryPath) => deleteManagedEntry(entryPath));

  handle('entry:move', (_event, entryPath, targetDirectoryPath) =>
    moveManagedEntry(entryPath, targetDirectoryPath),
  );

  handle('entry:copy', (_event, entryPath, targetDirectoryPath) =>
    copyManagedEntry(entryPath, targetDirectoryPath),
  );

  handle('entry:reveal', (_event, entryPath) => revealManagedEntry(entryPath));

  handle('recent:remove', (_event, recentPath) => {
    if (typeof recentPath === 'string') {
      database.removeRecentFile(recentPath);
    }
    return database.getRecentFiles(RECENT_FILES_RESPONSE_LIMIT);
  });

  handle('recent:clear', () => {
    database.clearRecentFiles();
    return database.getRecentFiles(RECENT_FILES_RESPONSE_LIMIT);
  });

  handle('scroll:save', (_event, filePath, ratio) => {
    if (typeof filePath === 'string' && filePath) {
      database.saveScrollRatio(filePath, ratio);
    }
  });

  handle('shell:open-external', (_event, url) => {
    if (typeof url !== 'string' || !openExternalSafe(url)) {
      throw new Error(t('error.unsupportedLink'));
    }
  });

  handle('window:reload', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.reload();
    }
  });

  ipcMain.on('window:complete-close', (event, payload) => {
    const window = mainWindow;
    if (!window || window.isDestroyed() || event.sender !== window.webContents) {
      return;
    }
    clearDraftCache();
    if (payload && payload.quit === true) {
      app.quit();
    } else {
      window.close();
    }
  });

  handle('clipboard:write', (_event, text) => {
    if (typeof text !== 'string') {
      throw new Error(t('error.missingCopyContent'));
    }
    clipboard.writeText(text);
  });
}

async function startup() {
  if (!fs.existsSync(RENDERER_PATH)) {
    dialog.showErrorBox(
      t('dialog.notBuiltTitle'),
      t('dialog.notBuiltMessage', { appName: t('brand.name') }),
    );
    app.quit();
    return;
  }

  applyApplicationIcon();
  databasePath = resolveDatabasePath();
  try {
    database = await createDatabase({ filePath: databasePath });
  } catch (error) {
    dialog.showErrorBox(
      t('dialog.startupFailed', { appName: t('brand.name') }),
      t('dialog.configInitFailed', { error: errorMessage(error) }),
    );
    app.quit();
    return;
  }
  draftStore = createDraftStore({
    directory: path.join(path.dirname(databasePath), 'drafts'),
  });
  setLanguage(database.getSettings().language);
  try {
    themeStore = createThemeStore({
      directory: path.join(path.dirname(databasePath), 'themes'),
      defaultsDirectory: path.join(__dirname, '..', 'src', 'themes', 'defaults'),
    });
    themeStore.refresh();
  } catch (error) {
    dialog.showErrorBox(
      t('dialog.startupFailed', { appName: t('brand.name') }),
      t('dialog.themeInitFailed', { error: errorMessage(error) }),
    );
    app.quit();
    return;
  }

  registerProtocolHandler();
  registerIpcHandlers();
  buildApplicationMenu();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
}

app.whenReady().then(startup).catch((error) => {
  dialog.showErrorBox(
    t('dialog.startupFailed', { appName: t('brand.name') }),
    errorMessage(error),
  );
  app.quit();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  quitRequested = true;
  if (boundsSaveTimer) {
    clearTimeout(boundsSaveTimer);
    boundsSaveTimer = null;
  }
  saveWindowBoundsNow();
});

app.on('will-quit', () => {
  unwatchCurrentFile();
  unwatchAllFolders();
  if (database) {
    database.dispose();
    database = null;
  }
});
