import { useEffect, useRef, useState } from 'react';
import type { FormEvent, RefObject } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useI18n } from '../lib/i18n-react';

export type ThemeNameValidation =
  | { ok: true; name: string }
  | { ok: false; error: string };

export interface ThemeCompositionRow {
  label: string;
  value: string;
}

export function formatError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function useModalLifecycle(
  onClose: () => void,
  inputRef: RefObject<HTMLInputElement | null>,
  selectOnFocus: boolean,
  busyRef: RefObject<boolean>,
) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const previous =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const input = inputRef.current;
    input?.focus();
    if (input && selectOnFocus) {
      input.select();
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') {
        return;
      }
      if (busyRef.current) {
        return;
      }
      event.preventDefault();
      closeRef.current();
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (previous?.isConnected) {
        previous.focus();
      }
    };
  }, [busyRef, inputRef, selectOnFocus]);
}

interface SaveThemeModalProps {
  baseLabel: string;
  compositionRows: ThemeCompositionRow[];
  autoDescription: string;
  notes: string[];
  validateName: (rawName: string) => ThemeNameValidation;
  onSubmit: (name: string) => Promise<void>;
  onClose: () => void;
}

export function SaveThemeModal({
  baseLabel,
  compositionRows,
  autoDescription,
  notes,
  validateName,
  onSubmit,
  onClose,
}: SaveThemeModalProps) {
  const { t } = useI18n();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const busyRef = useRef(false);
  busyRef.current = busy;
  useModalLifecycle(onClose, inputRef, false, busyRef);

  function handleClose() {
    if (busyRef.current) {
      return;
    }
    onClose();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busyRef.current) {
      return;
    }
    const validation = validateName(name);
    if (!validation.ok) {
      setError(validation.error);
      inputRef.current?.focus();
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await onSubmit(validation.name);
    } catch (submissionError) {
      setError(formatError(submissionError));
      setBusy(false);
    }
  }

  return createPortal(
    <div
      className="settings-modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          handleClose();
        }
      }}
    >
      <section
        className="settings-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="theme-save-title"
        aria-describedby="theme-save-desc"
      >
        <button
          type="button"
          className="settings-modal-close icon-button"
          onClick={handleClose}
          disabled={busy}
          aria-label={t('common.closeDialog')}
          title={t('common.close')}
        >
          <X size={18} strokeWidth={1.8} />
        </button>
        <span className="settings-modal-eyebrow">{t('theme.saveEyebrow')}</span>
        <h2 className="settings-modal-title" id="theme-save-title">
          {t('theme.saveTitle')}
        </h2>
        <p className="settings-modal-desc" id="theme-save-desc">
          {t('theme.saveDesc')}
        </p>

        <form className="settings-modal-form" onSubmit={handleSubmit} noValidate>
          <label className="settings-field-label" htmlFor="theme-save-name">
            {t('theme.nameLabel')}
          </label>
          <input
            ref={inputRef}
            id="theme-save-name"
            className="settings-input"
            type="text"
            value={name}
            placeholder={t('theme.namePlaceholder')}
            autoComplete="off"
            spellCheck={false}
            aria-required="true"
            aria-invalid={error ? 'true' : undefined}
            aria-describedby={error ? 'theme-save-error' : undefined}
            disabled={busy}
            onChange={(event) => {
              setName(event.target.value);
              if (error) {
                setError(null);
              }
            }}
          />
          {error ? (
            <p className="settings-field-error" id="theme-save-error" role="alert">
              {error}
            </p>
          ) : null}

          <div className="settings-preview-block">
            <span className="settings-preview-label">
              {t('theme.autoDescriptionLabel')}
            </span>
            <p className="settings-auto-description">{autoDescription}</p>
          </div>

          <div className="settings-preview-block">
            <span className="settings-preview-label">
              {t('theme.saveCompositionLabel')}
            </span>
            <div className="settings-composition">
              <div className="settings-composition-row">
                <span className="settings-composition-label">
                  {t('theme.globalThemeLabel')}
                </span>
                <span className="settings-composition-value is-base">{baseLabel}</span>
              </div>
              {compositionRows.map((row, index) => (
                <div
                  className="settings-composition-row"
                  key={`${row.label}-${index}`}
                >
                  <span className="settings-composition-label">{row.label}</span>
                  <span className="settings-composition-value">{row.value}</span>
                </div>
              ))}
            </div>
          </div>

          {notes.length > 0 ? (
            <div className="settings-modal-note">
              {notes.map((line, index) => (
                <p key={index}>{line}</p>
              ))}
            </div>
          ) : null}

          <div className="settings-modal-actions">
            <button
              type="button"
              className="secondary-button settings-compact-button"
              data-action="cancel-save-theme"
              onClick={handleClose}
              disabled={busy}
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              className="primary-button settings-compact-button"
              data-action="confirm-save-theme"
              disabled={busy}
            >
              {busy ? t('common.working') : t('theme.saveSubmit')}
            </button>
          </div>
        </form>
      </section>
    </div>,
    document.body,
  );
}

