'use client';

import { useCallback, useState } from 'react';
import type { ToastState, ToastType } from '@/components/Toast';

/**
 * Shared toast state for CRM pages.
 * Usage: const { toast, showToast, clearToast } = useToast();
 *        showToast('Saved.', 'success');  showToast('Missing email.', 'error');
 */
export function useToast() {
  const [toast, setToast] = useState<ToastState>(null);

  const showToast = useCallback((message: string, type: ToastType = 'info') => {
    setToast({ message, type });
  }, []);

  const clearToast = useCallback(() => setToast(null), []);

  return { toast, showToast, clearToast, setToast };
}
