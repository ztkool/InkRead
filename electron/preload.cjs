const { contextBridge, ipcRenderer, webUtils } = require('electron');

async function invoke(channel, ...args) {
  const result = await ipcRenderer.invoke(channel, ...args);
  if (!result || result.ok !== true) {
    throw new Error(result?.error || '操作失败');
  }
  return result.data;
}

const api = {
  getBootstrap: () => invoke('app:bootstrap'),
  updateSettings: (patch) => invoke('settings:update', patch),
  getThemes: () => invoke('theme:list'),
  installTheme: () => invoke('theme:install'),
  createTheme: (payload) => invoke('theme:create', payload),
  updateTheme: (payload) => invoke('theme:update', payload),
  renameTheme: (payload) => invoke('theme:rename', payload),
  openThemeDirectory: () => invoke('theme:open-directory'),
  saveSessionTabs: (filePaths, activeFilePath) =>
    invoke('session:save-tabs', filePaths, activeFilePath),
  saveSessionFolders: (folderPaths) => invoke('session:save-folders', folderPaths),
  openFileDialog: () => invoke('file:open-dialog'),
  openFile: (filePath) => invoke('file:open', filePath),
  saveFile: (filePath, content) => invoke('file:save', filePath, content),
  saveDraft: (filePath, content) => invoke('draft:save', filePath, content),
  deleteDraft: (filePath) => invoke('draft:delete', filePath),
  openLinkedFile: (baseDir, href) => invoke('file:open-linked', baseDir, href),
  getPathKind: (targetPath) => invoke('file:path-kind', targetPath),
  openFolderDialog: () => invoke('folder:open-dialog'),
  openFolder: (folderPath) => invoke('folder:open', folderPath),
  refreshFolder: (folderPath) => invoke('folder:refresh', folderPath),
  removeFolder: (folderPath) => invoke('folder:remove', folderPath),
  createMarkdownFile: (parentPath, name) => invoke('entry:create-file', parentPath, name),
  createFolder: (parentPath, name) => invoke('entry:create-folder', parentPath, name),
  renameEntry: (entryPath, newName) => invoke('entry:rename', entryPath, newName),
  deleteEntry: (entryPath) => invoke('entry:delete', entryPath),
  moveEntry: (entryPath, targetDirectoryPath) =>
    invoke('entry:move', entryPath, targetDirectoryPath),
  copyEntry: (entryPath, targetDirectoryPath) =>
    invoke('entry:copy', entryPath, targetDirectoryPath),
  showEntryInFolder: (entryPath) => invoke('entry:reveal', entryPath),
  removeRecent: (recentPath) => invoke('recent:remove', recentPath),
  clearRecents: () => invoke('recent:clear'),
  saveScroll: (filePath, ratio) => invoke('scroll:save', filePath, ratio),
  openExternal: (url) => invoke('shell:open-external', url),
  reloadWindow: () => invoke('window:reload'),
  completeClose: (quit) =>
    ipcRenderer.send('window:complete-close', { quit: quit === true }),
  copyText: (text) => invoke('clipboard:write', text),
  getPathForFile: (file) => {
    try {
      return webUtils.getPathForFile(file);
    } catch {
      return '';
    }
  },
  onMenuAction: (callback) => {
    const listener = (_event, action) => callback(action);
    ipcRenderer.on('menu:action', listener);
    return () => ipcRenderer.removeListener('menu:action', listener);
  },
  onFileChanged: (callback) => {
    const listener = (_event, filePath) => callback(filePath);
    ipcRenderer.on('file:changed', listener);
    return () => ipcRenderer.removeListener('file:changed', listener);
  },
  onSaveAndClose: (callback) => {
    const listener = (_event, options) =>
      callback({ quit: Boolean(options && options.quit) });
    ipcRenderer.on('window:save-and-close', listener);
    return () => ipcRenderer.removeListener('window:save-and-close', listener);
  },
  onFolderChanged: (callback) => {
    const listener = (_event, folderPath) => callback(folderPath);
    ipcRenderer.on('folder:changed', listener);
    return () => ipcRenderer.removeListener('folder:changed', listener);
  },
};

contextBridge.exposeInMainWorld('markdownReader', api);
