import { ListTree, X } from 'lucide-react';
import type { TocItem } from '../types';
import { useI18n } from '../lib/i18n-react';

interface TocPanelProps {
  toc: TocItem[];
  activeId: string | null;
  onClose: () => void;
}

export function TocPanel({ toc, activeId, onClose }: TocPanelProps) {
  const { t } = useI18n();

  function scrollToHeading(headingId: string) {
    const element = document.getElementById(headingId);
    if (element) {
      element.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  return (
    <aside className="toc-panel" aria-label={t('toc.aria')}>
      <div className="toc-header">
        <div className="toc-heading">
          <ListTree size={16} strokeWidth={1.8} />
          <span>{t('toc.title')}</span>
        </div>
        <button
          type="button"
          className="icon-button icon-button-small"
          onClick={onClose}
          aria-label={t('toc.close')}
          title={t('toc.close')}
        >
          <X size={16} />
        </button>
      </div>
      <div className="toc-scroll">
        {toc.length === 0 ? (
          <div className="toc-empty">
            <span>{t('toc.empty')}</span>
          </div>
        ) : (
          <nav className="toc-list">
            {toc.map((item) => (
              <button
                type="button"
                key={item.id}
                className={`toc-item toc-level-${item.level} ${activeId === item.id ? 'is-active' : ''}`}
                style={{ paddingLeft: 14 + (item.level - 1) * 12 }}
                onClick={() => scrollToHeading(item.id)}
                title={item.text}
              >
                <span>{item.text}</span>
              </button>
            ))}
          </nav>
        )}
      </div>
    </aside>
  );
}
