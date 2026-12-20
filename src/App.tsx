import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, DragEvent } from 'react';
import { AlertTriangle, FolderOpen, LoaderCircle, RotateCcw } from 'lucide-react';
import type {
  AppInfo,
  DocumentPayload,
  DocumentSaveState,
  DocumentViewMode,
  DraftRecord,
  FileDialogRequest,
  FileEntryTarget,
  FileMutationResult,
  FolderNode,
  FolderPayload,
  Language,
  MenuAction,
  OpenFileResult,
  RecentFile,
  Settings,
  ToastItem,
  ToastKind,
} from './types';
import { translate } from './lib/i18n';
import type { TranslationKey, TranslationParams } from './lib/i18n';
import { LanguageProvider } from './lib/i18n-react';
import { renderMarkdown } from './lib/markdown';
import { baseNameOf, directoryOf, pathContains, remapPath } from './lib/paths';
import { Logo } from './components/Logo';
import { Sidebar } from './components/Sidebar';
import { Toolbar } from './components/Toolbar';
import { DocumentTabs } from './components/DocumentTabs';
import { MarkdownEditor } from './components/MarkdownEditor';
import { MarkdownSourceEditor } from './components/MarkdownSourceEditor';
import { MarkdownView } from './components/MarkdownView';
import { TocPanel } from './components/TocPanel';
import { Welcome } from './components/Welcome';
import { AboutDialog } from './components/AboutDialog';
import { SettingsTab } from './components/SettingsTab';
import { Toasts } from './components/Toasts';
import { FileActionDialog } from './components/FileActionDialog';
import { UnsavedChangesDialog } from './components/UnsavedChangesDialog';
import { useThemeRuntime } from './themes/runtime/useThemeRuntime';
import type {
  ThemeCreatePayload,
  ThemeDescriptor,
  ThemeRenamePayload,
  ThemeUpdatePayload,
} from './themes/types';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const DRAFT_CACHE_DEBOUNCE_MS = 300;

function findRootReadme(folder: FolderPayload): FolderNode | undefined {
  return folder.nodes.find(
    (node) =>
      node.type === 'file' &&
      /^readme(\.(md|markdown|mdown|mkd|mkdn|mdwn|txt))?$/i.test(node.name),
  );
}

function BootScreen({ language }: { language: Language }) {
  return (
    <div className="boot-screen">
      <Logo size={58} />
      <div className="boot-copy">
        <strong>{translate(language, 'brand.name')}</strong>
        <span>
          <LoaderCircle size={14} className="spin" />
          {translate(language, 'boot.loading')}
        </span>
      </div>
    </div>
  );
}

interface FatalScreenProps {
  message: string;
  onRetry: () => void;
  language: Language;
}

function FatalScreen({ message, onRetry, language }: FatalScreenProps) {
  const brand = translate(language, 'brand.name');
  return (
    <div className="fatal-screen">
      <div className="fatal-card">
        <span className="fatal-icon">
          <AlertTriangle size={22} strokeWidth={1.8} />
        </span>
        <h1>{translate(language, 'fatal.title', { brand })}</h1>
        <p>{message}</p>
        <button type="button" className="primary-button" onClick={onRetry}>
          <RotateCcw size={17} />
          {translate(language, 'fatal.retry')}
        </button>
      </div>
    </div>
  );
}

interface EntryClipboard {
  mode: 'copy' | 'cut';
  entry: FileEntryTarget;
}

function remapPathRecord<T>(
  record: Record<string, T>,
  mappings: Map<string, string | null>,
): Record<string, T> {
  let changed = false;
  const next = { ...record };
  for (const [fromPath, toPath] of mappings) {
    if (!(fromPath in next)) {
      continue;
    }
    const value = next[fromPath];
    delete next[fromPath];
    if (toPath) {
      next[toPath] = value;
    }
    changed = true;
  }
  return changed ? next : record;
}

const SAVE_TIMEOUT_MS = 15_000;

function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  message: string,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(
      () => reject(new Error(message)),
      timeoutMs,
    );
    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        window.clearTimeout(timer);
        reject(error);
      },
    );
  });
}

