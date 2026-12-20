import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import type { AppInfo } from '../types';
import { useI18n } from '../lib/i18n-react';
import { Logo } from './Logo';

interface AboutDialogProps {
  appInfo: AppInfo;
  onClose: () => void;
}

export function AboutDialog({ appInfo, onClose }: AboutDialogProps) {
  const { t } = useI18n();
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeButtonRef.current?.focus();
  }, []);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  return (
    <div
      className="dialog-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <section
        className="about-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="about-dialog-title"
      >
        <div className="about-head">
          <div className="about-identity">
            <span className="about-mark">
              <Logo size={44} />
            </span>
            <div>
              <span className="about-eyebrow">LOCAL · MARKDOWN</span>
              <h2 id="about-dialog-title">
                {t('about.title', { name: t('brand.name') })}
              </h2>
              <p className="about-version">
                {t('about.version', { version: appInfo.version })}
              </p>
            </div>
          </div>
          <button
            type="button"
            ref={closeButtonRef}
            className="icon-button"
            onClick={onClose}
            aria-label={t('common.closeDialog')}
            title={t('common.close')}
          >
            <X size={18} strokeWidth={1.8} />
          </button>
        </div>

        <dl className="about-details">
          <div>
            <dt>{t('about.developer')}</dt>
            <dd>{t('about.developerName')}</dd>
          </div>
        </dl>

        <div className="about-runtime">
          <span>{t('about.runtime')}</span>
          <dl>
            <div>
              <dt>Electron</dt>
              <dd>{appInfo.electron}</dd>
            </div>
            <div>
              <dt>Chromium</dt>
              <dd>{appInfo.chrome}</dd>
            </div>
            <div>
              <dt>Node.js</dt>
              <dd>{appInfo.node}</dd>
            </div>
            <div>
              <dt>SQLite</dt>
              <dd>{appInfo.sqlite ?? '—'}</dd>
            </div>
          </dl>
        </div>

        <div className="about-actions">
          <button type="button" className="primary-button" onClick={onClose}>
            {t('common.close')}
          </button>
        </div>
      </section>
    </div>
  );
}
