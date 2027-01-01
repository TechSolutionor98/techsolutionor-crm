'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { crmFetch, crmQuery, type Paged } from '@/lib/crm-api';
import { LEAD_STAGES, ageLabel, leadBusiness, stageLabel, type LeadRecord } from '@/lib/crm-phase1';
import Toast from './Toast';
import { useToast } from '@/lib/use-toast';

/**
 * 15-stage pipeline board. Horizontal scroll keeps every column reachable on
 * desktop (1366px) and mobile (390px) without squeezing cards. Stage changes
 * use a native select, so the dropdown always opens below the control.
 */
export function PipelineBoard({ search = '', country = '', dateFrom = '', dateTo = '', showHeading = true }: {
  search?: string;
  country?: string;
  dateFrom?: string;
  dateTo?: string;
  showHeading?: boolean;
}) {
  const { toast, showToast, clearToast } = useToast();
  const [items, setItems] = useState<LeadRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [movingId, setMovingId] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      // Board shows up to 200 leads; the list API caps limit at 100 per page.
      const first = await crmFetch<Paged<LeadRecord>>(`/leads${crmQuery({ search, country, dateFrom, dateTo, page: 1, limit: 100 })}`);
      let rows = first.items ?? [];
      const count = first.total ?? rows.length;
      if (count > rows.length && rows.length >= 100) {
        const second = await crmFetch<Paged<LeadRecord>>(`/leads${crmQuery({ search, country, dateFrom, dateTo, page: 2, limit: 100 })}`);
        rows = [...rows, ...(second.items ?? [])];
      }
      setItems(rows);
      setTotal(count);
    } catch (cause) {
      const m = cause instanceof Error ? cause.message : 'Pipeline could not be loaded.';
      setError(m); showToast(m, 'error');
    } finally { setLoading(false); }
  }, [search, country, dateFrom, dateTo]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setTimeout(() => void load(), search ? 250 : 0); return () => clearTimeout(t); }, [load, search]);

  async function moveStage(lead: LeadRecord, stage: string) {
    if (stage === lead.status) return;
    setMovingId(lead.id);
    const previous = items;
    setItems((current) => current.map((item) => (item.id === lead.id ? { ...item, status: stage } : item)));
    try {
      await crmFetch(`/leads/${lead.id}/stage`, { method: 'PATCH', body: JSON.stringify({ stage }) });
      showToast(`${lead.name} moved to ${stageLabel(stage)}.`, 'success');
    } catch (cause) {
      setItems(previous);
      const m = cause instanceof Error ? cause.message : 'Stage could not be changed.';
      setError(m); showToast(m, 'error');
    } finally { setMovingId(''); }
  }

  const byStage = useMemo(() => {
    const map = new Map<string, LeadRecord[]>(LEAD_STAGES.map((stage) => [stage.id, []]));
    for (const lead of items) {
      const bucket = map.get(lead.status);
      if (bucket) bucket.push(lead);
      else map.set(lead.status, [lead]); // unknown/legacy stage still shown, never dropped
    }
    return map;
  }, [items]);
  const extraStages = [...byStage.keys()].filter((id) => !LEAD_STAGES.some((stage) => stage.id === id));

  return <div className="space-y-4">
    <Toast message={toast?.message} type={toast?.type} onClose={clearToast} />
    {showHeading && <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <p className="text-sm font-medium text-[#1B4E2C]">Sales</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950">Pipeline</h1>
        <p className="mt-1 text-sm text-slate-600">All 15 stages. Scroll sideways to see every column; change a stage from the card.</p>
      </div>
      <button type="button" onClick={() => void load()} className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"><RefreshCw size={15} aria-hidden="true" />Refresh</button>
    </div>}
    {total > items.length && <p className="rounded-lg bg-amber-50 px-4 py-2.5 text-sm text-amber-900 ring-1 ring-amber-200">Showing the first {items.length} of {total} leads on the board. Use search or filters on the Leads page to narrow it down.</p>}
    {error && !items.length
      ? <section className="rounded-xl border border-rose-200 bg-rose-50 p-6" role="alert"><h2 className="font-semibold text-rose-950">Pipeline unavailable</h2><p className="mt-1 text-sm text-rose-800">{error}</p><button type="button" onClick={() => void load()} className="focus-ring mt-4 rounded-lg bg-[#1B4E2C] px-3 py-2 text-sm font-semibold text-white">Try again</button></section>
      : <div className="overflow-x-auto pb-3" aria-busy={loading}>
          <div className="flex min-w-max items-start gap-3">
            {[...LEAD_STAGES.map((stage) => stage.id), ...extraStages].map((stageId) => {
              const cards = byStage.get(stageId) ?? [];
              return <section key={stageId} aria-label={`${stageLabel(stageId)} stage`} className="w-[240px] shrink-0 rounded-xl border border-slate-200 bg-slate-50/80">
                <header className="flex items-center justify-between gap-2 border-b border-slate-200 px-3 py-2.5">
                  <h2 className="min-w-0 truncate text-sm font-semibold text-slate-900">{stageLabel(stageId)}</h2>
                  <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-xs font-bold tabular-nums text-[#1B4E2C] ring-1 ring-slate-200">{cards.length}</span>
                </header>
                <div className="max-h-[65vh] space-y-2 overflow-y-auto p-2">
                  {loading && !items.length
                    ? <div className="h-20 animate-pulse rounded-lg bg-slate-200/70" />
                    : cards.length === 0
                      ? <p className="px-2 py-6 text-center text-xs text-slate-400">No leads</p>
                      : cards.map((lead) => <article key={lead.id} className="rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
                          <p className="truncate text-sm font-semibold text-slate-900">{lead.name}</p>
                          {leadBusiness(lead) && <p className="truncate text-xs text-slate-500">{leadBusiness(lead)}</p>}
                          <p className="mt-1 truncate text-xs text-slate-500">{lead.email}</p>
                          <p className="mt-1.5 text-[11px] font-medium text-slate-400">{[lead.reference, ageLabel(lead.updatedAt || lead.createdAt)].filter(Boolean).join(' · ')}</p>
                          <label className="mt-2 block">
                            <span className="sr-only">Move {lead.name} to stage</span>
                            <select value={lead.status} disabled={movingId === lead.id} onChange={(event) => void moveStage(lead, event.target.value)} className="focus-ring min-h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-xs font-medium disabled:opacity-60">
                              {LEAD_STAGES.map((stage) => <option key={stage.id} value={stage.id}>{stage.label}</option>)}
                              {extraStages.includes(lead.status) && <option value={lead.status}>{stageLabel(lead.status)}</option>}
                            </select>
                          </label>
                        </article>)}
                </div>
              </section>;
            })}
          </div>
        </div>}
  </div>;
}
