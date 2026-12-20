import { useEffect, useRef } from 'react';
import { FileText, Settings, X } from 'lucide-react';
import type { DocumentPayload, DocumentSaveState } from '../types';
import { useI18n } from '../lib/i18n-react';

interface DocumentTabsProps {
  documents: DocumentPayload[];
  activePath: string | null;
  saveStates: Record<string, DocumentSaveState>;
  onActivate: (filePath: string) => void;
  onClose: (filePath: string) => void;
  settingsTabOpen: boolean;
  settingsTabActive: boolean;
  onActivateSettings: () => void;
  onCloseSettings: () => void;
}

export function DocumentTabs({
  documents,
  activePath,
  saveStates,
  onActivate,
  onClose,
  settingsTabOpen,
  settingsTabActive,
  onActivateSettings,
  onCloseSettings,
}: DocumentTabsProps) {
  const { t } = useI18n();
  const activeTabRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    activeTabRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [activePath, documents.length, settingsTabOpen, settingsTabActive]);

  return (
    <div className="document-tabs" role="tablist" aria-label={t('tabs.aria')}>
      <div className="document-tabs-scroll">
        {documents.map((document) => {
          const isActive = !settingsTabActive && document.path === activePath;
          const saveState = saveStates[document.path] ?? 'saved';
          const saveLabel =
            saveState === 'error'
              ? t('editor.saveError')
              : saveState === 'saving'
                ? t('editor.saving')
                : saveState === 'dirty'
                  ? t('editor.dirty')
                  : '';
          return (
            <div
              key={document.path}
              ref={isActive ? activeTabRef : undefined}
              className={`document-tab ${isActive ? 'is-active' : ''}`}
            >
              <button
                type="button"
                role="tab"
                aria-selected={isActive}
                className="document-tab-main"
                title={document.path}
                onClick={() => onActivate(document.path)}
                onAuxClick={(event) => {
                  if (event.button === 1) {
                    event.preventDefault();
                    onClose(document.path);
                  }
                }}
              >
                <FileText size={14} strokeWidth={1.8} />
                <span>{document.name}</span>
                {saveLabel && (
                  <span
                    className={`document-tab-save-dot is-${saveState}`}
                    title={saveLabel}
                    aria-label={saveLabel}
                  />
                )}
              </button>
              <button
                type="button"
                className="document-tab-close"
                title={t('tabs.close', { name: document.name })}
                aria-label={t('tabs.close', { name: document.name })}
                onClick={() => onClose(document.path)}
              >
                <X size={13} strokeWidth={2} />
              </button>
            </div>
          );
        })}
        {settingsTabOpen && (
          <div
            ref={settingsTabActive ? activeTabRef : undefined}
            className={`document-tab document-tab-settings ${settingsTabActive ? 'is-active' : ''}`}
          >
            <button
              type="button"
              role="tab"
              aria-selected={settingsTabActive}
              className="document-tab-main"
              title={t('tabs.settings')}
              onClick={onActivateSettings}
              onAuxClick={(event) => {
                if (event.button === 1) {
                  event.preventDefault();
                  onCloseSettings();
                }
              }}
            >
              <Settings size={14} strokeWidth={1.8} />
              <span>{t('tabs.settings')}</span>
            </button>
            <button
              type="button"
              className="document-tab-close"
              title={t('tabs.closeSettings')}
              aria-label={t('tabs.closeSettings')}
              onClick={onCloseSettings}
            >
              <X size={13} strokeWidth={2} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
