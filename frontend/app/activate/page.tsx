'use client';

import { Suspense, useState, type FormEvent } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { LockKeyhole, ShieldCheck } from 'lucide-react';
import Toast, { type ToastState } from '@/components/Toast';

function ActivateForm() {
  const params = useSearchParams();
  const token = params.get('token') || '';
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [toast, setToast] = useState<ToastState>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  function fail(message: string) {
    setError(message);
    setToast({ message, type: 'error' });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    setToast(null);
    if (!/^[a-f\d]{64}$/i.test(token)) { fail('This activation link is invalid. Request a new invitation from your administrator.'); return; }
    if (password.length < 12) { fail('Password must be at least 12 characters.'); return; }
    if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)) {
      fail('Password must include uppercase, lowercase, and a number.');
      return;
    }
    if (password !== confirmPassword) { fail('Passwords do not match.'); return; }
    setBusy(true);
    try {
      const response = await fetch('/api/auth/activate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, password }), credentials: 'include' });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error?.message || result.error || 'Activation failed. The link may be expired or already used.');
      setDone(true);
      setToast({ message: 'Account activated successfully.', type: 'success' });
    } catch (err) {
      fail(err instanceof Error ? err.message : 'Activation failed.');
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return <main className="min-h-screen bg-[#f6f8f7] px-5 py-8 sm:px-8"><Toast message={toast?.message} type={toast?.type} onClose={() => setToast(null)} /><div className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-md items-center"><div className="w-full rounded-3xl border border-slate-200 bg-white p-8 shadow-xl"><div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#41B349] text-white"><ShieldCheck className="h-5 w-5" /></div><h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-950">Account activated</h1><p className="mt-2 text-sm leading-6 text-slate-500">Your password is set. Sign in with your email and the password you just created.</p><div className="mt-6 grid gap-3"><Link href="/agent/login" className="focus-ring flex w-full items-center justify-center gap-2 rounded-xl bg-[#1B4E2C] px-5 py-3.5 font-bold text-white hover:bg-[#143a21]">Agent sign in</Link><Link href="/sub-agent/login" className="focus-ring flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 px-5 py-3.5 font-bold text-slate-800 hover:border-[#41B349]">Sub-Agent sign in</Link></div></div></div></main>;
  }
  return <main className="min-h-screen bg-[#f6f8f7] px-5 py-8 sm:px-8"><Toast message={toast?.message} type={toast?.type} onClose={() => setToast(null)} /><div className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-md items-center"><div className="w-full rounded-3xl border border-slate-200 bg-white p-8 shadow-xl"><div className="mb-8"><div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1B4E2C] font-bold text-white">TS</div><p className="mt-6 text-xs font-bold uppercase tracking-[.18em] text-[#2E8234]">Secure activation</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">Set your password</h1><p className="mt-2 text-sm leading-6 text-slate-500">Use at least 12 characters with uppercase, lowercase, and a number. This link works once and expires.</p></div><form onSubmit={submit} noValidate className="space-y-5"><label className="block text-sm font-semibold text-slate-700">New password<input className="focus-ring mt-2 w-full rounded-xl border border-slate-200 px-4 py-3 outline-none focus:border-[#41B349]" type="password" autoComplete="new-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label><label className="block text-sm font-semibold text-slate-700">Confirm password<input className="focus-ring mt-2 w-full rounded-xl border border-slate-200 px-4 py-3 outline-none focus:border-[#41B349]" type="password" autoComplete="new-password" required value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} /></label>{error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}<button disabled={busy} className="focus-ring flex w-full items-center justify-center gap-2 rounded-xl bg-[#1B4E2C] px-5 py-3.5 font-bold text-white transition hover:bg-[#143a21] disabled:cursor-wait disabled:opacity-60"><LockKeyhole className="h-4 w-4" />{busy ? 'Activating...' : 'Set password and activate'}</button></form><p className="mt-6 text-xs leading-5 text-slate-400">If the link has expired, ask your administrator to revoke and resend the invitation.</p></div></div></main>;
}

export default function ActivatePage() {
  return <Suspense fallback={<main className="min-h-screen bg-[#f6f8f7] px-5 py-8"><p className="text-center text-sm text-slate-500">Loading secure activation...</p></main>}><ActivateForm /></Suspense>;
}
