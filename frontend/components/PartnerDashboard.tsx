'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { CalendarCheck2, Columns3, Link2, Plus, RefreshCw } from 'lucide-react';
import { KpiCards, PipelineCounts, RecentLeads, useCrmOverview } from '@/components/OverviewView';
import { CopyButton, absoluteUrl, useReferral } from '@/components/ReferralView';
import Toast from './Toast';
import { useToast } from '@/lib/use-toast';

/**
 * Phase 1 dashboard for agent and sub-agent homes: KPI cards, 15-stage
 * pipeline counts, quick actions, recent leads, and the referral link card.
 * Overview errors block the page; referral errors only affect its card.
 */
export function PartnerDashboard({ base, roleLabel }: { base: '/agent' | '/sub-agent'; roleLabel: string }) {
  const { toast, showToast, clearToast } = useToast();
  const overview = useCrmOverview();
  const referral = useReferral();
  useEffect(() => { if (overview.error) showToast(overview.error, 'error'); }, [overview.error]); // eslint-disable-line react-hooks/exhaustive-deps

  const quickActions = [
    { label: 'Add New Lead', href: `${base}/leads`, icon: Plus },
    { label: 'View Pipeline', href: `${base}/pipeline`, icon: Columns3 },
    { label: 'Today', href: `${base}/today`, icon: CalendarCheck2 },
    { label: 'Referral Link', href: `${base}/referral`, icon: Link2 },
  ];
  const clientUrl = referral.data ? absoluteUrl(referral.data.clientPath) : '';

  return <div className="space-y-5">
    <Toast message={toast?.message} type={toast?.type} onClose={clearToast} />
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <p className="text-sm font-medium text-[#1B4E2C]">{roleLabel} workspace</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">Dashboard</h1>
        <p className="mt-1 text-sm text-slate-600">Your leads, clients, and pipeline at a glance.</p>
      </div>
      <button type="button" onClick={() => { void overview.reload(); void referral.reload(); }} className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"><RefreshCw size={15} aria-hidden="true" />Refresh</button>
    </div>

    {overview.loading && !overview.data
      ? <div className="space-y-4" aria-busy="true" aria-label="Loading dashboard"><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="h-28 animate-pulse rounded-xl bg-white ring-1 ring-slate-200" />)}</div><div className="h-64 animate-pulse rounded-xl bg-white ring-1 ring-slate-200" /></div>
      : overview.error && !overview.data
        ? <section className="rounded-xl border border-rose-200 bg-rose-50 p-6" role="alert"><h2 className="text-lg font-semibold text-rose-950">Dashboard unavailable</h2><p className="mt-1 text-sm text-rose-800">{overview.error}</p><button type="button" onClick={() => void overview.reload()} className="focus-ring mt-4 inline-flex items-center gap-2 rounded-lg bg-[#1B4E2C] px-3 py-2 text-sm font-semibold text-white"><RefreshCw size={15} aria-hidden="true" />Retry</button></section>
        : overview.data && <>
            <KpiCards data={overview.data} base={base} />
            <section aria-label="Quick actions" className="flex flex-wrap gap-2">
              {quickActions.map((action) => <Link key={action.label} href={action.href} className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-[#1B4E2C] hover:bg-emerald-50"><action.icon size={15} aria-hidden="true" />{action.label}</Link>)}
            </section>
            <PipelineCounts data={overview.data} base={base} />
            <div className="grid items-start gap-4 xl:grid-cols-2">
              <RecentLeads data={overview.data} base={base} />
              <section className="rounded-xl border border-slate-200 bg-white p-5">
                <div className="flex items-start gap-3">
                  <span className="rounded-lg bg-emerald-50 p-2 text-[#1B4E2C]"><Link2 size={18} aria-hidden="true" /></span>
                  <div className="min-w-0">
                    <h2 className="font-semibold text-slate-950">Your Referral Link</h2>
                    <p className="mt-0.5 text-sm text-slate-600">Share it with businesses — their enquiry becomes your lead.</p>
                  </div>
                </div>
                {referral.loading && !referral.data
                  ? <div className="mt-4 h-10 animate-pulse rounded-lg bg-slate-100" aria-busy="true" />
                  : referral.error && !referral.data
                    ? <div className="mt-4 rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-800" role="alert">{referral.error} <button type="button" onClick={() => void referral.reload()} className="focus-ring font-semibold underline">Try again</button></div>
                    : <>
                        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                          <input readOnly value={clientUrl} aria-label="Your client referral link" onFocus={(event) => event.target.select()} className="focus-ring min-h-10 min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-700" />
                          <CopyButton value={clientUrl} label="Copy your referral link" />
                        </div>
                        {(referral.data?.code || referral.data?.referralCode) && <p className="mt-3 text-sm text-slate-600">Your agent code: <span className="font-mono font-bold text-[#1B4E2C]">{referral.data.code || referral.data.referralCode}</span> · <Link href={`${base}/referral`} className="focus-ring font-semibold text-[#1B4E2C] hover:underline">Sub-agent link &amp; how it works</Link></p>}
                      </>}
              </section>
            </div>
          </>}
  </div>;
}