interface RenameThemeModalProps {
  initialName: string;
  validateName: (rawName: string) => ThemeNameValidation;
  onSubmit: (name: string) => Promise<void>;
  onClose: () => void;
}

export function RenameThemeModal({
  initialName,
  validateName,
  onSubmit,
  onClose,
}: RenameThemeModalProps) {
  const { t } = useI18n();
  const [name, setName] = useState(initialName);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const busyRef = useRef(false);
  busyRef.current = busy;
  useModalLifecycle(onClose, inputRef, true, busyRef);

  function handleClose() {
    if (busyRef.current) {
      return;
    }
    onClose();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busyRef.current) {
      return;
    }
    const validation = validateName(name);
    if (!validation.ok) {
      setError(validation.error);
      inputRef.current?.focus();
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await onSubmit(validation.name);
    } catch (submissionError) {
      setError(formatError(submissionError));
      setBusy(false);
    }
  }

  return createPortal(
    <div
      className="settings-modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          handleClose();
        }
      }}
    >
      <section
        className="settings-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="theme-rename-title"
        aria-describedby="theme-rename-desc"
      >
        <button
          type="button"
          className="settings-modal-close icon-button"
          onClick={handleClose}
          disabled={busy}
          aria-label={t('common.closeDialog')}
          title={t('common.close')}
        >
          <X size={18} strokeWidth={1.8} />
        </button>
        <span className="settings-modal-eyebrow">{t('theme.renameEyebrow')}</span>
        <h2 className="settings-modal-title" id="theme-rename-title">
          {t('theme.renameTitle')}
        </h2>
        <p className="settings-modal-desc" id="theme-rename-desc">
          {t('theme.renameDesc')}
        </p>

        <form className="settings-modal-form" onSubmit={handleSubmit} noValidate>
          <label className="settings-field-label" htmlFor="theme-rename-name">
            {t('theme.nameLabel')}
          </label>
          <input
            ref={inputRef}
            id="theme-rename-name"
            className="settings-input"
            type="text"
            value={name}
            placeholder={t('theme.namePlaceholder')}
            autoComplete="off"
            spellCheck={false}
            aria-required="true"
            aria-invalid={error ? 'true' : undefined}
            aria-describedby={error ? 'theme-rename-error' : undefined}
            disabled={busy}
            onChange={(event) => {
              setName(event.target.value);
              if (error) {
                setError(null);
              }
            }}
          />
          {error ? (
            <p className="settings-field-error" id="theme-rename-error" role="alert">
              {error}
            </p>
          ) : null}

          <div className="settings-modal-actions">
            <button
              type="button"
              className="secondary-button settings-compact-button"
              data-action="cancel-rename-theme"
              onClick={handleClose}
              disabled={busy}
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              className="primary-button settings-compact-button"
              data-action="confirm-rename-theme"
              disabled={busy}
            >
              {busy ? t('common.working') : t('theme.renameSubmit')}
            </button>
          </div>
        </form>
      </section>
    </div>,
    document.body,
  );
}
