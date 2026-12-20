import { AlertTriangle, Check, Info, X } from 'lucide-react';
import type { ToastItem } from '../types';
import { useI18n } from '../lib/i18n-react';

interface ToastsProps {
  toasts: ToastItem[];
  onDismiss: (id: number) => void;
}

const toastIcons = {
  info: Info,
  success: Check,
  error: AlertTriangle,
};

export function Toasts({ toasts, onDismiss }: ToastsProps) {
  const { t } = useI18n();

  return (
    <div className="toast-region" aria-live="polite" aria-atomic="false">
      {toasts.map((toast) => {
        const Icon = toastIcons[toast.kind];
        return (
          <div className={`toast toast-${toast.kind}`} key={toast.id} role="status">
            <span className="toast-icon">
              <Icon size={16} strokeWidth={2} />
            </span>
            <span className="toast-message">{toast.message}</span>
            <button
              type="button"
              className="toast-close"
              onClick={() => onDismiss(toast.id)}
              aria-label={t('common.closeNotification')}
            >
              <X size={14} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
