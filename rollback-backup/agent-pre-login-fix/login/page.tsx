'use client';

import { FormEvent, useState } from 'react';
import { useRouter } from 'next/navigation';
import { LockKeyhole, ShieldCheck } from 'lucide-react';

export default function AgentLoginPage() {
  const router = useRouter(); const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const response = await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }), credentials: 'include' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error?.message || result.error || 'Sign-in failed.');
      router.replace('/agent'); router.refresh();
    } catch (err) { setError(err instanceof Error ? err.message : 'Sign-in failed.'); }
    finally { setBusy(false); }
  }
  return <main className="min-h-screen bg-[#f6f8f7] px-5 py-8 sm:px-8"><div className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-md items-center"><div className="w-full rounded-3xl border border-slate-200 bg-white p-8 shadow-xl"><div className="mb-8"><div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1B4E2C] font-bold text-white">TS</div><p className="mt-6 text-xs font-bold uppercase tracking-[.18em] text-[#2E8234]">Agent access</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">Agent workspace</h1><p className="mt-2 text-sm leading-6 text-slate-500">Sign in with your partnership agent account.</p></div><form onSubmit={submit} className="space-y-5"><label className="block text-sm font-semibold text-slate-700">Email address<input className="focus-ring mt-2 w-full rounded-xl border border-slate-200 px-4 py-3 outline-none focus:border-[#41B349]" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></label><label className="block text-sm font-semibold text-slate-700">Password<input className="focus-ring mt-2 w-full rounded-xl border border-slate-200 px-4 py-3 outline-none focus:border-[#41B349]" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>{error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}<button disabled={busy} className="focus-ring flex w-full items-center justify-center gap-2 rounded-xl bg-[#1B4E2C] px-5 py-3.5 font-bold text-white transition hover:bg-[#143a21] disabled:cursor-wait disabled:opacity-60"><LockKeyhole className="h-4 w-4" />{busy ? 'Signing in...' : 'Sign in securely'}</button></form><p className="mt-6 text-xs leading-5 text-slate-400">Agent accounts are activated only through a manual invitation.</p></div></div></main>;
}
