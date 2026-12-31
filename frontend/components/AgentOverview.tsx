'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Activity, Clock3, FileText, RefreshCw, Users } from 'lucide-react';
import type { PartnerOverview } from '../../shared/partner.js';
import { partnerFetch } from '@/lib/partner-api';
import Toast from './Toast';
import { useToast } from '@/lib/use-toast';

const number = new Intl.NumberFormat();
const date = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

export function AgentOverview() {
  const [data, setData] = useState<PartnerOverview | null>(null);
  const [loading, setLoading] = useState(true); const { toast, showToast, clearToast } = useToast();
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setData(await partnerFetch<PartnerOverview>('/overview')); }
    catch (cause) { const m = cause instanceof Error ? cause.message : 'Dashboard data could not be loaded.'; setError(m); showToast(m, 'error'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  if (loading && !data) return <div className="space-y-6" aria-busy="true" aria-label="Loading dashboard"><Toast message={toast?.message} type={toast?.type} onClose={clearToast} /><div className="h-9 w-72 animate-pulse rounded bg-slate-200" /><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{Array.from({ length: 4 }, (_, index) => <div key={index} className="h-28 animate-pulse rounded-xl bg-white ring-1 ring-slate-200" />)}</div><div className="h-80 animate-pulse rounded-xl bg-white ring-1 ring-slate-200" /></div>;
  if (error && !data) return <section className="rounded-xl border border-rose-200 bg-rose-50 p-6" role="alert"><h1 className="text-lg font-semibold text-rose-950">Dashboard unavailable</h1><p className="mt-1 text-sm text-rose-800">{error}</p><button type="button" onClick={() => void load()} className="focus-ring mt-4 inline-flex items-center gap-2 rounded-lg bg-[#1B4E2C] px-3 py-2 text-sm font-semibold text-white hover:bg-[#153f24]"><RefreshCw size={15} aria-hidden="true" />Retry</button></section>;
  if (!data) return null;
  const m = data.metrics;
  const cards = [
    { key: 'subAgents', label: 'Sub-Agents', value: m.subAgents, icon: Users, href: '/agent/sub-agents' },
    { key: 'applications', label: 'Linked applications', value: m.applications, icon: FileText, href: '/agent/applications' },
    { key: 'pendingApplications', label: 'Pending review', value: m.pendingApplications, icon: Clock3, href: '/agent/applications?status=pending_review' },
    { key: 'recentActivity', label: 'Recent activity', value: m.recentActivity, icon: Activity, href: '/agent/activity' },
  ];
  return <div className="space-y-6">
    <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-sm font-medium text-[#1B4E2C]">Agent workspace</p><h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">Dashboard</h1><p className="mt-1 text-sm text-slate-600">Your authorized partnership activity.</p></div><button type="button" onClick={() => void load()} className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"><RefreshCw size={15} aria-hidden="true" />Refresh</button></div>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{cards.map((card) => <Link key={card.key} href={card.href} className="focus-ring rounded-xl border border-slate-200 bg-white p-5 hover:border-emerald-200"><div className="flex items-center justify-between"><p className="text-sm font-medium text-slate-600">{card.label}</p><card.icon size={18} className="text-[#1B4E2C]" aria-hidden="true" /></div><p className="mt-2 text-3xl font-bold tabular-nums text-slate-950">{number.format(card.value)}</p></Link>)}</div>
    <section className="grid gap-4 xl:grid-cols-2">
      <div className="rounded-xl border border-slate-200 bg-white"><div className="flex items-center justify-between border-b border-slate-100 px-4 py-3"><div><h2 className="font-semibold text-slate-950">Recent applications</h2><p className="text-xs text-slate-500">Latest linked applications</p></div><Link href="/agent/applications" className="focus-ring rounded px-2 py-1 text-sm font-semibold text-[#1B4E2C] hover:bg-emerald-50">View all</Link></div>
        {data.recentApplications.length ? <ul className="divide-y divide-slate-100">{data.recentApplications.map((item) => <li key={item.id} className="flex items-center justify-between gap-3 px-4 py-3"><div className="min-w-0"><p className="truncate text-sm font-semibold text-slate-900">{item.applicantName}</p><p className="truncate text-xs text-slate-500">{item.reference} · {item.categoryLabel}</p></div><div className="shrink-0 text-right"><span className="inline-flex rounded-full bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-900 ring-1 ring-inset ring-amber-200">{item.statusLabel}</span><p className="mt-1 text-[11px] text-slate-500">{item.submittedAt ? date.format(new Date(item.submittedAt)) : 'Date unavailable'}</p></div></li>)}</ul> : <div className="px-4 py-10 text-center text-sm text-slate-500">No linked applications yet.</div>}
      </div>
      <div className="rounded-xl border border-slate-200 bg-white"><div className="flex items-center justify-between border-b border-slate-100 px-4 py-3"><div><h2 className="font-semibold text-slate-950">Recent activity</h2><p className="text-xs text-slate-500">Latest audited actions</p></div><Link href="/agent/activity" className="focus-ring rounded px-2 py-1 text-sm font-semibold text-[#1B4E2C] hover:bg-emerald-50">View logs</Link></div>
        {data.recentActivity.length ? <ul className="divide-y divide-slate-100">{data.recentActivity.map((item) => <li key={item.id} className="flex items-start gap-3 px-4 py-3"><span className="mt-0.5 rounded-md bg-slate-100 p-1.5 text-slate-600"><Activity size={14} aria-hidden="true" /></span><div className="min-w-0 flex-1"><p className="break-words text-sm font-medium text-slate-900">{item.action.replaceAll('_', ' ')}</p><p className="truncate text-xs text-slate-500">{item.target}</p></div><time className="shrink-0 text-xs text-slate-500">{item.createdAt ? date.format(new Date(item.createdAt)) : '—'}</time></li>)}</ul> : <div className="px-4 py-10 text-center text-sm text-slate-500">No activity recorded yet.</div>}
      </div>
    </section>
    <div className="sr-only" aria-live="polite">{loading ? 'Refreshing dashboard data' : 'Dashboard data updated'}</div>
  </div>;
}

