'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Settings, ShieldCheck } from 'lucide-react';
import type { PartnerSettings } from '../../shared/partner.js';
import { partnerFetch } from '@/lib/partner-api';

/** My Account: real profile summary from /api/partner/settings. */
export function AccountView({ base }: { base: '/agent' | '/sub-agent' }) {
  const [data, setData] = useState<PartnerSettings | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    partnerFetch<PartnerSettings>('/settings')
      .then(setData)
      .catch((cause) => setError(cause instanceof Error ? cause.message : 'Account details could not be loaded.'));
  }, []);

  const profile = data?.profile;
  const rows: Array<[string, string]> = profile ? [
    ['Name', profile.name],
    ['Email', profile.email],
    ['Role', profile.role === 'sub_agent' ? 'Sub-Agent' : 'Agent'],
    ['Account reference', profile.accountReference || '—'],
    ['Active sessions', String(data.sessions.length)],
  ] : [];

  return <div className="space-y-5">
    <div>
      <p className="text-sm font-medium text-[#1B4E2C]">Account</p>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950">My Account</h1>
      <p className="mt-1 text-sm text-slate-600">Your account details and where to manage them.</p>
    </div>
    {error
      ? <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">{error}</p>
      : !data
        ? <div className="h-56 animate-pulse rounded-xl bg-white ring-1 ring-slate-200" aria-busy="true" />
        : <section className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-start gap-3">
              <span className="rounded-lg bg-emerald-50 p-2 text-[#1B4E2C]"><ShieldCheck size={18} aria-hidden="true" /></span>
              <div><h2 className="font-semibold text-slate-950">Account summary</h2><p className="text-sm text-slate-600">Email and role are managed by your administrator.</p></div>
            </div>
            <dl className="mt-5 grid gap-3 sm:grid-cols-2">
              {rows.map(([label, value]) => <div key={label} className="rounded-lg bg-slate-50 px-3 py-2.5">
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</dt>
                <dd className="mt-0.5 break-words font-medium text-slate-900">{value}</dd>
              </div>)}
            </dl>
            <Link href={`${base}/profile`} className="focus-ring mt-5 inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#1B4E2C] px-4 text-sm font-semibold text-white"><Settings size={15} aria-hidden="true" />Edit profile &amp; sessions</Link>
          </section>}
  </div>;
}
