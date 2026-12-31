'use client';

import { useEffect } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

export type ToastType = 'success' | 'error' | 'info';

export type ToastState = { message: string; type: ToastType } | null;

const STYLES: Record<ToastType, { bg: string; Icon: typeof CheckCircle2 }> = {
  success: { bg: '#1B4E2C', Icon: CheckCircle2 },
  error: { bg: '#b91c1c', Icon: AlertCircle },
  info: { bg: '#20507C', Icon: Info },
};

/**
 * Floating toast notification used across the CRM.
 * Renders nothing when `message` is empty and auto-dismisses after `duration` ms.
 */
export default function Toast({
  message,
  type = 'success',
  duration = 5000,
  onClose,
}: {
  message?: string;
  type?: ToastType;
  duration?: number;
  onClose?: () => void;
}) {
  useEffect(() => {
    if (!message || !duration) return;
    const timer = setTimeout(() => onClose && onClose(), duration);
    return () => clearTimeout(timer);
  }, [message, type, duration, onClose]);

  if (!message) return null;
  const { bg, Icon } = STYLES[type] || STYLES.info;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed right-4 top-4 z-[100] flex max-w-sm items-start gap-3 rounded-xl px-4 py-3 text-sm font-semibold text-white shadow-xl"
      style={{ background: bg }}
    >
      <Icon size={18} className="mt-0.5 shrink-0" />
      <span className="leading-5">{message}</span>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Dismiss notification"
          className="ml-1 opacity-80 hover:opacity-100"
        >
          <X size={16} />
        </button>
      )}
    </div>
  );
}
