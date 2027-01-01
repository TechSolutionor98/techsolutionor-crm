'use client';

import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Link2, RefreshCw, UserPlus, Users } from 'lucide-react';
import { partnerFetch } from '@/lib/partner-api';
import { compensationLabel, type ReferralInfo } from '@/lib/crm-phase1';
import Toast from './Toast';
import { useToast } from '@/lib/use-toast';

export function absoluteUrl(path: string): string {
  if (!path) return '';
  if (/^https?:\/\//i.test(path)) return path;
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return `${origin}${path.startsWith('/') ? path : `/${path}`}`;
}

export function useReferral() {
  const [data, setData] = useState<ReferralInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setData(await partnerFetch<ReferralInfo>('/referral')); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Referral link could not be loaded.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  return { data, loading, error, reload: load };
}

export function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true); setFailed(false);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setFailed(true);
      setTimeout(() => setFailed(false), 3000);
    }
  }
  return <button type="button" onClick={() => void copy()} disabled={!value} aria-label={label} className="focus-ring inline-flex min-h-10 shrink-0 items-center gap-2 rounded-lg bg-[#1B4E2C] px-4 text-sm font-semibold text-white disabled:opacity-50">
    {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
    {copied ? 'Copied!' : failed ? 'Copy failed — select the link' : 'Copy'}
  </button>;
}

function LinkCard({ title, description, url, icon: Icon }: { title: string; description: string; url: string; icon: typeof Link2 }) {
  return <section className="rounded-xl border border-slate-200 bg-white p-5">
    <div className="flex items-start gap-3">
      <span className="rounded-lg bg-emerald-50 p-2 text-[#1B4E2C]"><Icon size={18} aria-hidden="true" /></span>
      <div className="min-w-0"><h2 className="font-semibold text-slate-950">{title}</h2><p className="mt-0.5 text-sm text-slate-600">{description}</p></div>
    </div>
    <div className="mt-4 flex flex-col gap-2 sm:flex-row">
      <input readOnly value={url} aria-label={title} onFocus={(event) => event.target.select()} className="focus-ring min-h-10 min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-700" />
      <CopyButton value={url} label={`Copy ${title}`} />
    </div>
  </section>;
}

const STEPS = [
  { title: 'Share your link', text: 'Send your client referral link to a business that needs a website, app, design, or marketing help.' },
  { title: 'They tell us about the project', text: 'The business fills in a short form with their contact details and what they want built.' },
  { title: 'It lands in your pipeline', text: 'The enquiry appears as a new lead assigned to you, so you can follow up and move it through the stages.' },
  { title: 'Grow your team', text: 'Share your sub-agent link with people who want to sell with you — they sign up under your code.' },
];

export function ReferralView() {
  const { toast, showToast, clearToast } = useToast();
  const { data, loading, error, reload } = useReferral();
  useEffect(() => { if (error) showToast(error, 'error'); }, [error]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div className="space-y-5">
    <Toast message={toast?.message} type={toast?.type} onClose={clearToast} />
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <p className="text-sm font-medium text-[#1B4E2C]">Sales</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950">Referral Link</h1>
        <p className="mt-1 text-sm text-slate-600">Share your links — new enquiries and sub-agents are credited to your code.</p>
      </div>
      <button type="button" onClick={() => void reload()} className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"><RefreshCw size={15} aria-hidden="true" />Refresh</button>
    </div>
    {loading && !data
      ? <div className="space-y-4" aria-busy="true"><div className="h-32 animate-pulse rounded-xl bg-white ring-1 ring-slate-200" /><div className="h-32 animate-pulse rounded-xl bg-white ring-1 ring-slate-200" /></div>
      : error && !data
        ? <section className="rounded-xl border border-rose-200 bg-rose-50 p-6" role="alert"><h2 className="font-semibold text-rose-950">Referral link unavailable</h2><p className="mt-1 text-sm text-rose-800">{error}</p><button type="button" onClick={() => void reload()} className="focus-ring mt-4 rounded-lg bg-[#1B4E2C] px-3 py-2 text-sm font-semibold text-white">Try again</button></section>
        : data && <>
            <div className="grid gap-4 xl:grid-cols-2">
              <LinkCard title="Client Referral Link" description="For businesses that want a project built. Their enquiry becomes your lead." url={absoluteUrl(data.clientPath)} icon={Users} />
              <LinkCard title="Sub-Agent Referral Link" description="For people who want to join your team as a sub-agent under your code." url={absoluteUrl(data.subAgentPath)} icon={UserPlus} />
            </div>
            <section className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex flex-wrap items-center gap-x-10 gap-y-4">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Your Agent Code</p>
                  <div className="mt-1 flex items-center gap-2">
                    <p className="font-mono text-xl font-bold tracking-wide text-[#1B4E2C]">{data.code || data.referralCode}</p>
                    <CopyButton value={data.code || data.referralCode || ''} label="Copy your agent code" />
                  </div>
                </div>
                {data.compensationModel && <div>
                  <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Compensation model</p>
                  <p className="mt-1 text-base font-semibold text-slate-900">{compensationLabel(data.compensationModel)}{data.commissionPercent != null ? ` · ${data.commissionPercent}%` : ''}</p>
                </div>}
              </div>
            </section>
            <section className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="font-semibold text-slate-950">How It Works</h2>
              <ol className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {STEPS.map((step, index) => <li key={step.title} className="rounded-lg bg-slate-50 p-4">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#1B4E2C] text-sm font-bold text-white">{index + 1}</span>
                  <p className="mt-3 font-semibold text-slate-900">{step.title}</p>
                  <p className="mt-1 text-sm leading-6 text-slate-600">{step.text}</p>
                </li>)}
              </ol>
            </section>
          </>}
  </div>;
}
