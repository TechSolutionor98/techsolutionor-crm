'use client';

import { useCallback, useEffect, useState } from 'react';
import { FileText, RefreshCw } from 'lucide-react';
import type { PartnerOverview } from '../../shared/partner.js';
import { partnerFetch } from '@/lib/partner-api';
import Toast from './Toast';
import { useToast } from '@/lib/use-toast';

const date = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

export function SubAgentOverview() {
  const [data, setData] = useState<PartnerOverview | null>(null); const [loading, setLoading] = useState(true); const { toast, showToast, clearToast } = useToast(); const [error, setError] = useState('');
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setData(await partnerFetch<PartnerOverview>('/overview')); }
    catch (cause) { const m = cause instanceof Error ? cause.message : 'Dashboard data could not be loaded.'; setError(m); showToast(m, 'error'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  if (loading && !data) return <div className="space-y-6" aria-busy="true"><Toast message={toast?.message} type={toast?.type} onClose={clearToast} /><div className="h-9 w-64 animate-pulse rounded bg-slate-200" /><div className="h-28 animate-pulse rounded-xl bg-white ring-1 ring-slate-200" /><div className="h-64 animate-pulse rounded-xl bg-white ring-1 ring-slate-200" /></div>;
  if (error && !data) return <section className="rounded-xl border border-rose-200 bg-rose-50 p-6" role="alert"><h1 className="text-lg font-semibold text-rose-950">Dashboard unavailable</h1><p className="mt-1 text-sm text-rose-800">{error}</p><button type="button" onClick={() => void load()} className="focus-ring mt-4 inline-flex items-center gap-2 rounded-lg bg-[#1B4E2C] px-3 py-2 text-sm font-semibold text-white"><RefreshCw size={15} aria-hidden="true" />Retry</button></section>;
  if (!data) return null;
  return <div className="space-y-6"><div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-sm font-medium text-[#1B4E2C]">Sub-Agent workspace</p><h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">Dashboard</h1><p className="mt-1 text-sm text-slate-600">Your authorized partnership activity.</p></div><button type="button" onClick={() => void load()} className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"><RefreshCw size={15} aria-hidden="true" />Refresh</button></div><section className="rounded-xl border border-slate-200 bg-white"><div className="flex items-center justify-between border-b border-slate-100 px-4 py-3"><div><h2 className="font-semibold text-slate-950">Assigned applications</h2><p className="text-xs text-slate-500">Latest linked applications</p></div><span className="text-sm font-semibold tabular-nums text-slate-700">{data.metrics.applications}</span></div>{data.recentApplications.length ? <ul className="divide-y divide-slate-100">{data.recentApplications.map((item) => <li key={item.id} className="flex items-center justify-between gap-3 px-4 py-3"><div className="min-w-0"><p className="truncate text-sm font-semibold text-slate-900">{item.applicantName}</p><p className="truncate text-xs text-slate-500">{item.reference} · {item.categoryLabel}</p></div><div className="shrink-0 text-right"><span className="inline-flex rounded-full bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-900">{item.statusLabel}</span><p className="mt-1 text-[11px] text-slate-500">{item.submittedAt ? date.format(new Date(item.submittedAt)) : 'Date unavailable'}</p></div></li>)}</ul> : <div className="px-4 py-10 text-center text-sm text-slate-500"><FileText className="mx-auto mb-2 text-slate-400" size={22} aria-hidden="true" />No assigned applications yet.</div>}</section></div>;
}

