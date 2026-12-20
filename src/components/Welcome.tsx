import { ArrowRight, FileText, FolderOpen, ShieldCheck } from 'lucide-react';
import type { AppInfo, RecentFile } from '../types';
import { formatRelativeTime } from '../lib/format';
import { directoryOf } from '../lib/paths';
import { Logo } from './Logo';
import { useI18n } from '../lib/i18n-react';

interface WelcomeProps {
  recentFiles: RecentFile[];
  appInfo: AppInfo;
  onOpenFileDialog: () => void;
  onOpenFolderDialog: () => void;
  onOpenFile: (filePath: string) => void;
}

export function Welcome({
  recentFiles,
  appInfo,
  onOpenFileDialog,
  onOpenFolderDialog,
  onOpenFile,
}: WelcomeProps) {
  const modifier = appInfo.platform === 'darwin' ? '⌘' : 'Ctrl+';
  const recentItems = recentFiles.slice(0, 4);
  const { language, t } = useI18n();

  return (
    <main className="welcome">
      <div className="welcome-inner">
        <div className="welcome-eyebrow">
          <Logo size={28} />
          <span>LOCAL · FOCUSED · MARKDOWN</span>
        </div>

        <h1 className="welcome-title">
          {t('welcome.titleLine1')}
          <br />
          {t('welcome.titleLine2')}
        </h1>

        <p className="welcome-description">
          {t('welcome.description')}
        </p>

        <div className="welcome-actions">
          <button type="button" className="primary-button" onClick={onOpenFileDialog}>
            <FileText size={18} strokeWidth={1.9} />
            {t('welcome.openFile')}
          </button>
          <button type="button" className="secondary-button" onClick={onOpenFolderDialog}>
            <FolderOpen size={18} strokeWidth={1.9} />
            {t('welcome.openFolder')}
          </button>
        </div>

        <div className="welcome-drop-hint">
          <span>{t('welcome.dropHint')}</span>
          <span className="welcome-shortcuts">
            <kbd>{modifier}O</kbd> {t('welcome.shortcutOpenFile')}
            <kbd>{modifier}⇧O</kbd> {t('welcome.shortcutOpenFolder')}
          </span>
        </div>

        {recentItems.length > 0 && (
          <section className="welcome-recent" aria-label={t('welcome.recentAria')}>
            <div className="section-label">
              <span>{t('welcome.continueReading')}</span>
              <span className="section-label-line" />
            </div>
            <div className="recent-grid">
              {recentItems.map((recent) => (
                <button
                  type="button"
                  className="recent-card"
                  key={recent.path}
                  onClick={() => onOpenFile(recent.path)}
                  title={recent.path}
                >
                  <span className="recent-card-icon">
                    <FileText size={18} strokeWidth={1.8} />
                  </span>
                  <span className="recent-card-main">
                    <strong>{recent.name}</strong>
                    <small>{directoryOf(recent.path) || '.'}</small>
                    <small className="recent-card-time">
                      {formatRelativeTime(recent.lastOpenedAt, language)}
                    </small>
                  </span>
                  <ArrowRight className="recent-card-arrow" size={16} />
                </button>
              ))}
            </div>
          </section>
        )}

        <div className="welcome-footnote">
          <ShieldCheck size={14} strokeWidth={1.8} />
          <span>{t('welcome.footnote')}</span>
        </div>
      </div>
    </main>
  );
}
