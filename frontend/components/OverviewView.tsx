'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { BriefcaseBusiness, CalendarCheck2, Percent, RefreshCw, Target } from 'lucide-react';
import { crmFetch } from '@/lib/crm-api';
import { LEAD_STAGES, formatDate, formatRate, leadBusiness, stageLabel, type CrmOverviewPhase1 } from '@/lib/crm-phase1';
import Toast from './Toast';
import { useToast } from '@/lib/use-toast';

export function useCrmOverview() {
  const [data, setData] = useState<CrmOverviewPhase1 | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setData(await crmFetch<CrmOverviewPhase1>('/overview')); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Overview could not be loaded.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  return { data, loading, error, reload: load };
}

export function PipelineCounts({ data, base }: { data: CrmOverviewPhase1; base: string }) {
  const counts = new Map((data.pipeline ?? []).map((row) => [row.stage, row.count]));
  const extra = (data.pipeline ?? []).filter((row) => !LEAD_STAGES.some((stage) => stage.id === row.stage));
  return <section className="rounded-xl border border-slate-200 bg-white p-5">
    <div className="flex items-center justify-between gap-3">
      <div><h2 className="font-semibold text-slate-950">Lead Pipeline</h2><p className="text-xs text-slate-500">Leads in each of the 15 stages</p></div>
      <Link href={`${base}/pipeline`} className="focus-ring rounded px-2 py-1 text-sm font-semibold text-[#1B4E2C] hover:bg-emerald-50">Open board</Link>
    </div>
    <ul className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
      {LEAD_STAGES.map((stage) => <li key={stage.id} className="rounded-lg bg-slate-50 px-3 py-2.5">
        <p className="truncate text-xs font-medium text-slate-500" title={stage.label}>{stage.label}</p>
        <p className="mt-0.5 text-lg font-bold tabular-nums text-slate-950">{counts.get(stage.id) ?? 0}</p>
      </li>)}
      {extra.map((row) => <li key={row.stage} className="rounded-lg bg-amber-50 px-3 py-2.5">
        <p className="truncate text-xs font-medium text-amber-800">{row.label || stageLabel(row.stage)}</p>
        <p className="mt-0.5 text-lg font-bold tabular-nums text-slate-950">{row.count}</p>
      </li>)}
    </ul>
  </section>;
}

export function KpiCards({ data, base }: { data: CrmOverviewPhase1; base: string }) {
  const cards = [
    { label: 'Total Leads', value: data.leads?.total ?? 0, sub: data.leads?.converted != null ? `${data.leads.converted} converted` : undefined, icon: Target, href: `${base}/leads` },
    { label: 'Active Clients', value: data.clients?.active ?? 0, sub: data.clients?.total != null ? `${data.clients.total} total clients` : undefined, icon: BriefcaseBusiness, href: `${base}/clients` },
    { label: 'Conversion Rate', value: formatRate(data.leads?.conversionRate, 'percent'), sub: 'Leads converted to clients', icon: Percent, href: `${base}/leads` },
    { label: 'Tasks Due', value: data.tasks?.due ?? data.leads?.followUpsDue ?? 0, sub: data.tasks?.overdue != null ? `${data.tasks.overdue} overdue` : undefined, icon: CalendarCheck2, href: `${base}/today` },
  ];
  return <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
    {cards.map((card) => <Link key={card.label} href={card.href} className="focus-ring rounded-xl border border-slate-200 bg-white p-5 hover:border-emerald-200">
      <div className="flex items-center justify-between"><p className="text-sm font-medium text-slate-600">{card.label}</p><card.icon size={18} className="text-[#1B4E2C]" aria-hidden="true" /></div>
      <p className="mt-2 text-3xl font-bold tabular-nums text-slate-950">{card.value}</p>
      {card.sub && <p className="mt-1 text-xs text-slate-500">{card.sub}</p>}
    </Link>)}
  </div>;
}

export function RecentLeads({ data, base }: { data: CrmOverviewPhase1; base: string }) {
  const leads = data.recentLeads ?? [];
  return <section className="rounded-xl border border-slate-200 bg-white">
    <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
      <div><h2 className="font-semibold text-slate-950">Recent Leads</h2><p className="text-xs text-slate-500">Latest leads in your scope</p></div>
      <Link href={`${base}/leads`} className="focus-ring rounded px-2 py-1 text-sm font-semibold text-[#1B4E2C] hover:bg-emerald-50">View all</Link>
    </div>
    {leads.length
      ? <ul className="divide-y divide-slate-100">{leads.map((lead) => <li key={lead.id} className="flex items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-slate-900">{lead.name}</p>
            <p className="truncate text-xs text-slate-500">{[leadBusiness(lead), lead.email].filter(Boolean).join(' · ') || '—'}</p>
          </div>
          <div className="shrink-0 text-right">
            <span className="inline-flex rounded-full bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-800 ring-1 ring-inset ring-emerald-200">{stageLabel(lead.stage || lead.status)}</span>
            <p className="mt-1 text-[11px] text-slate-500">{formatDate(lead.createdAt)}</p>
          </div>
        </li>)}</ul>
      : <div className="px-4 py-10 text-center text-sm text-slate-500">No leads yet. Add one from the Leads page or share your referral link.</div>}
  </section>;
}

export function OverviewView({ base }: { base: '/agent' | '/sub-agent' }) {
  const { toast, showToast, clearToast } = useToast();
  const { data, loading, error, reload } = useCrmOverview();
  useEffect(() => { if (error) showToast(error, 'error'); }, [error]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div className="space-y-5">
    <Toast message={toast?.message} type={toast?.type} onClose={clearToast} />
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <p className="text-sm font-medium text-[#1B4E2C]">Sales</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950">Overview</h1>
        <p className="mt-1 text-sm text-slate-600">Your leads, clients, tasks, and pipeline at a glance.</p>
      </div>
      <button type="button" onClick={() => void reload()} className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"><RefreshCw size={15} aria-hidden="true" />Refresh</button>
    </div>
    {loading && !data
      ? <div className="space-y-4" aria-busy="true"><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="h-28 animate-pulse rounded-xl bg-white ring-1 ring-slate-200" />)}</div><div className="h-64 animate-pulse rounded-xl bg-white ring-1 ring-slate-200" /></div>
      : error && !data
        ? <section className="rounded-xl border border-rose-200 bg-rose-50 p-6" role="alert"><h2 className="font-semibold text-rose-950">Overview unavailable</h2><p className="mt-1 text-sm text-rose-800">{error}</p><button type="button" onClick={() => void reload()} className="focus-ring mt-4 rounded-lg bg-[#1B4E2C] px-3 py-2 text-sm font-semibold text-white">Try again</button></section>
        : data && <>
            <KpiCards data={data} base={base} />
            <PipelineCounts data={data} base={base} />
            <RecentLeads data={data} base={base} />
          </>}
  </div>;
}
