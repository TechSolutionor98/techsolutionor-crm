'use client';

import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { AdminDataTable, type Column } from '@/components/AdminDataTable';
import { StatusPill } from '@/components/StatusPill';
import { AccessibleDialog } from '@/components/AccessibleDialog';
import { crmFetch, crmQuery, type Paged } from '@/lib/crm-api';
import { LEAD_SOURCES, LEAD_STATUSES, PIPELINE_STAGE_LABELS, type Lead } from '@/shared/crm-contracts';
import Toast from './Toast';
import { useToast } from '@/lib/use-toast';

type Assignee = { id: string; name: string; email: string; role: string; parentAgentId: string | null; status: string };
type Form = { name: string; email: string; phone: string; company: string; country: string; source: string; estimatedValue: string; currency: string; notes: string };
const EMPTY: Form = { name: '', email: '', phone: '', company: '', country: '', source: 'manual', estimatedValue: '0', currency: 'USD', notes: '' };

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block text-sm font-medium">{label}{children}</label>;
}
const inputCls = 'focus-ring mt-1.5 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm';

export function LeadsManager() {
  const { toast, showToast, clearToast } = useToast();
  const [items, setItems] = useState<Lead[]>([]);
  const [page, setPage] = useState(1); const [pages, setPages] = useState(1); const [total, setTotal] = useState(0);
  const [query, setQuery] = useState(''); const [status, setStatus] = useState(''); const [source, setSource] = useState('');
  const [loading, setLoading] = useState(true); const [error, setError] = useState(''); const [notice, setNotice] = useState('');
  const [dialog, setDialog] = useState<'create' | 'edit' | 'assign' | 'followup' | null>(null);
  const [selected, setSelected] = useState<Lead | null>(null);
  const [form, setForm] = useState<Form>(EMPTY);
  const [assignees, setAssignees] = useState<Assignee[]>([]);
  const [assignForm, setAssignForm] = useState({ assignedAgentId: '', assignedSubAgentId: '' });
  const [followForm, setFollowForm] = useState({ dueAt: '', note: '' });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const data = await crmFetch<Paged<Lead>>(`/leads${crmQuery({ page, limit: 20, q: query, status, source })}`);
      setItems(data.items); setPages(data.pages); setTotal(data.total);
    } catch (cause) { const m = cause instanceof Error ? cause.message : 'Leads could not be loaded.'; setError(m); showToast(m, 'error'); }
    finally { setLoading(false); }
  }, [page, query, status, source]);
  useEffect(() => { const t = setTimeout(() => void load(), query ? 250 : 0); return () => clearTimeout(t); }, [load, query]);

  function openCreate() { setForm(EMPTY); setDialog('create'); }
  function openEdit(lead: Lead) { setSelected(lead); setForm({ name: lead.name, email: lead.email, phone: lead.phone, company: lead.company, country: lead.country, source: lead.source, estimatedValue: String(lead.estimatedValue), currency: lead.currency, notes: lead.notes }); setDialog('edit'); }
  async function openAssign(lead: Lead) {
    setSelected(lead); setAssignForm({ assignedAgentId: lead.assignedAgentId ?? '', assignedSubAgentId: lead.assignedSubAgentId ?? '' }); setDialog('assign');
    try { const data = await crmFetch<{ items: Assignee[] }>('/assignees'); setAssignees(data.items); } catch { setAssignees([]); }
  }
  function openFollowUp(lead: Lead) { setSelected(lead); setFollowForm({ dueAt: '', note: '' }); setDialog('followup'); }
  function payload() { return { name: form.name, email: form.email, phone: form.phone, company: form.company, country: form.country, source: form.source, estimatedValue: Number(form.estimatedValue || 0), currency: form.currency.toUpperCase(), notes: form.notes }; }

  async function run(fn: () => Promise<unknown>, success: string, fail: string) {
    setBusy(true); setNotice('');
    try { await fn(); setDialog(null); setNotice(success); showToast(success, 'success'); await load(); }
    catch (cause) { const m = cause instanceof Error ? cause.message : fail; setError(m); showToast(m, 'error'); }
    finally { setBusy(false); }
  }
  async function save(event: React.FormEvent) {
    event.preventDefault();
    setError(''); setNotice('');
    if (form.name.trim().length < 2) { showToast('Please enter a lead name with at least 2 characters.', 'error'); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim())) { showToast('Please enter a valid email address.', 'error'); return; }
    if (Number.isNaN(Number(form.estimatedValue || 0))) { showToast('Estimated value must be a number.', 'error'); return; }
    if (form.currency.trim().length !== 3) { showToast('Currency must be a 3-letter code, for example USD.', 'error'); return; }
    if (dialog === 'edit' && selected) void run(() => crmFetch(`/leads/${selected.id}`, { method: 'PATCH', body: JSON.stringify(payload()) }), 'Lead updated.', 'Lead could not be updated.');
    else void run(() => crmFetch('/leads', { method: 'POST', body: JSON.stringify(payload()) }), 'Lead created.', 'Lead could not be created.');
  }
  async function assign(event: React.FormEvent) {
    event.preventDefault(); if (!selected) return;
    void run(() => crmFetch(`/leads/${selected.id}/assign`, { method: 'POST', body: JSON.stringify({ assignedAgentId: assignForm.assignedAgentId || null, assignedSubAgentId: assignForm.assignedSubAgentId || null }) }), 'Lead assigned.', 'Lead could not be assigned.');
  }
  async function followUp(event: React.FormEvent) {
    event.preventDefault(); if (!selected) return;
    void run(() => crmFetch(`/leads/${selected.id}/follow-up`, { method: 'POST', body: JSON.stringify({ dueAt: new Date(followForm.dueAt).toISOString(), note: followForm.note }) }), 'Follow-up scheduled.', 'Follow-up could not be scheduled.');
  }
  async function stage(lead: Lead, to: string) { void run(() => crmFetch(`/leads/${lead.id}/stage`, { method: 'POST', body: JSON.stringify({ from: lead.status, to }) }), 'Pipeline stage updated.', 'Stage could not be changed.'); }
  async function convertLead(lead: Lead) { void run(() => crmFetch(`/leads/${lead.id}/convert`, { method: 'POST', body: JSON.stringify({}) }), 'Lead converted to client.', 'Lead could not be converted.'); }
  async function removeLead(lead: Lead) { if (window.confirm(`Delete lead ${lead.reference}?`)) void run(() => crmFetch(`/leads/${lead.id}`, { method: 'DELETE' }), 'Lead deleted.', 'Lead could not be deleted.'); }

  const agents = assignees.filter((a) => a.role === 'agent');
  const subAgents = assignees.filter((a) => a.role === 'sub_agent' && (!assignForm.assignedAgentId || a.parentAgentId === assignForm.assignedAgentId));

  const columns: Column<Lead>[] = [
    { key: 'name', label: 'Lead', render: (lead) => <div><p className="font-semibold text-slate-900">{lead.name}</p><p className="text-xs text-slate-500">{lead.reference} · {lead.company || 'No company'}</p></div> },
    { key: 'email', label: 'Contact', render: (lead) => <div><p>{lead.email}</p><p className="text-xs text-slate-500">{lead.phone || '—'}</p></div> },
    { key: 'source', label: 'Source', render: (lead) => lead.source },
    { key: 'status', label: 'Stage', render: (lead) => <StatusPill status={lead.status} /> },
    { key: 'value', label: 'Value', render: (lead) => `${lead.currency} ${lead.estimatedValue.toLocaleString()}` },
    { key: 'followup', label: 'Next follow-up', render: (lead) => lead.nextFollowUpAt ? new Date(lead.nextFollowUpAt).toLocaleDateString() : '—' },
    { key: 'actions', label: 'Actions', render: (lead) => (
      <div className="flex flex-wrap items-center gap-1.5">
        <select aria-label={`Stage for ${lead.name}`} value={lead.status} onChange={(e) => void stage(lead, e.target.value)} className="focus-ring min-h-8 rounded-lg border border-slate-300 px-2 text-xs">{LEAD_STATUSES.map((s) => <option key={s} value={s}>{PIPELINE_STAGE_LABELS[s]}</option>)}</select>
        <button type="button" onClick={() => openEdit(lead)} className="focus-ring rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-50">Edit</button>
        <button type="button" onClick={() => void openAssign(lead)} className="focus-ring rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-50">Assign</button>
        <button type="button" onClick={() => openFollowUp(lead)} className="focus-ring rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-50">Follow-up</button>
        <button type="button" onClick={() => void convertLead(lead)} className="focus-ring rounded-lg bg-[#1B4E2C] px-2.5 py-1.5 text-xs font-semibold text-white">Convert</button>
        <button type="button" onClick={() => void removeLead(lead)} className="focus-ring rounded-lg border border-rose-200 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50">Delete</button>
      </div>) },
  ];

  return <div className="space-y-4">
    <Toast message={toast?.message} type={toast?.type} onClose={clearToast} />
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h1 className="text-xl font-semibold">Leads</h1><p className="text-sm text-slate-500">Pipeline leads within your authorized scope.</p></div>
      <button type="button" onClick={openCreate} className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#1B4E2C] px-4 text-sm font-semibold text-white"><Plus size={16} aria-hidden="true" />New lead</button>
    </div>
    <div className="flex flex-wrap gap-2">
      <select aria-label="Filter by stage" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="focus-ring min-h-10 rounded-lg border border-slate-300 px-3 text-sm"><option value="">All stages</option>{LEAD_STATUSES.map((s) => <option key={s} value={s}>{PIPELINE_STAGE_LABELS[s]}</option>)}</select>
      <select aria-label="Filter by source" value={source} onChange={(e) => { setSource(e.target.value); setPage(1); }} className="focus-ring min-h-10 rounded-lg border border-slate-300 px-3 text-sm"><option value="">All sources</option>{LEAD_SOURCES.map((s) => <option key={s} value={s}>{s}</option>)}</select>
    </div>
    {notice && <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 ring-1 ring-emerald-200">{notice}</p>}
    <AdminDataTable columns={columns} rows={items} loading={loading} error={error} query={query} onQuery={(v) => { setQuery(v); setPage(1); }} page={page} pages={pages} total={total} onPage={setPage} emptyTitle="No leads found" emptyDescription="Create a lead or adjust the search and filters." onRetry={() => void load()} rowKey={(lead) => lead.id} />
    {(dialog === 'create' || dialog === 'edit') && <AccessibleDialog open={Boolean(dialog)} title={dialog === 'edit' ? `Edit ${selected?.name ?? 'lead'}` : 'New lead'} onClose={() => setDialog(null)}><form onSubmit={save} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name"><input required minLength={2} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} /></Field>
        <Field label="Email"><input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputCls} /></Field>
        <Field label="Phone"><input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className={inputCls} /></Field>
        <Field label="Company"><input value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} className={inputCls} /></Field>
        <Field label="Country"><input value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} className={inputCls} /></Field>
        <Field label="Source"><select value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} className={inputCls}>{LEAD_SOURCES.map((s) => <option key={s} value={s}>{s}</option>)}</select></Field>
        <Field label="Estimated value"><input type="number" min="0" value={form.estimatedValue} onChange={(e) => setForm({ ...form, estimatedValue: e.target.value })} className={inputCls} /></Field>
        <Field label="Currency"><input maxLength={3} value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })} className={inputCls} /></Field>
      </div>
      <Field label="Notes"><textarea rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inputCls} /></Field>
      <button disabled={busy} className="focus-ring min-h-10 w-full rounded-lg bg-[#1B4E2C] px-4 font-semibold text-white disabled:opacity-60">{busy ? 'Saving…' : 'Save lead'}</button>
    </form></AccessibleDialog>}
    {dialog === 'assign' && selected && <AccessibleDialog open={Boolean(dialog)} title={`Assign ${selected.name}`} onClose={() => setDialog(null)}><form onSubmit={assign} className="space-y-4">
      <Field label="Agent"><select value={assignForm.assignedAgentId} onChange={(e) => setAssignForm({ assignedAgentId: e.target.value, assignedSubAgentId: '' })} className={inputCls}><option value="">Unassigned</option>{agents.map((a) => <option key={a.id} value={a.id}>{a.name} — {a.email}</option>)}</select></Field>
      <Field label="Sub-Agent"><select value={assignForm.assignedSubAgentId} onChange={(e) => setAssignForm({ ...assignForm, assignedSubAgentId: e.target.value })} className={inputCls}><option value="">None</option>{subAgents.map((a) => <option key={a.id} value={a.id}>{a.name} — {a.email}</option>)}</select></Field>
      <button disabled={busy} className="focus-ring min-h-10 w-full rounded-lg bg-[#1B4E2C] px-4 font-semibold text-white disabled:opacity-60">{busy ? 'Assigning…' : 'Save assignment'}</button>
    </form></AccessibleDialog>}
    {dialog === 'followup' && selected && <AccessibleDialog open={Boolean(dialog)} title={`Follow-up for ${selected.name}`} onClose={() => setDialog(null)}><form onSubmit={followUp} className="space-y-4">
      <Field label="Due at"><input required type="datetime-local" value={followForm.dueAt} onChange={(e) => setFollowForm({ ...followForm, dueAt: e.target.value })} className={inputCls} /></Field>
      <Field label="Note"><textarea rows={3} value={followForm.note} onChange={(e) => setFollowForm({ ...followForm, note: e.target.value })} className={inputCls} /></Field>
      <button disabled={busy} className="focus-ring min-h-10 w-full rounded-lg bg-[#1B4E2C] px-4 font-semibold text-white disabled:opacity-60">{busy ? 'Scheduling…' : 'Schedule follow-up'}</button>
    </form></AccessibleDialog>}
  </div>;
}