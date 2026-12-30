'use client';

import { useEffect, useState } from 'react';
import { KeyRound, Monitor, Save, ShieldCheck } from 'lucide-react';
import type { PartnerSettings } from '../../shared/partner.js';
import { crmFetch } from '@/lib/crm-api';

export function PartnerSettings() {
  const [data, setData] = useState<PartnerSettings | null>(null); const [name, setName] = useState(''); const [notice, setNotice] = useState(''); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { crmFetch<PartnerSettings>('/settings').then((body) => { setData(body); setName(body.profile.name); }).catch((cause) => setError(cause instanceof Error ? cause.message : 'Settings could not be loaded.')); }, []);
  async function save(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setNotice(''); setError('');
    try { await crmFetch('/settings', { method: 'PATCH', body: JSON.stringify({ name }) }); setNotice('Profile updated.'); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Profile could not be saved.'); }
    finally { setBusy(false); }
  }
  async function revoke(id: string) {
    setNotice(''); setError('');
    try { await crmFetch(`/sessions/${id}`, { method: 'DELETE' }); setNotice('Session revoked.'); setData((current) => current ? { ...current, sessions: current.sessions.filter((session) => session.id !== id) } : current); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Session could not be revoked.'); }
  }
  return <div className="space-y-5"><div><p className="text-sm font-medium text-[#1B4E2C]">Account</p><h1 className="mt-1 text-2xl font-semibold tracking-tight">Settings</h1><p className="mt-1 text-sm text-slate-600">Your CRM profile and active sessions.</p></div>{notice && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{notice}</p>}{error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">{error}</p>}<div className="grid gap-4 xl:grid-cols-2"><form onSubmit={save} className="rounded-xl border border-slate-200 bg-white p-5"><div className="flex items-start gap-3"><span className="rounded-lg bg-emerald-50 p-2 text-[#1B4E2C]"><ShieldCheck size={18} aria-hidden="true" /></span><div><h2 className="font-semibold">Profile</h2><p className="text-sm text-slate-600">Update your display name. Email is managed by your administrator.</p></div></div><div className="mt-5 space-y-4"><label className="block text-sm font-medium">Display name<input value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" className="focus-ring mt-1.5 min-h-10 w-full rounded-lg border border-slate-300 px-3" /></label><label className="block text-sm font-medium">Email address<input value={data?.profile.email || ''} readOnly className="focus-ring mt-1.5 min-h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-slate-500" /></label><button disabled={busy} type="submit" className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#1B4E2C] px-4 text-sm font-semibold text-white disabled:opacity-60"><Save size={15} aria-hidden="true" />{busy ? 'Saving…' : 'Save profile'}</button></div></form><section className="rounded-xl border border-slate-200 bg-white p-5"><h2 className="font-semibold">Active sessions</h2><p className="mt-1 text-sm text-slate-600">Revoke other sessions if a device is no longer trusted.</p><div className="mt-4 divide-y divide-slate-100">{data?.sessions.length ? data.sessions.map((session) => <div key={session.id} className="flex flex-wrap items-center gap-3 py-3"><Monitor size={17} className="text-slate-500" aria-hidden="true" /><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{session.device}</p><p className="text-xs text-slate-500">Last used {session.lastUsedAt ? new Date(session.lastUsedAt).toLocaleString() : 'unknown'}{session.current ? ' · Current session' : ''}</p></div>{!session.current && <button type="button" onClick={() => void revoke(session.id)} className="focus-ring rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold hover:bg-slate-50">Revoke</button>}</div>) : <p className="py-6 text-sm text-slate-500">No active sessions found.</p>}</div></section></div><section className="rounded-xl border border-slate-200 bg-white p-5"><h2 className="font-semibold">Configuration</h2><div className="mt-4 grid gap-3 sm:grid-cols-2"><div><p className="text-xs uppercase tracking-wide text-slate-500">Invitation transport</p><p className="mt-1 text-sm">{data?.configuration.invitationMode || 'Loading…'}</p></div><div><p className="text-xs uppercase tracking-wide text-slate-500">Password policy</p><p className="mt-1 text-sm">{data?.configuration.passwordChangesRequireCurrentPassword ? 'Current password required for changes' : 'Standard policy'}</p></div></div></section></div>;
}


export function CrmSettings() { return <PartnerSettings />; }
