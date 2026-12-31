'use client';

import { useCallback, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import type { ToastState } from '@/components/Toast';

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateLogin(email: string, password: string): string | null {
  const clean = email.trim();
  if (!clean) return 'Please enter your email address.';
  if (!EMAIL_RE.test(clean)) return 'Please enter a valid email address.';
  if (!password) return 'Please enter your password.';
  if (password.length < 8) return 'Password must be at least 8 characters.';
  return null;
}

export function useLoginSubmit(redirectTo: string) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [toast, setToast] = useState<ToastState>(null);
  const [busy, setBusy] = useState(false);

  const submit = useCallback(
    async (event: FormEvent) => {
      event.preventDefault();
      setError('');
      setToast(null);

      const validationError = validateLogin(email, password);
      if (validationError) {
        setError(validationError);
        setToast({ message: validationError, type: 'error' });
        return;
      }

      setBusy(true);
      try {
        const response = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: email.trim(), password }),
          credentials: 'include',
        });
        const result = await response.json().catch(() => ({}));

        if (!response.ok || result?.ok === false) {
          const serverMessage =
            typeof result?.error === 'string' ? result.error : result?.error?.message;
          let text = serverMessage || 'Sign-in failed.';
          if (response.status === 401) {
            text = 'Invalid email or password. Please check your credentials and try again.';
          } else if (response.status === 429) {
            const wait = result?.retryAfter ? ` Try again in ${result.retryAfter} seconds.` : ' Please try again later.';
            text = 'Too many failed login attempts.' + wait;
          } else if (response.status === 403) {
            text = serverMessage || 'Your account is not active yet. Please contact your administrator.';
          }
          setError(text);
          setToast({ message: text, type: 'error' });
          return;
        }

        setToast({ message: 'Signed in successfully.', type: 'success' });
        router.replace(redirectTo);
        router.refresh();
      } catch {
        const text = 'Connection error. Please check your network and try again.';
        setError(text);
        setToast({ message: text, type: 'error' });
      } finally {
        setBusy(false);
      }
    },
    [email, password, redirectTo, router],
  );

  return { email, setEmail, password, setPassword, error, toast, setToast, busy, submit };
}
