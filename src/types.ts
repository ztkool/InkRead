import type {
  ThemeCreatePayload,
  ThemeDescriptor,
  ThemeInstallResult,
  ThemeRenamePayload,
  ThemeSaveResult,
  ThemeUpdatePayload,
} from './themes/types';

export type ThemeMode = 'system' | 'light' | 'dark';
export type ReaderFont = 'sans' | 'serif' | 'mono';
export type Language = 'zh' | 'en';
export type DocumentViewMode = 'edit' | 'read';
export type DocumentSaveState = 'saved' | 'dirty' | 'saving' | 'error';

export interface Settings {
  theme: ThemeMode;
  globalTheme: string;
  partThemes: Record<string, string>;
  fontFamily: ReaderFont;
  fontSize: number;
  lineHeight: number;
  contentWidth: number;
  sidebarOpen: boolean;
  tocOpen: boolean;
  language: Language;
  autoSave: boolean;
  viewMode: DocumentViewMode;
  renderHtml: boolean;
}

export interface RecentFile {
  path: string;
  name: string;
  lastOpenedAt: number;
  scrollRatio: number;
}

export interface SessionState {
  lastFile: string | null;
  openFiles: string[];
  openFolders: string[];
}

export interface AppInfo {
  name: string;
  version: string;
  electron: string;
  chrome: string;
  node: string;
  sqlite: string | null;
  platform: string;
  databasePath: string;
  dataDirectory: string;
  themeDirectory: string;
  recoveredFrom: string | null;
}

export interface Bootstrap {
  settings: Settings;
  recentFiles: RecentFile[];
  session: SessionState;
  themes: ThemeDescriptor[];
  appInfo: AppInfo;
}

export interface DocumentPayload {
  path: string;
  name: string;
  content: string;
  baseDir: string;
  size: number;
  modifiedAt: number;
  scrollRatio: number;
  anchor: string | null;
}

export interface DraftRecord {
  content: string;
  updatedAt: number;
}

export interface OpenFileResult {
  document: DocumentPayload;
  draft: DraftRecord | null;
  recentFiles: RecentFile[];
}

export interface SaveFileResult {
  path: string;
  size: number;
  modifiedAt: number;
}

export interface FolderNode {
  type: 'directory' | 'file';
  name: string;
  path: string;
  children?: FolderNode[];
}

export interface FolderPayload {
  path: string;
  name: string;
  nodes: FolderNode[];
  fileCount: number;
  truncated: boolean;
}

export type FileEntryType = 'file' | 'directory';

export interface FileEntryTarget {
  path: string;
  name: string;
  type: FileEntryType;
}

export type FileDialogRequest =
  | {
      action: 'create-file';
      parentPath: string;
      parentName: string;
    }
  | {
      action: 'create-folder';
      parentPath: string;
      parentName: string;
    }
  | {
      action: 'rename';
      entry: FileEntryTarget;
    }
  | {
      action: 'delete';
      entry: FileEntryTarget;
    }
  | {
      action: 'remove-folder';
      folderPath: string;
      folderName: string;
    };

export interface FileMutationResult {
  folders: FolderPayload[];
  recentFiles: RecentFile[];
  createdPath: string | null;
  createdName: string | null;
  renamedFrom: string | null;
  renamedTo: string | null;
  deletedPath: string | null;
  deletedName: string | null;
}

export interface TocItem {
  id: string;
  text: string;
  level: number;
}

export interface FrontmatterResult {
  present: boolean;
  data: Record<string, unknown>;
  raw: string;
  body: string;
  error: string | null;
}

export interface RenderedMarkdown {
  html: string;
  toc: TocItem[];
  frontmatter: FrontmatterResult;
}

export interface ReadingStats {
  characters: number;
  minutes: number;
}

export type MenuAction =
  | 'open-file'
  | 'open-folder'
  | 'save-file'
  | 'reload-file'
  | 'toggle-sidebar'
  | 'toggle-toc'
  | 'toggle-source-mode'
  | 'about';

export type ToastKind = 'info' | 'success' | 'error';

export interface ToastItem {
  id: number;
  message: string;
  kind: ToastKind;
}

export type PathKind = 'file' | 'folder' | 'missing' | 'other';

export interface MarkdownReaderApi {
  getBootstrap(): Promise<Bootstrap>;
  updateSettings(patch: Partial<Settings>): Promise<Settings>;
  getThemes(): Promise<ThemeDescriptor[]>;
  installTheme(): Promise<ThemeInstallResult | null>;
  createTheme(payload: ThemeCreatePayload): Promise<ThemeSaveResult>;
  updateTheme(payload: ThemeUpdatePayload): Promise<ThemeSaveResult>;
  renameTheme(payload: ThemeRenamePayload): Promise<ThemeSaveResult>;
  openThemeDirectory(): Promise<void>;
  saveSessionTabs(filePaths: string[], activeFilePath: string | null): Promise<void>;
  saveSessionFolders(folderPaths: string[]): Promise<void>;
  openFileDialog(): Promise<OpenFileResult | null>;
  openFile(filePath: string): Promise<OpenFileResult>;
  saveFile(filePath: string, content: string): Promise<SaveFileResult>;
  saveDraft(filePath: string, content: string): Promise<void>;
  deleteDraft(filePath: string): Promise<void>;
  openLinkedFile(baseDir: string, href: string): Promise<OpenFileResult | null>;
  getPathKind(targetPath: string): Promise<PathKind>;
  openFolderDialog(): Promise<FolderPayload | null>;
  openFolder(folderPath: string): Promise<FolderPayload>;
  refreshFolder(folderPath: string): Promise<FolderPayload>;
  removeFolder(folderPath: string): Promise<void>;
  createMarkdownFile(parentPath: string, name: string): Promise<FileMutationResult>;
  createFolder(parentPath: string, name: string): Promise<FileMutationResult>;
  renameEntry(entryPath: string, newName: string): Promise<FileMutationResult>;
  deleteEntry(entryPath: string): Promise<FileMutationResult>;
  moveEntry(entryPath: string, targetDirectoryPath: string): Promise<FileMutationResult>;
  copyEntry(entryPath: string, targetDirectoryPath: string): Promise<FileMutationResult>;
  showEntryInFolder(entryPath: string): Promise<void>;
  removeRecent(recentPath: string): Promise<RecentFile[]>;
  clearRecents(): Promise<RecentFile[]>;
  saveScroll(filePath: string, ratio: number): Promise<void>;
  openExternal(url: string): Promise<void>;
  reloadWindow(): Promise<void>;
  completeClose(quit: boolean): void;
  copyText(text: string): Promise<void>;
  getPathForFile(file: File): string;
  onMenuAction(callback: (action: MenuAction) => void): () => void;
  onFileChanged(callback: (filePath: string) => void): () => void;
  onFolderChanged(callback: (folderPath: string) => void): () => void;
  onSaveAndClose(callback: (options: { quit: boolean }) => void): () => void;
}
