'use client';

import { useCallback, useEffect, useState } from 'react';
import { StatusPill } from '@/components/StatusPill';
import { DataTable, EmptyState, ErrorState, Field, LoadingCards, PageHead, SearchBox, filterCls, inputCls, primaryBtn, tdCls } from '@/components/Phase2Shared';
import { AccessibleDialog } from '@/components/AccessibleDialog';
import { crmFetch, crmQuery, type Paged } from '@/lib/crm-api';
import { LEAD_STAGES, leadBusiness, stageLabel, type LeadRecord } from '@/lib/crm-phase1';
import { errMsg, type BulkResult, type SalespeopleData } from '@/lib/crm-phase2';
import Toast from './Toast';
import { useToast } from '@/lib/use-toast';

type Operation = 'assign' | 'update_stage' | 'send_email' | 'export';
const OPERATIONS: Array<{ id: Operation; label: string; hint: string }> = [
  { id: 'assign', label: 'Assign to Salesperson', hint: 'Assign every selected lead to one salesperson.' },
  { id: 'update_stage', label: 'Update Stage', hint: 'Move every selected lead to one pipeline stage.' },
  { id: 'send_email', label: 'Send Email', hint: 'Email every selected lead. Requires email to be configured on the server.' },
  { id: 'export', label: 'Export Leads', hint: 'Download the selected leads as a CSV file.' },
];

