import {
  BookOpen,
  FileText,
  ListTree,
  PanelLeft,
  Settings,
  SquarePen,
} from 'lucide-react';
import type {
  DocumentPayload,
  DocumentSaveState,
  DocumentViewMode,
  Settings as ReaderSettings,
} from '../types';
import { useI18n } from '../lib/i18n-react';

interface ToolbarProps {
  activeDocument: DocumentPayload | null;
  settings: ReaderSettings;
  platform: string;
  viewMode: DocumentViewMode;
  saveState: DocumentSaveState;
  onToggleSidebar: () => void;
  onToggleToc: () => void;
  onOpenSettings: () => void;
  onToggleViewMode: () => void;
  settingsActive?: boolean;
}

export function Toolbar({
  activeDocument,
  settings,
  platform,
  viewMode,
  saveState,
  onToggleSidebar,
  onToggleToc,
  onOpenSettings,
  onToggleViewMode,
  settingsActive = false,
}: ToolbarProps) {
  const modifier = platform === 'darwin' ? '⌘' : 'Ctrl+';
  const { t } = useI18n();
  const brand = t('brand.name');
  const saveStateLabel =
    saveState === 'saving'
      ? t('editor.saving')
      : saveState === 'dirty'
        ? t('editor.dirty')
        : saveState === 'error'
          ? t('editor.saveError')
          : t('editor.saved');
  const tocUnavailable = Boolean(activeDocument) && viewMode === 'edit';

  return (
    <header className="toolbar">
      <div className="toolbar-start">
        <button
          type="button"
          className="icon-button"
          onClick={onToggleSidebar}
          title={t('toolbar.toggleSidebarTitle', { shortcut: `${modifier}B` })}
          aria-label={t('toolbar.toggleSidebar')}
          aria-pressed={settings.sidebarOpen}
        >
          <PanelLeft size={19} strokeWidth={1.8} />
        </button>
      </div>

      <div className="toolbar-title" title={activeDocument?.path ?? brand}>
        {activeDocument ? (
          <>
            <FileText size={15} strokeWidth={1.8} />
            <span>{activeDocument.name}</span>
          </>
        ) : (
          <span className="toolbar-brand">{brand}</span>
        )}
      </div>

      <div className="toolbar-end">
        {activeDocument && (
          <>
            <span
              className={`toolbar-save-status is-${saveState}`}
              aria-live="polite"
            >
              {saveStateLabel}
            </span>
            <button
              type="button"
              className="icon-button"
              onClick={onToggleViewMode}
              title={
                viewMode === 'edit'
                  ? t('toolbar.switchToReading')
                  : t('toolbar.switchToEditing')
              }
              aria-label={
                viewMode === 'edit'
                  ? t('toolbar.switchToReading')
                  : t('toolbar.switchToEditing')
              }
            >
              {viewMode === 'edit' ? (
                <BookOpen size={19} strokeWidth={1.8} />
              ) : (
                <SquarePen size={19} strokeWidth={1.8} />
              )}
            </button>
          </>
        )}
        <button
          type="button"
          className={`icon-button ${settings.tocOpen ? 'is-active' : ''}`}
          onClick={onToggleToc}
          disabled={!activeDocument || tocUnavailable}
          title={
            tocUnavailable
              ? t('toolbar.toggleContentsUnavailable')
              : t('toolbar.toggleContentsTitle', { shortcut: `${modifier}⇧L` })
          }
          aria-label={t('toolbar.toggleContents')}
          aria-pressed={settings.tocOpen}
        >
          <ListTree size={19} strokeWidth={1.8} />
        </button>
        <button
          type="button"
          className={`icon-button ${settingsActive ? 'is-active' : ''}`}
          onClick={onOpenSettings}
          title={t('toolbar.settingsTitle', { shortcut: `${modifier},` })}
          aria-label={t('toolbar.settings')}
          aria-pressed={settingsActive}
        >
          <Settings size={19} strokeWidth={1.8} />
        </button>
      </div>
    </header>
  );
}
