import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { X } from 'lucide-react';
import type { FileDialogRequest } from '../types';
import type { TranslationKey } from '../lib/i18n';
import { useI18n } from '../lib/i18n-react';

interface FileActionDialogProps {
  request: FileDialogRequest;
  onClose: () => void;
  onConfirm: (value: string) => Promise<void>;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function initialInputValue(
  request: FileDialogRequest,
  t: (key: TranslationKey) => string,
): string {
  switch (request.action) {
    case 'create-file':
      return t('dialog.untitledFile');
    case 'create-folder':
      return t('dialog.newFolder');
    case 'rename':
      return request.entry.name;
    case 'delete':
    case 'remove-folder':
      return '';
  }
}

export function FileActionDialog({ request, onClose, onConfirm }: FileActionDialogProps) {
  const { t } = useI18n();
  const [value, setValue] = useState(() => initialInputValue(request, t));
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const cancelButtonRef = useRef<HTMLButtonElement>(null);

  const isConfirmOnly = request.action === 'delete' || request.action === 'remove-folder';
  const isRename = request.action === 'rename';
  const isFileTarget =
    request.action === 'create-file' || (isRename && request.entry.type === 'file');

  let title: string;
  let description: string;
  let inputLabel = t('dialog.name');
  let confirmLabel = t('dialog.ok');

  switch (request.action) {
    case 'create-file':
      title = t('dialog.createFileTitle');
      description = t('dialog.createFileDesc', { parent: request.parentName });
      inputLabel = t('dialog.fileName');
      confirmLabel = t('dialog.create');
      break;
    case 'create-folder':
      title = t('dialog.createFolderTitle');
      description = t('dialog.createFolderDesc', { parent: request.parentName });
      inputLabel = t('dialog.folderName');
      confirmLabel = t('dialog.create');
      break;
    case 'rename':
      title =
        request.entry.type === 'directory'
          ? t('dialog.renameFolderTitle')
          : t('dialog.renameFileTitle');
      description =
        request.entry.type === 'directory'
          ? t('dialog.renameFolderDesc', { name: request.entry.name })
          : t('dialog.renameFileDesc', { name: request.entry.name });
      inputLabel = t('dialog.newName');
      confirmLabel = t('dialog.rename');
      break;
    case 'delete':
      title =
        request.entry.type === 'directory'
          ? t('dialog.deleteFolderTitle')
          : t('dialog.deleteFileTitle');
      description =
        request.entry.type === 'directory'
          ? t('dialog.deleteFolderDesc', { name: request.entry.name })
          : t('dialog.deleteFileDesc', { name: request.entry.name });
      confirmLabel = t('dialog.moveToTrash');
      break;
    case 'remove-folder':
      title = t('dialog.removeFolderTitle');
      description = t('dialog.removeFolderDesc', { name: request.folderName });
      confirmLabel = t('dialog.removeFolder');
      break;
  }

  useEffect(() => {
    if (isConfirmOnly) {
      cancelButtonRef.current?.focus();
      return;
    }
    const input = inputRef.current;
    if (!input) {
      return;
    }
    input.focus();
    if (isFileTarget) {
      const dotIndex = input.value.lastIndexOf('.');
      input.setSelectionRange(0, dotIndex > 0 ? dotIndex : input.value.length);
    } else {
      input.select();
    }
  }, [isConfirmOnly, isFileTarget]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !submitting) {
        event.preventDefault();
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, submitting]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) {
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await onConfirm(value);
      onClose();
    } catch (submitError) {
      setError(errorMessage(submitError));
      setSubmitting(false);
    }
  }

  return (
    <div
      className="dialog-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !submitting) {
          onClose();
        }
      }}
    >
      <form
        className="action-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="file-action-title"
        onSubmit={(event) => void handleSubmit(event)}
      >
        <div className="action-dialog-header">
          <h2 id="file-action-title">{title}</h2>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            disabled={submitting}
            aria-label={t('common.closeDialog')}
            title={t('common.close')}
          >
            <X size={18} strokeWidth={1.8} />
          </button>
        </div>

        <p className="action-dialog-description">{description}</p>

        {!isConfirmOnly && (
          <div className="action-dialog-field">
            <label htmlFor="file-action-input">{inputLabel}</label>
            <input
              id="file-action-input"
              ref={inputRef}
              className="action-dialog-input"
              type="text"
              value={value}
              onChange={(event) => setValue(event.target.value)}
              disabled={submitting}
              maxLength={200}
              spellCheck={false}
              autoComplete="off"
            />
          </div>
        )}

        {error && (
          <p className="dialog-error" role="alert">
            {error}
          </p>
        )}

        <div className="action-dialog-actions">
          <button
            type="button"
            ref={cancelButtonRef}
            className="secondary-button"
            onClick={onClose}
            disabled={submitting}
          >
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            className={`${isConfirmOnly ? 'danger-button' : 'primary-button'} dialog-confirm`}
            disabled={submitting}
          >
            {submitting ? t('common.working') : confirmLabel}
          </button>
        </div>
      </form>
    </div>
  );
}