export function BulkView() {
  const { toast, showToast, clearToast } = useToast();
  const [operation, setOperation] = useState<Operation>('assign');
  const [leads, setLeads] = useState<LeadRecord[] | null>(null);
  const [total, setTotal] = useState(0);
  const [query, setQuery] = useState('');
  const [stageFilter, setStageFilter] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [salespeople, setSalespeople] = useState<Array<{ id: string; firstName: string; lastName?: string; status: string }>>([]);
  const [salespersonId, setSalespersonId] = useState('');
  const [stage, setStage] = useState('contacted');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const data = await crmFetch<Paged<LeadRecord>>(`/leads${crmQuery({ page: 1, limit: 100, search: query, stage: stageFilter })}`);
      setLeads(data.items ?? []); setTotal(data.total ?? data.items?.length ?? 0);
    } catch (cause) { const m = errMsg(cause, 'Leads could not be loaded.'); setError(m); showToast(m, 'error'); }
    finally { setLoading(false); }
  }, [query, stageFilter]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setTimeout(() => void load(), query ? 250 : 0); return () => clearTimeout(t); }, [load, query]);
  useEffect(() => {
    crmFetch<SalespeopleData>('/salespeople')
      .then((data) => setSalespeople((data.items ?? []).filter((p) => p.status === 'active')))
      .catch(() => setSalespeople([]));
  }, []);

  const visibleIds = (leads ?? []).map((lead) => lead.id);
  const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => selected.has(id));

  function toggle(id: string) {
    setSelected((current) => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  }
  function toggleAll() {
    setSelected((current) => {
      const next = new Set(current);
      if (allVisibleSelected) visibleIds.forEach((id) => next.delete(id));
      else visibleIds.forEach((id) => next.add(id));
      return next;
    });
  }

  function requestRun() {
    if (!selected.size) { showToast('Select at least one lead first.', 'error'); return; }
    if (operation === 'assign' && !salespersonId) { showToast('Please select a salesperson.', 'error'); return; }
    if (operation === 'send_email' && (!subject.trim() || !message.trim())) { showToast('Please enter an email subject and message.', 'error'); return; }
    setConfirm(true);
  }

  async function run() {
    setConfirm(false); setBusy(true);
    try {
      const result = await crmFetch<BulkResult>('/leads/bulk', {
        method: 'POST',
        body: JSON.stringify({
          action: operation, leadIds: [...selected],
          stage: operation === 'update_stage' ? stage : undefined,
          salespersonId: operation === 'assign' ? salespersonId : undefined,
          subject: operation === 'send_email' ? subject.trim() : undefined,
          message: operation === 'send_email' ? message.trim() : undefined,
        }),
      });
      if (operation === 'export') {
        if (!result.csv) throw new Error('The server did not return CSV data for this export.');
        const url = URL.createObjectURL(new Blob([result.csv], { type: 'text/csv;charset=utf-8' }));
        const anchor = document.createElement('a');
        anchor.href = url; anchor.download = result.filename || 'leads-export.csv';
        document.body.appendChild(anchor); anchor.click(); anchor.remove();
        URL.revokeObjectURL(url);
        showToast(`Exported ${selected.size} lead${selected.size === 1 ? '' : 's'} to CSV.`, 'success');
      } else if (operation === 'send_email') {
        showToast(`Email sent to ${result.sent ?? 0} lead${result.sent === 1 ? '' : 's'}${result.failed ? `, ${result.failed} failed` : ''}.`, result.failed ? 'info' : 'success');
      } else {
        showToast(`Updated ${result.updated ?? 0} lead${result.updated === 1 ? '' : 's'}${result.skipped ? `, ${result.skipped} skipped` : ''}.`, 'success');
      }
      setSelected(new Set());
      await load();
    } catch (cause) {
      // Includes the honest 503 when email is not configured — shown as-is.
      showToast(errMsg(cause, 'The bulk operation could not be completed.'), 'error');
    } finally { setBusy(false); }
  }

  const opLabel = OPERATIONS.find((op) => op.id === operation)?.label;

  return <div className="space-y-5">
    <Toast message={toast?.message} type={toast?.type} onClose={clearToast} />
    <PageHead eyebrow="Sales" title="Bulk Operations" sub="Apply one operation to many leads at once." />

    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Operation">
          <select value={operation} onChange={(e) => setOperation(e.target.value as Operation)} className={inputCls}>
            {OPERATIONS.map((op) => <option key={op.id} value={op.id}>{op.label}</option>)}
          </select>
        </Field>
        {operation === 'assign' && <Field label="Salesperson">
          <select value={salespersonId} onChange={(e) => setSalespersonId(e.target.value)} className={inputCls}>
            <option value="">Select a salesperson…</option>
            {salespeople.map((person) => <option key={person.id} value={person.id}>{[person.firstName, person.lastName].filter(Boolean).join(' ')}</option>)}
          </select>
        </Field>}
        {operation === 'update_stage' && <Field label="New stage">
          <select value={stage} onChange={(e) => setStage(e.target.value)} className={inputCls}>
            {LEAD_STAGES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </Field>}
      </div>
      {operation === 'assign' && !salespeople.length && <p className="text-sm text-slate-500">No active salespeople found — add one on the Salespeople page first.</p>}
      {operation === 'send_email' && <div className="space-y-4">
        <Field label="Subject *"><input value={subject} onChange={(e) => setSubject(e.target.value)} className={inputCls} /></Field>
        <Field label="Message *"><textarea rows={5} value={message} onChange={(e) => setMessage(e.target.value)} className={inputCls} /></Field>
        <p className="text-sm text-slate-500">If email is not configured on the server, this will fail with an explanation and nothing will be sent.</p>
      </div>}
      <p className="text-sm text-slate-500">{OPERATIONS.find((op) => op.id === operation)?.hint}</p>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={busy || !selected.size} onClick={requestRun} className={primaryBtn}>
          {busy ? 'Working…' : `${opLabel} (${selected.size} selected)`}
        </button>
        {selected.size > 0 && <button type="button" onClick={() => setSelected(new Set())} className="focus-ring rounded-lg px-2 py-1 text-sm font-semibold text-[#1B4E2C] hover:bg-emerald-50">Clear selection</button>}
      </div>
    </section>

    <div className="flex flex-wrap items-center gap-3">
      <SearchBox value={query} onChange={setQuery} placeholder="Search leads…" />
      <select aria-label="Filter leads by stage" value={stageFilter} onChange={(e) => setStageFilter(e.target.value)} className={filterCls}>
        <option value="">All stages</option>
        {LEAD_STAGES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
      </select>
      <p className="text-sm text-slate-500" aria-live="polite">{loading ? 'Loading…' : `${total.toLocaleString()} leads${total > (leads?.length ?? 0) ? ` (showing first ${leads?.length})` : ''}`}</p>
    </div>

    {loading && !leads ? <LoadingCards />
      : error && !leads ? <ErrorState title="Leads unavailable" message={error} onRetry={() => void load()} />
      : leads && (leads.length
        ? <DataTable head={['Select', 'Lead', 'Contact', 'Stage']}>
            <tr className="bg-slate-50">
              <td className={tdCls}><input type="checkbox" aria-label="Select all visible leads" checked={allVisibleSelected} onChange={toggleAll} className="h-4 w-4 accent-[#1B4E2C]" /></td>
              <td className={`${tdCls} text-xs font-semibold uppercase tracking-wide text-slate-500`} colSpan={3}>Select all visible</td>
            </tr>
            {leads.map((lead) => <tr key={lead.id} className={`hover:bg-slate-50 ${selected.has(lead.id) ? 'bg-emerald-50/60' : ''}`}>
              <td className={tdCls}><input type="checkbox" aria-label={`Select ${lead.name}`} checked={selected.has(lead.id)} onChange={() => toggle(lead.id)} className="h-4 w-4 accent-[#1B4E2C]" /></td>
              <td className={tdCls}><p className="font-semibold text-slate-900">{lead.name}</p><p className="text-xs text-slate-500">{leadBusiness(lead) || lead.reference || '—'}</p></td>
              <td className={tdCls}><p>{lead.email}</p><p className="text-xs text-slate-500">{lead.phone || '—'}</p></td>
              <td className={tdCls}><StatusPill status={stageLabel(lead.stage || lead.status)} /></td>
            </tr>)}
          </DataTable>
        : <EmptyState title={query || stageFilter ? 'No leads match' : 'No leads yet'} description={query || stageFilter ? 'Try a different search or stage filter.' : 'Leads you add or receive through your referral link will appear here.'} />)}

    {confirm && <AccessibleDialog open title={`Confirm: ${opLabel}`} onClose={() => setConfirm(false)}>
      <div className="space-y-4">
        <p className="text-sm leading-6 text-slate-600">
          This will apply <strong>{opLabel}</strong> to <strong>{selected.size} selected lead{selected.size === 1 ? '' : 's'}</strong>
          {operation === 'update_stage' ? <> and move them to <strong>{stageLabel(stage)}</strong></> : null}
          {operation === 'assign' ? <> for the selected salesperson</> : null}
          {operation === 'send_email' ? <> with the subject “{subject.trim()}”</> : null}.
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={() => void run()} className={primaryBtn}>{busy ? 'Working…' : 'Confirm'}</button>
          <button type="button" onClick={() => setConfirm(false)} className="focus-ring inline-flex min-h-10 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">Cancel</button>
        </div>
      </div>
    </AccessibleDialog>}
  </div>;
}
