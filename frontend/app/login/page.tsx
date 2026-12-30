'use client';

import { FormEvent, useState } from 'react';
import { useRouter } from 'next/navigation';
import { LockKeyhole, ShieldCheck } from 'lucide-react';

export default function LoginPage() {
  const router = useRouter(); const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
 async function submit(event: FormEvent) {
  event.preventDefault();
  setBusy(true);
  setError('');

  try {
    const response = await fetch('/api/auth/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ email, password }),
    });

    const result = await response.json();

    if (!response.ok || result?.ok === false) {
      const message =
        typeof result?.error === 'string'
          ? result.error
          : result?.error?.message;

      throw new Error(message || 'Sign-in failed.');
    }

    router.replace('/admin');
    router.refresh();
  } catch (err) {
    setError(
      err instanceof Error ? err.message : 'Sign-in failed.'
    );
  } finally {
    setBusy(false);
  }
}
  return <main className="min-h-screen bg-[#f6f8f7] px-5 py-8 sm:px-8"><div className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-6xl items-center justify-center"><div className="crm-login-card grid w-[calc(100vw-2.5rem)] min-w-0 max-w-5xl grid-cols-1 overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xl lg:grid-cols-[1.05fr_.95fr]"><section className="hidden bg-[#1B4E2C] p-10 text-white lg:flex lg:flex-col lg:justify-between"><div><div className="flex items-center gap-3"><div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#41B349] font-bold">TS</div><span className="text-lg font-bold">Tech Solutionor</span></div><p className="mt-20 text-sm font-semibold uppercase tracking-[.2em] text-emerald-200">Partnership CRM</p><h1 className="mt-4 max-w-md text-5xl font-bold leading-tight">A clearer view of every partnership.</h1><p className="mt-5 max-w-md text-base leading-7 text-emerald-50/80">An independent workspace for partnership operations, account governance, and the agent network.</p></div><div className="flex items-center gap-2 text-sm text-emerald-100"><ShieldCheck className="h-5 w-5" /> Protected administrative access</div></section><section className="w-full min-w-0 max-w-full p-7 sm:p-12"><div className="mx-auto w-full min-w-0 max-w-md"><div className="mb-10 lg:hidden"><div className="flex items-center gap-3"><div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1B4E2C] font-bold text-white">TS</div><span className="min-w-0 break-words text-sm font-bold leading-5 text-slate-900 sm:text-base">Tech Solutionor Partnership CRM</span></div></div><p className="text-xs font-bold uppercase tracking-[.18em] text-[#2E8234]">Super Admin access</p><h2 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">Welcome back</h2><p className="mt-2 text-sm leading-6 text-slate-500">Sign in with your dedicated Partnership CRM administrator account.</p><form onSubmit={submit} className="mt-8 space-y-5"><label className="block text-sm font-semibold text-slate-700">Email address<input className="focus-ring mt-2 w-full rounded-xl border border-slate-200 px-4 py-3 outline-none focus:border-[#41B349]" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></label><label className="block text-sm font-semibold text-slate-700">Password<input className="focus-ring mt-2 w-full rounded-xl border border-slate-200 px-4 py-3 outline-none focus:border-[#41B349]" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>{error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}<button disabled={busy} className="focus-ring flex w-full items-center justify-center gap-2 rounded-xl bg-[#1B4E2C] px-5 py-3.5 font-bold text-white transition hover:bg-[#143a21] disabled:cursor-wait disabled:opacity-60"><LockKeyhole className="h-4 w-4" />{busy ? 'Signing in...' : 'Sign in securely'}</button></form><p className="mt-6 text-xs leading-5 text-slate-400">MFA is required before production rollout. Local foundation accounts are provisioned explicitly by an administrator.</p></div></section></div></div></main>;
}
