'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { AlarmClock, CalendarCheck2, Hourglass, RefreshCw } from 'lucide-react';
import { crmFetch } from '@/lib/crm-api';
import { formatDate, stageLabel, type TodayData, type TodayItem } from '@/lib/crm-phase1';
import Toast from './Toast';
import { useToast } from '@/lib/use-toast';

function itemTitle(item: TodayItem): string {
  return item.name || item.title || item.businessName || item.company || item.projectName || item.reference || 'Untitled';
}
function itemMeta(item: TodayItem): string {
  const parts: string[] = [];
  if (item.reference && item.name) parts.push(item.reference);
  if (item.projectName && item.title) parts.push(item.projectName);
  if (item.businessName && item.name) parts.push(item.businessName);
  const stage = item.stage || item.status;
  if (stage) parts.push(stageLabel(stage));
  const when = item.dueDate || item.dueAt || item.nextFollowUpAt;
  if (when) parts.push(`Due ${formatDate(when)}`);
  else if (item.lastActivityAt) parts.push(`Last activity ${formatDate(item.lastActivityAt)}`);
  else if (item.createdAt) parts.push(`Created ${formatDate(item.createdAt)}`);
  return parts.join(' · ');
}

export function TodayView({ base }: { base: '/agent' | '/sub-agent' }) {
  const { toast, showToast, clearToast } = useToast();
  const [data, setData] = useState<TodayData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setData(await crmFetch<TodayData>('/today')); }
    catch (cause) { const m = cause instanceof Error ? cause.message : "Today's list could not be loaded."; setError(m); showToast(m, 'error'); }
    finally { setLoading(false); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [load]);

  const sections = data ? [
    { key: 'followUps', title: 'Follow-ups due', icon: CalendarCheck2, count: data.followUpsDue?.count ?? 0, items: data.followUpsDue?.items ?? [], href: `${base}/leads`, empty: 'No follow-ups due today. Nice and clear.' },
    { key: 'tasks', title: 'Overdue tasks', icon: AlarmClock, count: data.overdueTasks?.count ?? 0, items: data.overdueTasks?.items ?? [], href: `${base}/projects`, empty: 'No overdue tasks.' },
    { key: 'stale', title: 'Stale leads', icon: Hourglass, count: data.staleLeads?.count ?? 0, items: data.staleLeads?.items ?? [], href: `${base}/pipeline`, empty: 'No stale leads — everything has recent activity.' },
  ] : [];

  return <div className="space-y-5">
    <Toast message={toast?.message} type={toast?.type} onClose={clearToast} />
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <p className="text-sm font-medium text-[#1B4E2C]">Sales</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950">Today</h1>
        <p className="mt-1 text-sm text-slate-600">What needs your attention right now.</p>
      </div>
      <button type="button" onClick={() => void load()} className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"><RefreshCw size={15} aria-hidden="true" />Refresh</button>
    </div>
    {loading && !data
      ? <div className="grid gap-4 lg:grid-cols-3" aria-busy="true">{[0, 1, 2].map((i) => <div key={i} className="h-64 animate-pulse rounded-xl bg-white ring-1 ring-slate-200" />)}</div>
      : error && !data
        ? <section className="rounded-xl border border-rose-200 bg-rose-50 p-6" role="alert"><h2 className="font-semibold text-rose-950">Today unavailable</h2><p className="mt-1 text-sm text-rose-800">{error}</p><button type="button" onClick={() => void load()} className="focus-ring mt-4 rounded-lg bg-[#1B4E2C] px-3 py-2 text-sm font-semibold text-white">Try again</button></section>
        : <div className="grid items-start gap-4 lg:grid-cols-3">
            {sections.map((section) => <section key={section.key} className="rounded-xl border border-slate-200 bg-white">
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
                <h2 className="flex items-center gap-2 font-semibold text-slate-950"><section.icon size={17} className="text-[#1B4E2C]" aria-hidden="true" />{section.title}</h2>
                <span className={`rounded-full px-2.5 py-0.5 text-sm font-bold tabular-nums ring-1 ring-inset ${section.count > 0 ? 'bg-amber-50 text-amber-900 ring-amber-200' : 'bg-emerald-50 text-emerald-800 ring-emerald-200'}`}>{section.count}</span>
              </div>
              {section.items.length
                ? <ul className="divide-y divide-slate-100">{section.items.map((item) => <li key={item.id}>
                    <Link href={section.href} className="focus-ring block px-4 py-3 hover:bg-slate-50">
                      <span className="block truncate text-sm font-semibold text-slate-900">{itemTitle(item)}</span>
                      {itemMeta(item) && <span className="mt-0.5 block truncate text-xs text-slate-500">{itemMeta(item)}</span>}
                    </Link>
                  </li>)}</ul>
                : <p className="px-4 py-10 text-center text-sm text-slate-500">{section.empty}</p>}
              {section.count > section.items.length && <p className="border-t border-slate-100 px-4 py-2.5 text-xs text-slate-500">Showing {section.items.length} of {section.count}.</p>}
            </section>)}
          </div>}
  </div>;
}
