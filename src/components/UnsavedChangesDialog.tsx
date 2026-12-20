import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useI18n } from '../lib/i18n-react';

interface UnsavedChangesDialogProps {
  name: string;
  onCancel: () => void;
  onDiscard: () => void;
  onSave: () => Promise<boolean>;
}

export function UnsavedChangesDialog({
  name,
  onCancel,
  onDiscard,
  onSave,
}: UnsavedChangesDialogProps) {
  const { t } = useI18n();
  const [saving, setSaving] = useState(false);
  const saveButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    saveButtonRef.current?.focus();
  }, []);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !saving) {
        event.preventDefault();
        onCancel();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onCancel, saving]);

  async function handleSave() {
    if (saving) {
      return;
    }
    setSaving(true);
    const saved = await onSave();
    if (!saved) {
      setSaving(false);
    }
  }

  return (
    <div
      className="dialog-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) {
          onCancel();
        }
      }}
    >
      <div
        className="action-dialog unsaved-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="unsaved-dialog-title"
      >
        <div className="action-dialog-header">
          <h2 id="unsaved-dialog-title">{t('dialog.unsavedTitle')}</h2>
          <button
            type="button"
            className="icon-button"
            onClick={onCancel}
            disabled={saving}
            aria-label={t('common.closeDialog')}
            title={t('common.close')}
          >
            <X size={18} strokeWidth={1.8} />
          </button>
        </div>

        <p className="action-dialog-description">
          {t('dialog.unsavedDesc', { name })}
        </p>

        <div className="action-dialog-actions">
          <button
            type="button"
            className="secondary-button"
            onClick={onCancel}
            disabled={saving}
          >
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="danger-button"
            onClick={onDiscard}
            disabled={saving}
          >
            {t('dialog.unsavedDiscard')}
          </button>
          <button
            type="button"
            ref={saveButtonRef}
            className="primary-button"
            onClick={() => void handleSave()}
            disabled={saving}
          >
            {saving ? t('common.working') : t('dialog.unsavedSaveClose')}
          </button>
        </div>
      </div>
    </div>
  );
}