export default function App() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [recentFiles, setRecentFiles] = useState<RecentFile[]>([]);
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null);
  const [themes, setThemes] = useState<ThemeDescriptor[] | null>(null);
  const [openDocuments, setOpenDocuments] = useState<DocumentPayload[]>([]);
  const [activePath, setActivePath] = useState<string | null>(null);
  const [folders, setFolders] = useState<FolderPayload[]>([]);
  const [fileDialogRequest, setFileDialogRequest] = useState<FileDialogRequest | null>(null);
  const [pendingClosePath, setPendingClosePath] = useState<string | null>(null);
  const [entryClipboard, setEntryClipboard] = useState<EntryClipboard | null>(null);
  const [loadingFolderPaths, setLoadingFolderPaths] = useState<string[]>([]);
  const [sourceModes, setSourceModes] = useState<Record<string, boolean>>({});
  const [saveStates, setSaveStates] = useState<Record<string, DocumentSaveState>>({});
  const [editorRevisions, setEditorRevisions] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [booting, setBooting] = useState(true);
  const [sessionReady, setSessionReady] = useState(false);
  const [fatalError, setFatalError] = useState<string | null>(null);
  const [settingsTabOpen, setSettingsTabOpen] = useState(false);
  const [settingsTabActive, setSettingsTabActive] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [activeHeading, setActiveHeading] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [dragActive, setDragActive] = useState(false);

  const toastCounterRef = useRef(0);
  const openDocumentsRef = useRef<DocumentPayload[]>([]);
  const activePathRef = useRef<string | null>(null);
  const lastSourceModeToggleRef = useRef(0);
  const scrollRatiosRef = useRef<Map<string, number>>(new Map());
  const settingsRef = useRef<Settings | null>(null);
  const pendingSettingsRef = useRef<Partial<Settings>>({});
  const settingsTimerRef = useRef<number | null>(null);
  const dragDepthRef = useRef(0);
  const foldersRef = useRef<FolderPayload[]>([]);
  const folderReloadSequenceRef = useRef<Map<string, number>>(new Map());
  const savedContentsRef = useRef<Map<string, string>>(new Map());
  const saveTimersRef = useRef<Map<string, number>>(new Map());
  const saveInFlightRef = useRef<Map<string, Promise<boolean>>>(new Map());
  const saveQueuedRef = useRef<Set<string>>(new Set());
  const saveAndClosePendingRef = useRef(false);
  const draftTimersRef = useRef<Map<string, number>>(new Map());
  const draftErrorNotifiedRef = useRef<Set<string>>(new Set());

  const language: Language = settings?.language ?? 'zh';
  const folderPathsKey = folders.map((folder) => folder.path).join('\n');
  const tabPathsKey = openDocuments.map((document) => document.path).join('\n');
  const languageRef = useRef<Language>(language);
  const tMessage = useCallback(
    (key: TranslationKey, params?: TranslationParams) =>
      translate(languageRef.current, key, params),
    [],
  );
  const t = useCallback(
    (key: TranslationKey, params?: TranslationParams) => translate(language, key, params),
    [language],
  );

  useEffect(() => {
    languageRef.current = language;
  }, [language]);

  const applyFolders = useCallback((nextFolders: FolderPayload[]) => {
    foldersRef.current = nextFolders;
    setFolders(nextFolders);
  }, []);

  const upsertFolder = useCallback((payload: FolderPayload) => {
    const currentFolders = foldersRef.current;
    const exists = currentFolders.some((folder) => folder.path === payload.path);
    applyFolders(
      exists
        ? currentFolders.map((folder) =>
            folder.path === payload.path ? payload : folder,
          )
        : [...currentFolders, payload],
    );
  }, [applyFolders]);

  const setFolderLoading = useCallback((folderPath: string, loading: boolean) => {
    setLoadingFolderPaths((current) => {
      if (loading) {
        return current.includes(folderPath) ? current : [...current, folderPath];
      }
      return current.includes(folderPath)
        ? current.filter((path) => path !== folderPath)
        : current;
    });
  }, []);

  const applyOpenDocuments = useCallback((nextDocuments: DocumentPayload[]) => {
    openDocumentsRef.current = nextDocuments;
    setOpenDocuments(nextDocuments);
  }, []);

  const applyActivePath = useCallback((nextPath: string | null) => {
    activePathRef.current = nextPath;
    setActivePath(nextPath);
    setActiveHeading(null);
  }, []);

  useEffect(() => {
    setEntryClipboard(null);
  }, [folderPathsKey]);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  const activeViewMode: DocumentViewMode = settings?.viewMode ?? 'edit';
  const renderHtml = settings?.renderHtml ?? true;
  const activeSaveState: DocumentSaveState = activePath
    ? (saveStates[activePath] ?? 'saved')
    : 'saved';
  const activeEditorRevision = activePath ? (editorRevisions[activePath] ?? 0) : 0;
  const activeSourceMode = activePath ? (sourceModes[activePath] ?? false) : false;

  const activeDocument = useMemo(() => {
    if (!activePath) {
      return null;
    }
    const activeTab = openDocuments.find((document) => document.path === activePath);
    if (!activeTab) {
      return null;
    }
    const scrollRatio = scrollRatiosRef.current.get(activePath);
    return scrollRatio === undefined || scrollRatio === activeTab.scrollRatio
      ? activeTab
      : { ...activeTab, scrollRatio };
  }, [activePath, activeViewMode, openDocuments]);

  const pushToast = useCallback((message: string, kind: ToastKind = 'info') => {
    const id = toastCounterRef.current + 1;
    toastCounterRef.current = id;
    setToasts((current) => [...current.slice(-3), { id, message, kind }]);
    window.setTimeout(
      () => {
        setToasts((current) => current.filter((toast) => toast.id !== id));
      },
      kind === 'error' ? 5200 : 3200,
    );
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const setSaveStateFor = useCallback(
    (filePath: string, state: DocumentSaveState) => {
      setSaveStates((current) =>
        current[filePath] === state ? current : { ...current, [filePath]: state },
      );
    },
    [],
  );

  const clearAutoSaveTimer = useCallback((filePath: string) => {
    const timer = saveTimersRef.current.get(filePath);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      saveTimersRef.current.delete(filePath);
    }
  }, []);

  const clearDraftTimer = useCallback((filePath: string) => {
    const timer = draftTimersRef.current.get(filePath);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      draftTimersRef.current.delete(filePath);
    }
  }, []);

  const persistSettingsPatch = useCallback(
    (patch: Partial<Settings>) => {
      if (Object.keys(patch).length === 0) {
        return;
      }
      void window.markdownReader
        .updateSettings(patch)
        .catch((error) =>
          pushToast(
            tMessage('toast.saveSettingsFailed', { error: errorMessage(error) }),
            'error',
          ),
        );
    },
    [pushToast, tMessage],
  );

  const flushSettings = useCallback(() => {
    if (settingsTimerRef.current !== null) {
      window.clearTimeout(settingsTimerRef.current);
      settingsTimerRef.current = null;
    }
    const patch = pendingSettingsRef.current;
    pendingSettingsRef.current = {};
    persistSettingsPatch(patch);
  }, [persistSettingsPatch]);

  const changeSettings = useCallback(
    (patch: Partial<Settings>) => {
      setSettings((current) => (current ? { ...current, ...patch } : current));
      pendingSettingsRef.current = { ...pendingSettingsRef.current, ...patch };
      if (settingsTimerRef.current !== null) {
        window.clearTimeout(settingsTimerRef.current);
      }
      settingsTimerRef.current = window.setTimeout(() => {
        settingsTimerRef.current = null;
        const queued = pendingSettingsRef.current;
        pendingSettingsRef.current = {};
        persistSettingsPatch(queued);
      }, 180);
    },
    [persistSettingsPatch],
  );

  const refreshThemes = useCallback(async () => {
    try {
      const nextThemes = await window.markdownReader.getThemes();
      setThemes((current) => {
        if (current && JSON.stringify(current) === JSON.stringify(nextThemes)) {
          return current;
        }
        return nextThemes;
      });
    } catch (error) {
      pushToast(
        tMessage('toast.themeRefreshFailed', { error: errorMessage(error) }),
        'error',
      );
    }
  }, [pushToast, tMessage]);

  const installTheme = useCallback(async () => {
    try {
      const result = await window.markdownReader.installTheme();
      if (!result) {
        return;
      }
      setThemes((current) => {
        if (current && JSON.stringify(current) === JSON.stringify(result.themes)) {
          return current;
        }
        return result.themes;
      });
      pushToast(
        tMessage('toast.themeInstalled', { name: result.installedName }),
        'success',
      );
    } catch (error) {
      pushToast(
        tMessage('toast.themeInstallFailed', { error: errorMessage(error) }),
        'error',
      );
    }
  }, [pushToast, tMessage]);

  const openThemeDirectory = useCallback(async () => {
    try {
      await window.markdownReader.openThemeDirectory();
    } catch (error) {
      pushToast(
        tMessage('toast.themeOpenFailed', { error: errorMessage(error) }),
        'error',
      );
    }
  }, [pushToast, tMessage]);

  const openSettingsTab = useCallback(() => {
    setAboutOpen(false);
    setSettingsTabOpen(true);
    setSettingsTabActive(true);
    void refreshThemes();
  }, [refreshThemes]);

  const closeSettingsTab = useCallback(() => {
    setSettingsTabOpen(false);
    setSettingsTabActive(false);
  }, []);

  const createTheme = useCallback(
    async (payload: ThemeCreatePayload): Promise<ThemeDescriptor> => {
      const result = await window.markdownReader.createTheme(payload);
      setThemes(result.themes);
      changeSettings({
        theme: result.theme.appearance,
        globalTheme: result.theme.id,
        partThemes: {},
      });
      return result.theme;
    },
    [changeSettings],
  );

  const updateTheme = useCallback(
    async (payload: ThemeUpdatePayload): Promise<ThemeDescriptor> => {
      const result = await window.markdownReader.updateTheme(payload);
      setThemes(result.themes);
      changeSettings({ partThemes: {} });
      return result.theme;
    },
    [changeSettings],
  );

  const renameTheme = useCallback(
    async (payload: ThemeRenamePayload): Promise<ThemeDescriptor> => {
      const result = await window.markdownReader.renameTheme(payload);
      setThemes(result.themes);
      return result.theme;
    },
    [],
  );

  useEffect(() => {
    window.addEventListener('beforeunload', flushSettings);
    return () => {
      window.removeEventListener('beforeunload', flushSettings);
      flushSettings();
    };
  }, [flushSettings]);

  useEffect(() => {
    function handleBeforeUnload(event: BeforeUnloadEvent) {
      const hasUnsavedDocuments =
        openDocumentsRef.current.some(
          (document) =>
            document.content !== savedContentsRef.current.get(document.path),
        ) || saveInFlightRef.current.size > 0;
      if (hasUnsavedDocuments) {
        event.preventDefault();
        event.returnValue = 'unsaved';
      }
    }
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);

  const rendered = useMemo(
    () =>
      activeDocument && activeViewMode === 'read'
        ? renderMarkdown(activeDocument.content, activeDocument.baseDir, language, renderHtml)
        : null,
    [activeDocument, activeViewMode, language, renderHtml],
  );

  const themeRuntime = useThemeRuntime(settings, themes);

  useEffect(() => {
    const brand = translate(language, 'brand.name');
    document.documentElement.lang = language === 'zh' ? 'zh-CN' : 'en';
    if (settingsTabActive) {
      document.title = translate(language, 'brand.docTitle', {
        name: translate(language, 'tabs.settings'),
        brand,
      });
    } else {
      document.title = activeDocument
        ? translate(language, 'brand.docTitle', { name: activeDocument.name, brand })
        : brand;
    }
  }, [activeDocument, language, settingsTabActive]);

  const storeDocumentInTabs = useCallback(
    (
      document: DocumentPayload,
      options: {
        activate: boolean;
        addIfMissing?: boolean;
        draft?: DraftRecord | null;
      },
    ): boolean => {
      const currentDocuments = openDocumentsRef.current;
      const existing = currentDocuments.some((tab) => tab.path === document.path);
      if (!existing && options.addIfMissing === false) {
        return false;
      }
      if (!existing || !scrollRatiosRef.current.has(document.path)) {
        scrollRatiosRef.current.set(document.path, document.scrollRatio);
      }
      const draft =
        !existing &&
        options.draft &&
        options.draft.content !== document.content
          ? options.draft
          : null;
      const storedDocument = draft
        ? { ...document, content: draft.content }
        : document;
      savedContentsRef.current.set(document.path, document.content);
      clearAutoSaveTimer(document.path);
      clearDraftTimer(document.path);
      draftErrorNotifiedRef.current.delete(document.path);
      setSaveStateFor(document.path, draft ? 'dirty' : 'saved');
      if (!existing) {
        setEditorRevisions((current) => ({
          ...current,
          [document.path]: 0,
        }));
        setSourceModes((current) => ({
          ...current,
          [document.path]: false,
        }));
      }
      const nextDocuments = existing
        ? currentDocuments.map((tab) => (tab.path === document.path ? document : tab))
        : [...currentDocuments, storedDocument];
      applyOpenDocuments(nextDocuments);
      if (options.activate) {
        applyActivePath(document.path);
      }
      return true;
    },
    [
      applyActivePath,
      applyOpenDocuments,
      clearAutoSaveTimer,
      clearDraftTimer,
      setSaveStateFor,
    ],
  );

  const saveDocumentNow = useCallback(
    async (filePath: string): Promise<boolean> => {
      const existing = saveInFlightRef.current.get(filePath);
      if (existing) {
        saveQueuedRef.current.add(filePath);
        return existing;
      }

      const savePromise = (async () => {
        // Let the caller publish savePromise before any synchronous completion
        // path can run its finally cleanup.
        await Promise.resolve();
        try {
          while (true) {
            const currentTab = openDocumentsRef.current.find(
              (document) => document.path === filePath,
            );
            if (!currentTab) {
              return true;
            }
            const contentToSave = currentTab.content;
            if (contentToSave === savedContentsRef.current.get(filePath)) {
              setSaveStateFor(filePath, 'saved');
              break;
            }
            setSaveStateFor(filePath, 'saving');
            let result;
            try {
              result = await withTimeout(
                window.markdownReader.saveFile(filePath, contentToSave),
                SAVE_TIMEOUT_MS,
                tMessage('toast.saveTimedOut'),
              );
            } catch (error) {
              setSaveStateFor(filePath, 'error');
              pushToast(
                tMessage('toast.saveFailed', { error: errorMessage(error) }),
                'error',
              );
              return false;
            }
            savedContentsRef.current.set(filePath, contentToSave);
            const currentDocuments = openDocumentsRef.current;
            if (currentDocuments.some((document) => document.path === filePath)) {
              applyOpenDocuments(
                currentDocuments.map((document) =>
                  document.path === filePath
                    ? {
                        ...document,
                        size: result.size,
                        modifiedAt: result.modifiedAt,
                      }
                    : document,
                ),
              );
            }
            const latest = openDocumentsRef.current.find(
              (document) => document.path === filePath,
            );
            if (!latest) {
              return true;
            }
            if (latest.content === contentToSave) {
              setSaveStateFor(filePath, 'saved');
              break;
            }
            const shouldContinue =
              Boolean(settingsRef.current?.autoSave) ||
              saveQueuedRef.current.has(filePath);
            saveQueuedRef.current.delete(filePath);
            if (!shouldContinue) {
              setSaveStateFor(filePath, 'dirty');
              break;
            }
          }
          const finalTab = openDocumentsRef.current.find(
            (document) => document.path === filePath,
          );
          if (finalTab) {
            const dirty = finalTab.content !== savedContentsRef.current.get(filePath);
            setSaveStateFor(filePath, dirty ? 'dirty' : 'saved');
          }
          return true;
        } finally {
          saveInFlightRef.current.delete(filePath);
          saveQueuedRef.current.delete(filePath);
        }
      })();

      saveInFlightRef.current.set(filePath, savePromise);
      return savePromise;
    },
    [applyOpenDocuments, pushToast, setSaveStateFor, tMessage],
  );

  const scheduleAutoSave = useCallback(
    (filePath: string) => {
      if (!settingsRef.current?.autoSave) {
        return;
      }
      clearAutoSaveTimer(filePath);
      const timer = window.setTimeout(() => {
        saveTimersRef.current.delete(filePath);
        void saveDocumentNow(filePath);
      }, 650);
      saveTimersRef.current.set(filePath, timer);
    },
    [clearAutoSaveTimer, saveDocumentNow],
  );

  const deleteDraftCache = useCallback(
    async (filePath: string) => {
      try {
        await window.markdownReader.deleteDraft(filePath);
        draftErrorNotifiedRef.current.delete(filePath);
      } catch (error) {
        if (!draftErrorNotifiedRef.current.has(filePath)) {
          draftErrorNotifiedRef.current.add(filePath);
          pushToast(
            tMessage('toast.draftDeleteFailed', {
              error: errorMessage(error),
            }),
            'error',
          );
        }
      }
    },
    [pushToast, tMessage],
  );

  const writeDraftCache = useCallback(
    async (filePath: string) => {
      const tab = openDocumentsRef.current.find(
        (document) => document.path === filePath,
      );
      if (!tab) {
        return;
      }
      const baseline = savedContentsRef.current.get(filePath);
      if (baseline !== undefined && tab.content === baseline) {
        await deleteDraftCache(filePath);
        return;
      }
      try {
        await window.markdownReader.saveDraft(filePath, tab.content);
        draftErrorNotifiedRef.current.delete(filePath);
      } catch (error) {
        if (!draftErrorNotifiedRef.current.has(filePath)) {
          draftErrorNotifiedRef.current.add(filePath);
          pushToast(
            tMessage('toast.draftCacheFailed', {
              error: errorMessage(error),
            }),
            'error',
          );
        }
      }
    },
    [deleteDraftCache, pushToast, tMessage],
  );

  const scheduleDraftCache = useCallback(
    (filePath: string) => {
      clearDraftTimer(filePath);
      const timer = window.setTimeout(() => {
        draftTimersRef.current.delete(filePath);
        void writeDraftCache(filePath);
      }, DRAFT_CACHE_DEBOUNCE_MS);
      draftTimersRef.current.set(filePath, timer);
    },
    [clearDraftTimer, writeDraftCache],
  );

  const saveAllDirtyDocuments = useCallback(async (): Promise<boolean> => {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const dirtyPaths = openDocumentsRef.current
        .filter(
          (document) =>
            document.content !== savedContentsRef.current.get(document.path) ||
            saveInFlightRef.current.has(document.path),
        )
        .map((document) => document.path);
      if (dirtyPaths.length === 0) {
        return true;
      }
      const results = await Promise.all(
        dirtyPaths.map((filePath) => saveDocumentNow(filePath)),
      );
      if (results.some((saved) => !saved)) {
        return false;
      }
    }
    const stillDirty = openDocumentsRef.current.some(
      (document) =>
        document.content !== savedContentsRef.current.get(document.path) ||
        saveInFlightRef.current.has(document.path),
    );
    if (stillDirty) {
      pushToast(tMessage('toast.saveBeforeCloseIncomplete'), 'error');
      return false;
    }
    return true;
  }, [pushToast, saveDocumentNow, tMessage]);

  const handleSaveAndClose = useCallback(
    async (shouldQuit: boolean) => {
      if (saveAndClosePendingRef.current) {
        return;
      }
      saveAndClosePendingRef.current = true;
      try {
        if (!(await saveAllDirtyDocuments())) {
          return;
        }
        window.markdownReader.completeClose(shouldQuit);
      } finally {
        saveAndClosePendingRef.current = false;
      }
    },
    [saveAllDirtyDocuments],
  );

  useEffect(() => {
    return window.markdownReader.onSaveAndClose(({ quit }) => {
      void handleSaveAndClose(quit);
    });
  }, [handleSaveAndClose]);

  const handleEditorChange = useCallback(
    (filePath: string, nextContent: string) => {
      const currentDocuments = openDocumentsRef.current;
      const currentTab = currentDocuments.find(
        (document) => document.path === filePath,
      );
      if (!currentTab || currentTab.content === nextContent) {
        return;
      }
      applyOpenDocuments(
        currentDocuments.map((document) =>
          document.path === filePath ? { ...document, content: nextContent } : document,
        ),
      );
      clearAutoSaveTimer(filePath);
      const baseline = savedContentsRef.current.get(filePath);
      if (baseline !== undefined && nextContent === baseline) {
        clearDraftTimer(filePath);
        void deleteDraftCache(filePath);
        setSaveStateFor(filePath, 'saved');
        return;
      }
      scheduleDraftCache(filePath);
      setSaveStateFor(filePath, 'dirty');
      if (settingsRef.current?.autoSave) {
        scheduleAutoSave(filePath);
      }
    },
    [
      applyOpenDocuments,
      clearAutoSaveTimer,
      clearDraftTimer,
      deleteDraftCache,
      scheduleAutoSave,
      scheduleDraftCache,
      setSaveStateFor,
    ],
  );

  const handleSaveActive = useCallback(async () => {
    const filePath = activePathRef.current;
    if (!filePath) {
      return;
    }
    const saved = await saveDocumentNow(filePath);
    if (!saved) {
      return;
    }
    const finalTab = openDocumentsRef.current.find(
      (document) => document.path === filePath,
    );
    if (finalTab && finalTab.content === savedContentsRef.current.get(filePath)) {
      pushToast(tMessage('toast.saved'), 'success');
    }
  }, [pushToast, saveDocumentNow, tMessage]);

  const handleToggleViewMode = useCallback(() => {
    const current = settingsRef.current;
    if (!current) {
      return;
    }
    changeSettings({
      viewMode: current.viewMode === 'edit' ? 'read' : 'edit',
    });
  }, [changeSettings]);

  const handleToggleSourceMode = useCallback(() => {
    const now = Date.now();
    if (now - lastSourceModeToggleRef.current < 80) {
      return;
    }
    const filePath = activePathRef.current;
    if (!filePath) {
      return;
    }
    if ((settingsRef.current?.viewMode ?? 'edit') !== 'edit') {
      lastSourceModeToggleRef.current = now;
      pushToast(tMessage('toast.sourceModeNeedsEdit'), 'info');
      return;
    }
    lastSourceModeToggleRef.current = now;
    setSourceModes((current) => ({
      ...current,
      [filePath]: !(current[filePath] ?? false),
    }));
  }, [pushToast, tMessage]);

  const handleSwitchToView = useCallback(() => {
    const filePath = activePathRef.current;
    if (!filePath) {
      return;
    }
    setSourceModes((current) => ({
      ...current,
      [filePath]: false,
    }));
  }, []);

  const bumpEditorRevision = useCallback((filePath: string) => {
    setEditorRevisions((current) => ({
      ...current,
      [filePath]: (current[filePath] ?? 0) + 1,
    }));
  }, []);

  const applyOpenResult = useCallback(
    (result: OpenFileResult) => {
      setSettingsTabActive(false);
      const existing = openDocumentsRef.current.some(
        (document) => document.path === result.document.path,
      );
      setRecentFiles(result.recentFiles);
      if (!existing) {
        const restoredDraft = Boolean(
          result.draft && result.draft.content !== result.document.content,
        );
        storeDocumentInTabs(result.document, {
          activate: true,
          draft: result.draft,
        });
        if (restoredDraft) {
          pushToast(tMessage('toast.draftRestored'), 'info');
          if (settingsRef.current?.autoSave) {
            scheduleAutoSave(result.document.path);
          }
        }
        return;
      }
      if (result.document.anchor) {
        applyOpenDocuments(
          openDocumentsRef.current.map((document) =>
            document.path === result.document.path
              ? { ...document, anchor: result.document.anchor }
              : document,
          ),
        );
      }
      if (activePathRef.current !== result.document.path) {
        applyActivePath(result.document.path);
      }
    },
    [
      applyActivePath,
      applyOpenDocuments,
      pushToast,
      scheduleAutoSave,
      storeDocumentInTabs,
      tMessage,
    ],
  );

  useEffect(() => {
    if (!settings || !sessionReady) {
      return;
    }
    if (!settings.autoSave) {
      for (const timer of saveTimersRef.current.values()) {
        window.clearTimeout(timer);
      }
      saveTimersRef.current.clear();
      return;
    }
    for (const document of openDocumentsRef.current) {
      if (document.content !== savedContentsRef.current.get(document.path)) {
        scheduleAutoSave(document.path);
      }
    }
  }, [scheduleAutoSave, sessionReady, settings?.autoSave]);

  useEffect(() => {
    if (
      pendingClosePath &&
      !openDocuments.some((document) => document.path === pendingClosePath)
    ) {
      setPendingClosePath(null);
    }
  }, [openDocuments, pendingClosePath]);

  const activateTab = useCallback(
    (filePath: string) => {
      setSettingsTabActive(false);
      if (activePathRef.current === filePath) {
        return;
      }
      const currentDocuments = openDocumentsRef.current;
      const target = currentDocuments.find((document) => document.path === filePath);
      if (!target) {
        return;
      }
      if (target.anchor) {
        applyOpenDocuments(
          currentDocuments.map((document) =>
            document.path === filePath ? { ...document, anchor: null } : document,
          ),
        );
      }
      applyActivePath(filePath);
    },
    [applyActivePath, applyOpenDocuments],
  );

  const closeTabNow = useCallback(
    (filePath: string) => {
      const currentDocuments = openDocumentsRef.current;
      const closingIndex = currentDocuments.findIndex(
        (document) => document.path === filePath,
      );
      if (closingIndex === -1) {
        return;
      }
      const isActive = activePathRef.current === filePath;
      let nextDocuments = currentDocuments.filter(
        (document) => document.path !== filePath,
      );
      let nextActivePath = activePathRef.current;
      if (isActive) {
        const fallback = nextDocuments[Math.min(closingIndex, nextDocuments.length - 1)];
        nextActivePath = fallback?.path ?? null;
        if (fallback?.anchor) {
          nextDocuments = nextDocuments.map((document) =>
            document.path === fallback.path ? { ...document, anchor: null } : document,
          );
        }
      }
      applyOpenDocuments(nextDocuments);
      if (isActive) {
        applyActivePath(nextActivePath);
      }
      clearAutoSaveTimer(filePath);
      clearDraftTimer(filePath);
      draftErrorNotifiedRef.current.delete(filePath);
      savedContentsRef.current.delete(filePath);
      saveQueuedRef.current.delete(filePath);
      setSourceModes((current) => {
        if (!(filePath in current)) {
          return current;
        }
        const next = { ...current };
        delete next[filePath];
        return next;
      });
      setSaveStates((current) => {
        if (!(filePath in current)) {
          return current;
        }
        const next = { ...current };
        delete next[filePath];
        return next;
      });
      setEditorRevisions((current) => {
        if (!(filePath in current)) {
          return current;
        }
        const next = { ...current };
        delete next[filePath];
        return next;
      });
    },
    [applyActivePath, applyOpenDocuments, clearAutoSaveTimer, clearDraftTimer],
  );

  const handleTabClose = useCallback(
    (filePath: string) => {
      const tab = openDocumentsRef.current.find(
        (document) => document.path === filePath,
      );
      if (!tab) {
        return;
      }
      const dirty =
        tab.content !== savedContentsRef.current.get(filePath) ||
        saveInFlightRef.current.has(filePath);
      if (!dirty) {
        closeTabNow(filePath);
        return;
      }
      if (settingsRef.current?.autoSave) {
        void (async () => {
          const saved = await saveDocumentNow(filePath);
          if (saved) {
            closeTabNow(filePath);
          }
        })();
        return;
      }
      setPendingClosePath(filePath);
    },
    [closeTabNow, saveDocumentNow],
  );

  const openFileByPath = useCallback(
    async (filePath: string): Promise<boolean> => {
      setBusy(true);
      try {
        const result = await window.markdownReader.openFile(filePath);
        applyOpenResult(result);
        return true;
      } catch (error) {
        pushToast(errorMessage(error), 'error');
        return false;
      } finally {
        setBusy(false);
      }
    },
    [applyOpenResult, pushToast],
  );

  const handleOpenFileDialog = useCallback(async () => {
    setBusy(true);
    try {
      const result = await window.markdownReader.openFileDialog();
      if (result) {
        applyOpenResult(result);
      }
    } catch (error) {
      pushToast(errorMessage(error), 'error');
    } finally {
      setBusy(false);
    }
  }, [applyOpenResult, pushToast]);

  const adoptFolder = useCallback(
    async (payload: FolderPayload, openReadme: boolean) => {
      upsertFolder(payload);
      if (!openReadme || openDocumentsRef.current.length > 0) {
        return;
      }
      const readme = findRootReadme(payload);
      if (!readme) {
        return;
      }
      try {
        const result = await window.markdownReader.openFile(readme.path);
        applyOpenResult(result);
      } catch (error) {
        pushToast(errorMessage(error), 'error');
      }
    },
    [applyOpenResult, pushToast, upsertFolder],
  );

  const openFolderByPath = useCallback(
    async (folderPath: string, options: { openReadme?: boolean } = {}): Promise<boolean> => {
      setFolderLoading(folderPath, true);
      try {
        const payload = await window.markdownReader.openFolder(folderPath);
        await adoptFolder(payload, options.openReadme ?? false);
        return true;
      } catch (error) {
        pushToast(errorMessage(error), 'error');
        return false;
      } finally {
        setFolderLoading(folderPath, false);
      }
    },
    [adoptFolder, pushToast, setFolderLoading],
  );

  const handleOpenFolderDialog = useCallback(async () => {
    try {
      const payload = await window.markdownReader.openFolderDialog();
      if (payload) {
        await adoptFolder(payload, true);
      }
    } catch (error) {
      pushToast(errorMessage(error), 'error');
    }
  }, [adoptFolder, pushToast]);

  const handleOpenFile = useCallback(
    (filePath: string) => {
      void openFileByPath(filePath);
    },
    [openFileByPath],
  );

  const handleRefreshFolder = useCallback(
    async (folderPath: string, options: { silent?: boolean } = {}) => {
      if (!foldersRef.current.some((folder) => folder.path === folderPath)) {
        return;
      }
      const sequence = (folderReloadSequenceRef.current.get(folderPath) ?? 0) + 1;
      folderReloadSequenceRef.current.set(folderPath, sequence);
      if (!options.silent) {
        setFolderLoading(folderPath, true);
      }
      try {
        const payload = await window.markdownReader.refreshFolder(folderPath);
        if (folderReloadSequenceRef.current.get(folderPath) !== sequence) {
          return;
        }
        if (!foldersRef.current.some((folder) => folder.path === folderPath)) {
          return;
        }
        upsertFolder(payload);
      } catch (error) {
        if (folderReloadSequenceRef.current.get(folderPath) !== sequence) {
          return;
        }
        if (!foldersRef.current.some((folder) => folder.path === folderPath)) {
          return;
        }
        let stillExists = false;
        try {
          stillExists = (await window.markdownReader.getPathKind(folderPath)) === 'folder';
        } catch {
          stillExists = false;
        }
        if (!stillExists) {
          try {
            await window.markdownReader.removeFolder(folderPath);
            applyFolders(
              foldersRef.current.filter((folder) => folder.path !== folderPath),
            );
            pushToast(tMessage('toast.folderMissing'), 'info');
          } catch (clearError) {
            pushToast(errorMessage(clearError), 'error');
          }
        } else if (!options.silent) {
          pushToast(errorMessage(error), 'error');
        }
      } finally {
        if (!options.silent) {
          setFolderLoading(folderPath, false);
        }
      }
    },
    [applyFolders, pushToast, setFolderLoading, tMessage, upsertFolder],
  );

  useEffect(() => {
    const unsubscribe = window.markdownReader.onFolderChanged((changedPath) => {
      void handleRefreshFolder(changedPath, { silent: true });
    });
    return unsubscribe;
  }, [handleRefreshFolder]);

  const applyFileMutation = useCallback(
    async (result: FileMutationResult) => {
      applyFolders(result.folders);
      setRecentFiles(result.recentFiles);
      const { deletedPath, renamedFrom, renamedTo } = result;
      setEntryClipboard((current) => {
        if (!current) {
          return current;
        }
        if (deletedPath && pathContains(deletedPath, current.entry.path)) {
          return null;
        }
        if (renamedFrom && renamedTo) {
          const nextPath = remapPath(current.entry.path, renamedFrom, renamedTo);
          if (nextPath) {
            return {
              ...current,
              entry: {
                ...current.entry,
                path: nextPath,
                name: baseNameOf(nextPath),
              },
            };
          }
        }
        return current;
      });

      let nextDocuments = openDocumentsRef.current;
      let nextActivePath = activePathRef.current;
      let activeRemoved = false;
      let activeMoved = false;

      if (deletedPath) {
        const remainingDocuments = nextDocuments.filter(
          (document) => !pathContains(deletedPath, document.path),
        );
        if (remainingDocuments.length !== nextDocuments.length) {
          const activeIndex =
            nextActivePath === null
              ? -1
              : nextDocuments.findIndex((document) => document.path === nextActivePath);
          activeRemoved =
            nextActivePath !== null && pathContains(deletedPath, nextActivePath);
          nextDocuments = remainingDocuments;
          if (activeRemoved) {
            const fallbackIndex = Math.min(
              Math.max(activeIndex, 0),
              nextDocuments.length - 1,
            );
            const fallback = nextDocuments[fallbackIndex];
            nextActivePath = fallback?.path ?? null;
            if (fallback?.anchor) {
              nextDocuments = nextDocuments.map((document) =>
                document.path === fallback.path
                  ? { ...document, anchor: null }
                  : document,
              );
            }
          }
        }
      }

      if (renamedFrom && renamedTo) {
        let renamedAny = false;
        const renamedDocuments = nextDocuments.map((document) => {
          const mappedPath = remapPath(document.path, renamedFrom, renamedTo);
          if (!mappedPath) {
            return document;
          }
          renamedAny = true;
          const ratio =
            scrollRatiosRef.current.get(document.path) ?? document.scrollRatio;
          scrollRatiosRef.current.delete(document.path);
          scrollRatiosRef.current.set(mappedPath, ratio);
          if (document.path === nextActivePath) {
            activeMoved = true;
            nextActivePath = mappedPath;
          }
          return {
            ...document,
            path: mappedPath,
            name: baseNameOf(mappedPath),
            baseDir: directoryOf(mappedPath),
            anchor: null,
          };
        });
        if (renamedAny) {
          nextDocuments = renamedDocuments;
        }
      }

      const pathMappings = new Map<string, string | null>();
      for (const document of openDocumentsRef.current) {
        if (deletedPath && pathContains(deletedPath, document.path)) {
          pathMappings.set(document.path, null);
          continue;
        }
        if (renamedFrom && renamedTo) {
          const mappedPath = remapPath(document.path, renamedFrom, renamedTo);
          if (mappedPath && mappedPath !== document.path) {
            pathMappings.set(document.path, mappedPath);
          }
        }
      }
      if (pathMappings.size > 0) {
        for (const [fromPath, toPath] of pathMappings) {
          clearAutoSaveTimer(fromPath);
          clearDraftTimer(fromPath);
          saveQueuedRef.current.delete(fromPath);
          draftErrorNotifiedRef.current.delete(fromPath);
          const savedContent = savedContentsRef.current.get(fromPath);
          savedContentsRef.current.delete(fromPath);
          if (toPath && savedContent !== undefined) {
            savedContentsRef.current.set(toPath, savedContent);
          }
        }
        setSourceModes((current) => remapPathRecord(current, pathMappings));
        setSaveStates((current) => remapPathRecord(current, pathMappings));
        setEditorRevisions((current) => remapPathRecord(current, pathMappings));
        for (const toPath of pathMappings.values()) {
          if (!toPath) {
            continue;
          }
          const renamedTab = nextDocuments.find(
            (document) => document.path === toPath,
          );
          if (
            renamedTab &&
            renamedTab.content !== savedContentsRef.current.get(toPath)
          ) {
            scheduleDraftCache(toPath);
            if (settingsRef.current?.autoSave) {
              scheduleAutoSave(toPath);
            }
          }
        }
      }

      if (nextDocuments !== openDocumentsRef.current) {
        applyOpenDocuments(nextDocuments);
      }
      if (nextActivePath !== activePathRef.current) {
        applyActivePath(nextActivePath);
      }

      return { activeRemoved, activeMoved };
    },
    [
      applyActivePath,
      applyFolders,
      applyOpenDocuments,
      clearAutoSaveTimer,
      clearDraftTimer,
      scheduleAutoSave,
      scheduleDraftCache,
    ],
  );

  const handleFileDialogConfirm = useCallback(
    async (value: string) => {
      const request = fileDialogRequest;
      if (!request) {
        return;
      }

      switch (request.action) {
        case 'create-file': {
          const result = await window.markdownReader.createMarkdownFile(
            request.parentPath,
            value,
          );
          await applyFileMutation(result);
          pushToast(
            tMessage('toast.fileCreated', {
              name: result.createdName ?? value.trim(),
            }),
            'success',
          );
          return;
        }
        case 'create-folder': {
          const result = await window.markdownReader.createFolder(request.parentPath, value);
          await applyFileMutation(result);
          pushToast(
            tMessage('toast.folderCreated', {
              name: result.createdName ?? value.trim(),
            }),
            'success',
          );
          return;
        }
        case 'rename': {
          const result = await window.markdownReader.renameEntry(request.entry.path, value);
          const outcome = await applyFileMutation(result);
          const renamedName = result.renamedTo ? baseNameOf(result.renamedTo) : value.trim();
          pushToast(
            outcome.activeMoved
              ? tMessage('toast.renamedSynced', { name: renamedName })
              : tMessage('toast.renamed', { name: renamedName }),
            'success',
          );
          return;
        }
        case 'delete': {
          const result = await window.markdownReader.deleteEntry(request.entry.path);
          const outcome = await applyFileMutation(result);
          pushToast(
            outcome.activeRemoved
              ? tMessage('toast.trashedClosed', { name: request.entry.name })
              : tMessage('toast.trashed', { name: request.entry.name }),
            'success',
          );
          return;
        }
        case 'remove-folder': {
          await window.markdownReader.removeFolder(request.folderPath);
          applyFolders(
            foldersRef.current.filter((folder) => folder.path !== request.folderPath),
          );
          pushToast(tMessage('toast.folderRemoved'), 'success');
          return;
        }
      }
    },
    [applyFileMutation, applyFolders, fileDialogRequest, pushToast, tMessage],
  );

  const handleCopyEntry = useCallback(
    (entry: FileEntryTarget) => {
      setEntryClipboard({ mode: 'copy', entry });
      pushToast(tMessage('toast.copied', { name: entry.name }), 'info');
    },
    [pushToast, tMessage],
  );

  const handleCutEntry = useCallback(
    (entry: FileEntryTarget) => {
      setEntryClipboard({ mode: 'cut', entry });
      pushToast(tMessage('toast.cut', { name: entry.name }), 'info');
    },
    [pushToast, tMessage],
  );

  const handlePasteEntry = useCallback(
    async (targetDirectoryPath: string, targetDirectoryName: string) => {
      const clipboardEntry = entryClipboard;
      if (!clipboardEntry) {
        pushToast(tMessage('toast.clipboardEmpty'), 'info');
        return;
      }

      try {
        if (clipboardEntry.mode === 'copy') {
          const result = await window.markdownReader.copyEntry(
            clipboardEntry.entry.path,
            targetDirectoryPath,
          );
          await applyFileMutation(result);
          pushToast(
            tMessage('toast.pasted', {
              name: result.createdName ?? clipboardEntry.entry.name,
              folder: targetDirectoryName,
            }),
            'success',
          );
          return;
        }

        if (directoryOf(clipboardEntry.entry.path) === targetDirectoryPath) {
          pushToast(tMessage('toast.alreadyInFolder'), 'info');
          return;
        }
        const result = await window.markdownReader.moveEntry(
          clipboardEntry.entry.path,
          targetDirectoryPath,
        );
        const outcome = await applyFileMutation(result);
        setEntryClipboard(null);
        pushToast(
          outcome.activeMoved
            ? tMessage('toast.movedSynced', {
                name: clipboardEntry.entry.name,
                folder: targetDirectoryName,
              })
            : tMessage('toast.moved', {
                name: clipboardEntry.entry.name,
                folder: targetDirectoryName,
              }),
          'success',
        );
      } catch (error) {
        pushToast(errorMessage(error), 'error');
      }
    },
    [applyFileMutation, entryClipboard, pushToast, tMessage],
  );

  const handleMoveEntry = useCallback(
    async (entry: FileEntryTarget, targetDirectoryPath: string, targetDirectoryName: string) => {
      if (directoryOf(entry.path) === targetDirectoryPath) {
        return;
      }
      try {
        const result = await window.markdownReader.moveEntry(
          entry.path,
          targetDirectoryPath,
        );
        const outcome = await applyFileMutation(result);
        setEntryClipboard((current) =>
          current?.mode === 'cut' && current.entry.path === result.renamedTo
            ? null
            : current,
        );
        pushToast(
          outcome.activeMoved
            ? tMessage('toast.movedSynced', {
                name: entry.name,
                folder: targetDirectoryName,
              })
            : tMessage('toast.moved', {
                name: entry.name,
                folder: targetDirectoryName,
              }),
          'success',
        );
      } catch (error) {
        pushToast(errorMessage(error), 'error');
      }
    },
    [applyFileMutation, pushToast, tMessage],
  );

  const handleRevealEntry = useCallback(
    async (entryPath: string) => {
      try {
        await window.markdownReader.showEntryInFolder(entryPath);
      } catch (error) {
        pushToast(errorMessage(error), 'error');
      }
    },
    [pushToast],
  );

  const handleClearRecents = useCallback(async () => {
    try {
      const nextRecentFiles = await window.markdownReader.clearRecents();
      setRecentFiles(nextRecentFiles);
      pushToast(tMessage('toast.recentsCleared'), 'success');
    } catch (error) {
      pushToast(errorMessage(error), 'error');
    }
  }, [pushToast, tMessage]);

  const saveScroll = useCallback((filePath: string, ratio: number) => {
    scrollRatiosRef.current.set(filePath, ratio);
    void window.markdownReader.saveScroll(filePath, ratio).catch(() => undefined);
  }, []);

  const handleActiveHeading = useCallback((headingId: string | null) => {
    setActiveHeading(headingId);
  }, []);

  const handleOpenLinkedFile = useCallback(
    async (baseDir: string, href: string) => {
      setBusy(true);
      try {
        const result = await window.markdownReader.openLinkedFile(baseDir, href);
        if (result) {
          applyOpenResult(result);
        }
      } catch (error) {
        pushToast(errorMessage(error), 'error');
      } finally {
        setBusy(false);
      }
    },
    [applyOpenResult, pushToast],
  );

  const handleReloadCurrentFile = useCallback(async () => {
    const currentPath = activePathRef.current;
    if (!currentPath) {
      return;
    }
    const currentTab = openDocumentsRef.current.find(
      (document) => document.path === currentPath,
    );
    if (!currentTab) {
      return;
    }
    const dirty =
      currentTab.content !== savedContentsRef.current.get(currentPath) ||
      saveInFlightRef.current.has(currentPath);
    if (dirty) {
      pushToast(tMessage('toast.reloadBlockedDirty'), 'info');
      return;
    }
    setBusy(true);
    try {
      const result = await window.markdownReader.openFile(currentPath);
      if (
        !storeDocumentInTabs(result.document, {
          activate: true,
          addIfMissing: false,
        })
      ) {
        return;
      }
      setRecentFiles(result.recentFiles);
      bumpEditorRevision(currentPath);
      pushToast(tMessage('toast.reloaded'), 'success');
    } catch (error) {
      pushToast(errorMessage(error), 'error');
    } finally {
      setBusy(false);
    }
  }, [bumpEditorRevision, pushToast, storeDocumentInTabs, tMessage]);

  const handleToggleSidebar = useCallback(() => {
    const current = settingsRef.current;
    if (current) {
      changeSettings({ sidebarOpen: !current.sidebarOpen });
    }
  }, [changeSettings]);

  const handleToggleToc = useCallback(() => {
    if ((settingsRef.current?.viewMode ?? 'edit') === 'edit') {
      pushToast(tMessage('toolbar.toggleContentsUnavailable'), 'info');
      return;
    }
    const current = settingsRef.current;
    if (current) {
      changeSettings({ tocOpen: !current.tocOpen });
    }
  }, [changeSettings, pushToast, tMessage]);

  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      let completed = false;
      try {
        const data = await window.markdownReader.getBootstrap();
        if (cancelled) {
          return;
        }
        setSettings(data.settings);
        setRecentFiles(data.recentFiles);
        setAppInfo(data.appInfo);
        setThemes(data.themes);
        if (data.appInfo.recoveredFrom) {
          pushToast(tMessage('toast.dataRecovered'), 'error');
        }
        const restoredFolders: FolderPayload[] = [];
        for (const folderPath of data.session.openFolders) {
          try {
            const folderPayload = await window.markdownReader.openFolder(folderPath);
            if (cancelled) {
              return;
            }
            restoredFolders.push(folderPayload);
          } catch {
          }
        }
        if (cancelled) {
          return;
        }
        applyFolders(restoredFolders);
        const restoredDocuments: DocumentPayload[] = [];
        const restoredBaselines = new Map<string, string>();
        const restoredSaveStates: Record<string, DocumentSaveState> = {};
        let restoredDraftCount = 0;
        let latestRecentFiles = data.recentFiles;
        for (const filePath of data.session.openFiles) {
          try {
            const result = await window.markdownReader.openFile(filePath);
            if (cancelled) {
              return;
            }
            const document = result.document;
            if (
              result.draft &&
              result.draft.content !== document.content
            ) {
              restoredDocuments.push({
                ...document,
                content: result.draft.content,
              });
              restoredSaveStates[document.path] = 'dirty';
              restoredDraftCount += 1;
            } else {
              restoredDocuments.push(document);
              restoredSaveStates[document.path] = 'saved';
            }
            restoredBaselines.set(document.path, document.content);
            latestRecentFiles = result.recentFiles;
          } catch {
          }
        }
        if (cancelled) {
          return;
        }
        for (const document of restoredDocuments) {
          scrollRatiosRef.current.set(document.path, document.scrollRatio);
          savedContentsRef.current.set(
            document.path,
            restoredBaselines.get(document.path) ?? document.content,
          );
        }
        const preferredActive =
          data.session.lastFile &&
          restoredDocuments.some((document) => document.path === data.session.lastFile)
            ? data.session.lastFile
            : (restoredDocuments[restoredDocuments.length - 1]?.path ?? null);
        setSaveStates(restoredSaveStates);
        applyOpenDocuments(restoredDocuments);
        applyActivePath(preferredActive);
        setRecentFiles(latestRecentFiles);
        if (restoredDraftCount > 0) {
          pushToast(tMessage('toast.draftRestored'), 'info');
        }
        completed = true;
      } catch (error) {
        if (!cancelled) {
          setFatalError(errorMessage(error));
        }
      } finally {
        if (!cancelled) {
          setBooting(false);
          if (completed) {
            setSessionReady(true);
          }
        }
      }
    }

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [
    applyActivePath,
    applyFolders,
    applyOpenDocuments,
    pushToast,
    tMessage,
  ]);

  useEffect(() => {
    if (!sessionReady) {
      return;
    }
    void window.markdownReader
      .saveSessionTabs(
        openDocuments.map((document) => document.path),
        activePath,
      )
      .catch(() => undefined);
  }, [activePath, sessionReady, tabPathsKey]);

  useEffect(() => {
    if (!sessionReady) {
      return;
    }
    void window.markdownReader
      .saveSessionFolders(folders.map((folder) => folder.path))
      .catch(() => undefined);
  }, [folderPathsKey, sessionReady]);

  useEffect(() => {
    const unsubscribe = window.markdownReader.onMenuAction((action: MenuAction) => {
      switch (action) {
        case 'open-file':
          void handleOpenFileDialog();
          break;
        case 'open-folder':
          void handleOpenFolderDialog();
          break;
        case 'save-file':
          void handleSaveActive();
          break;
        case 'reload-file':
          void handleReloadCurrentFile();
          break;
        case 'toggle-sidebar':
          handleToggleSidebar();
          break;
        case 'toggle-toc':
          handleToggleToc();
          break;
        case 'toggle-source-mode':
          handleToggleSourceMode();
          break;
        case 'about':
          setAboutOpen(true);
          break;
        default:
          break;
      }
    });
    return unsubscribe;
  }, [
    handleOpenFileDialog,
    handleOpenFolderDialog,
    handleReloadCurrentFile,
    handleSaveActive,
    handleToggleSourceMode,
    handleToggleSidebar,
    handleToggleToc,
  ]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (
        !(event.metaKey || event.ctrlKey) ||
        event.altKey ||
        event.shiftKey ||
        event.key.toLowerCase() !== 's'
      ) {
        return;
      }
      event.preventDefault();
      void handleSaveActive();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleSaveActive]);

  useEffect(() => {
    function handleSettingsKeyDown(event: KeyboardEvent) {
      if (
        !(event.metaKey || event.ctrlKey) ||
        event.altKey ||
        event.shiftKey ||
        event.repeat ||
        (event.key !== ',' && event.code !== 'Comma')
      ) {
        return;
      }
      event.preventDefault();
      openSettingsTab();
    }
    window.addEventListener('keydown', handleSettingsKeyDown);
    return () => window.removeEventListener('keydown', handleSettingsKeyDown);
  }, [openSettingsTab]);

  useEffect(() => {
    function handleSourceModeKeyDown(event: KeyboardEvent) {
      if (
        !(event.metaKey || event.ctrlKey) ||
        event.altKey ||
        event.shiftKey ||
        event.repeat ||
        (event.key !== '/' && event.code !== 'Slash')
      ) {
        return;
      }
      event.preventDefault();
      handleToggleSourceMode();
    }
    window.addEventListener('keydown', handleSourceModeKeyDown, true);
    return () => window.removeEventListener('keydown', handleSourceModeKeyDown, true);
  }, [handleToggleSourceMode]);

  useEffect(() => {
    const unsubscribe = window.markdownReader.onFileChanged((changedPath) => {
      const observedTab = openDocumentsRef.current.find(
        (document) => document.path === changedPath,
      );
      if (!observedTab) {
        return;
      }
      const hasLocalChanges =
        observedTab.content !== savedContentsRef.current.get(changedPath) ||
        saveInFlightRef.current.has(changedPath);
      if (hasLocalChanges) {
        pushToast(tMessage('toast.fileChangedExternally'), 'info');
        return;
      }
      void window.markdownReader
        .openFile(changedPath)
        .then((result) => {
          const currentTab = openDocumentsRef.current.find(
            (document) => document.path === changedPath,
          );
          if (!currentTab) {
            return;
          }
          if (result.document.content === currentTab.content) {
            applyOpenDocuments(
              openDocumentsRef.current.map((document) =>
                document.path === changedPath
                  ? {
                      ...document,
                      size: result.document.size,
                      modifiedAt: result.document.modifiedAt,
                    }
                  : document,
              ),
            );
            setRecentFiles(result.recentFiles);
            return;
          }
          const hasNewLocalChanges =
            currentTab.content !== savedContentsRef.current.get(changedPath) ||
            saveInFlightRef.current.has(changedPath);
          if (hasNewLocalChanges) {
            pushToast(tMessage('toast.fileChangedExternally'), 'info');
            return;
          }
          if (
            !storeDocumentInTabs(result.document, {
              activate: false,
              addIfMissing: false,
            })
          ) {
            return;
          }
          setRecentFiles(result.recentFiles);
          bumpEditorRevision(changedPath);
          pushToast(tMessage('toast.fileChanged'), 'info');
        })
        .catch((error) =>
          pushToast(
            tMessage('toast.reloadFailed', { error: errorMessage(error) }),
            'error',
          ),
        );
    });
    return unsubscribe;
  }, [
    applyOpenDocuments,
    bumpEditorRevision,
    pushToast,
    storeDocumentInTabs,
    tMessage,
  ]);

  function handleDragEnter(event: DragEvent<HTMLDivElement>) {
    if (!Array.from(event.dataTransfer.types).includes('Files')) {
      return;
    }
    dragDepthRef.current += 1;
    setDragActive(true);
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    if (!Array.from(event.dataTransfer.types).includes('Files')) {
      return;
    }
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  }

  function handleDragLeave() {
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setDragActive(false);
    }
  }

  async function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    dragDepthRef.current = 0;
    setDragActive(false);

    const files = Array.from(event.dataTransfer.files);
    if (files.length === 0) {
      return;
    }
    if (files.length > 1) {
      pushToast(tMessage('toast.oneDrop'), 'info');
    }

    const filePath = window.markdownReader.getPathForFile(files[0]);
    if (!filePath) {
      pushToast(tMessage('toast.dropPathUnavailable'), 'error');
      return;
    }

    try {
      const kind = await window.markdownReader.getPathKind(filePath);
      if (kind === 'folder') {
        await openFolderByPath(filePath, { openReadme: true });
      } else if (kind === 'file') {
        await openFileByPath(filePath);
      } else {
        pushToast(tMessage('toast.dropOpenFailed'), 'error');
      }
    } catch (error) {
      pushToast(errorMessage(error), 'error');
    }
  }

  if (fatalError) {
    return (
      <FatalScreen
        message={fatalError}
        language={language}
        onRetry={() => {
          void window.markdownReader.reloadWindow();
        }}
      />
    );
  }

  if (themeRuntime.error) {
    return (
      <FatalScreen
        message={translate(language, 'theme.loadFailed')}
        language={language}
        onRetry={() => {
          void window.markdownReader.reloadWindow();
        }}
      />
    );
  }

  if (booting || !settings || !appInfo || !themeRuntime.ready) {
    return <BootScreen language={language} />;
  }

  const pendingCloseDocument =
    pendingClosePath === null
      ? null
      : (openDocuments.find((document) => document.path === pendingClosePath) ?? null);

  const appStyle = {
    '--reader-font-size': `${settings.fontSize}px`,
    '--reader-line-height': String(settings.lineHeight),
    '--content-width': `${settings.contentWidth}px`,
  } as CSSProperties;

  return (
    <LanguageProvider language={language}>
      <div
        className="app"
      data-platform={appInfo.platform}
      style={appStyle}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={(event) => void handleDrop(event)}
      >
      <Toolbar
        activeDocument={settingsTabActive ? null : activeDocument}
        settings={settings}
        platform={appInfo.platform}
        viewMode={activeViewMode}
        saveState={activeSaveState}
        onToggleSidebar={handleToggleSidebar}
        onToggleToc={handleToggleToc}
        onOpenSettings={openSettingsTab}
        onToggleViewMode={handleToggleViewMode}
        settingsActive={settingsTabActive}
      />

      <div className="app-body">
        {settings.sidebarOpen && (
          <Sidebar
            folders={folders}
            loadingFolderPaths={loadingFolderPaths}
            activePath={settingsTabActive ? null : activePath}
            onOpenFileDialog={() => void handleOpenFileDialog()}
            onOpenFolderDialog={() => void handleOpenFolderDialog()}
            onOpenFile={handleOpenFile}
            onRefreshFolder={(folderPath) => void handleRefreshFolder(folderPath)}
            onRemoveFolder={(folderPath, folderName) =>
              setFileDialogRequest({ action: 'remove-folder', folderPath, folderName })
            }
            revealLabel={
              appInfo.platform === 'darwin'
                ? t('action.revealFinder')
                : t('action.revealFolder')
            }
            onRequestCreateFile={(parentPath, parentName) =>
              setFileDialogRequest({ action: 'create-file', parentPath, parentName })
            }
            onRequestCreateFolder={(parentPath, parentName) =>
              setFileDialogRequest({ action: 'create-folder', parentPath, parentName })
            }
            onRequestRename={(entry) => setFileDialogRequest({ action: 'rename', entry })}
            onRequestDelete={(entry) => setFileDialogRequest({ action: 'delete', entry })}
            onRevealEntry={(entryPath) => void handleRevealEntry(entryPath)}
            canPaste={Boolean(entryClipboard)}
            onCopyEntry={handleCopyEntry}
            onCutEntry={handleCutEntry}
            onPasteEntry={(targetDirectoryPath, targetDirectoryName) =>
              void handlePasteEntry(targetDirectoryPath, targetDirectoryName)
            }
            onMoveEntry={(entry, targetDirectoryPath, targetDirectoryName) =>
              void handleMoveEntry(entry, targetDirectoryPath, targetDirectoryName)
            }
          />
        )}

        <div className="workspace">
          {(openDocuments.length > 0 || settingsTabOpen) && (
            <DocumentTabs
              documents={openDocuments}
              activePath={activePath}
              saveStates={saveStates}
              onActivate={activateTab}
              onClose={handleTabClose}
              settingsTabOpen={settingsTabOpen}
              settingsTabActive={settingsTabActive}
              onActivateSettings={openSettingsTab}
              onCloseSettings={closeSettingsTab}
            />
          )}
          <div className={`workspace-body ${busy ? 'is-busy' : ''}`} aria-busy={busy}>
            {settingsTabActive ? (
              <SettingsTab
                settings={settings}
                appInfo={appInfo}
                themes={themes ?? []}
                onChange={changeSettings}
                onNotify={pushToast}
                onRefreshThemes={refreshThemes}
                onInstallTheme={installTheme}
                onOpenThemesDirectory={openThemeDirectory}
                onClearHistory={handleClearRecents}
                onCreateTheme={createTheme}
                onUpdateTheme={updateTheme}
                onRenameTheme={renameTheme}
              />
            ) : activeDocument ? (
              activeViewMode === 'edit' ? (
                activeSourceMode ? (
                  <MarkdownSourceEditor
                    key={`${activeDocument.path}:${activeEditorRevision}`}
                    document={activeDocument}
                    language={language}
                    platform={appInfo.platform}
                    onChange={(content) =>
                      handleEditorChange(activeDocument.path, content)
                    }
                    onSwitchToView={handleSwitchToView}
                  />
                ) : (
                  <MarkdownEditor
                    key={`${activeDocument.path}:${activeEditorRevision}`}
                    document={activeDocument}
                    language={language}
                    renderHtml={renderHtml}
                    onChange={(content) =>
                      handleEditorChange(activeDocument.path, content)
                    }
                    onOpenLinkedFile={handleOpenLinkedFile}
                    onNotify={pushToast}
                  />
                )
              ) : rendered ? (
                <MarkdownView
                  key={activeDocument.path}
                  activeDocument={activeDocument}
                  html={rendered.html}
                  frontmatter={rendered.frontmatter}
                  onSaveScroll={saveScroll}
                  onActiveHeading={handleActiveHeading}
                  onOpenLinkedFile={handleOpenLinkedFile}
                  onNotify={pushToast}
                />
              ) : null
            ) : (
              <Welcome
                recentFiles={recentFiles}
                appInfo={appInfo}
                onOpenFileDialog={() => void handleOpenFileDialog()}
                onOpenFolderDialog={() => void handleOpenFolderDialog()}
                onOpenFile={handleOpenFile}
              />
            )}

            {!settingsTabActive &&
              activeDocument &&
              activeViewMode === 'read' &&
              rendered &&
              settings.tocOpen && (
              <TocPanel toc={rendered.toc} activeId={activeHeading} onClose={handleToggleToc} />
            )}
          </div>
        </div>
      </div>

      {aboutOpen && (
        <AboutDialog appInfo={appInfo} onClose={() => setAboutOpen(false)} />
      )}

      {fileDialogRequest && (
        <FileActionDialog
          request={fileDialogRequest}
          onClose={() => setFileDialogRequest(null)}
          onConfirm={handleFileDialogConfirm}
        />
      )}

      {pendingClosePath && pendingCloseDocument && (
        <UnsavedChangesDialog
          name={pendingCloseDocument.name}
          onCancel={() => setPendingClosePath(null)}
          onDiscard={() => {
            const filePath = pendingClosePath;
            setPendingClosePath(null);
            if (!filePath) {
              return;
            }
            clearDraftTimer(filePath);
            void window.markdownReader
              .deleteDraft(filePath)
              .catch((error) => {
                pushToast(
                  tMessage('toast.draftDeleteFailed', {
                    error: errorMessage(error),
                  }),
                  'error',
                );
              })
              .finally(() => {
                closeTabNow(filePath);
              });
          }}
          onSave={async () => {
            const filePath = pendingClosePath;
            if (!filePath) {
              return false;
            }
            const saved = await saveDocumentNow(filePath);
            setPendingClosePath(null);
            if (saved) {
              closeTabNow(filePath);
            }
            return saved;
          }}
        />
      )}

      <Toasts toasts={toasts} onDismiss={dismissToast} />

      {dragActive && (
        <div className="drop-overlay" aria-hidden="true">
          <div className="drop-card">
            <span className="drop-icon">
              <FolderOpen size={28} strokeWidth={1.7} />
            </span>
            <strong>{t('drop.title')}</strong>
            <span>{t('drop.subtitle')}</span>
          </div>
        </div>
      )}
      </div>
    </LanguageProvider>
  );
}
