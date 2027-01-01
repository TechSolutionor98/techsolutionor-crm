'use client';

import { useCallback, useEffect, useState } from 'react';
import { Columns3, Download, List, Plus, Upload } from 'lucide-react';
import { AdminDataTable, type Column } from '@/components/AdminDataTable';
import { StatusPill } from '@/components/StatusPill';
import { AccessibleDialog } from '@/components/AccessibleDialog';
import { PipelineBoard } from '@/components/PipelineBoard';
import { crmFetch, crmQuery, type Paged } from '@/lib/crm-api';
import {
  COUNTRIES, LEAD_STAGES, SERVICE_INTERESTS, formatDate, leadBusiness, stageLabel, type LeadRecord,
} from '@/lib/crm-phase1';
import Toast from './Toast';
import { useToast } from '@/lib/use-toast';

type Assignee = { id: string; name: string; email: string; role: string; parentAgentId: string | null; status: string };
type Form = {
  firstName: string; lastName: string; businessName: string; email: string; phone: string;
  website: string; country: string; serviceInterest: string[]; estimatedBudget: string;
  source: string; nextFollowUpAt: string; notes: string; currency: string;
};
const EMPTY: Form = {
  firstName: '', lastName: '', businessName: '', email: '', phone: '', website: '', country: '',
  serviceInterest: [], estimatedBudget: '', source: 'manual', nextFollowUpAt: '', notes: '', currency: 'USD',
};
const LEAD_SOURCES = ['website', 'referral', 'campaign', 'manual', 'other'] as const;
const CSV_TEMPLATE = [
  'firstName,lastName,businessName,email,phone,website,country,serviceInterest,estimatedBudget,notes,source',
  'Jane,Smith,Smith Retail Ltd,jane@smithretail.example,+44 7000 000000,https://smithretail.example,United Kingdom,Web Development,5000,Met at expo,manual',
].join('\n');

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block text-sm font-medium">{label}{children}</label>;
}
const inputCls = 'focus-ring mt-1.5 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm';

function splitName(lead: LeadRecord): { firstName: string; lastName: string } {
  if (lead.firstName || lead.lastName) return { firstName: lead.firstName ?? '', lastName: lead.lastName ?? '' };
  const parts = (lead.name || '').trim().split(/\s+/);
  return { firstName: parts[0] ?? '', lastName: parts.slice(1).join(' ') };
}

export function LeadsManager() {
  const { toast, showToast, clearToast } = useToast();
  const [items, setItems] = useState<LeadRecord[]>([]);
  const [page, setPage] = useState(1); const [pages, setPages] = useState(1); const [total, setTotal] = useState(0);
  const [query, setQuery] = useState(''); const [stage, setStage] = useState(''); const [country, setCountry] = useState('');
  const [dateFrom, setDateFrom] = useState(''); const [dateTo, setDateTo] = useState('');
  const [view, setView] = useState<'list' | 'board'>('list');
  const [loading, setLoading] = useState(true); const [error, setError] = useState(''); const [notice, setNotice] = useState('');
  const [dialog, setDialog] = useState<'create' | 'edit' | 'assign' | 'followup' | 'import' | 'detail' | null>(null);
  const [selected, setSelected] = useState<LeadRecord | null>(null);
  const [form, setForm] = useState<Form>(EMPTY);
  const [assignees, setAssignees] = useState<Assignee[]>([]);
  const [assignForm, setAssignForm] = useState({ assignedAgentId: '', assignedSubAgentId: '' });
  const [followForm, setFollowForm] = useState({ dueAt: '', note: '' });
  const [csvText, setCsvText] = useState(''); const [csvName, setCsvName] = useState('');
  const [importResult, setImportResult] = useState<{ created: number; skipped: number; errors: string[] } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const data = await crmFetch<Paged<LeadRecord>>(`/leads${crmQuery({ page, limit: 20, search: query, stage, country, dateFrom, dateTo })}`);
      setItems(data.items ?? []); setPages(data.pages ?? 1); setTotal(data.total ?? 0);
    } catch (cause) { const m = cause instanceof Error ? cause.message : 'Leads could not be loaded.'; setError(m); showToast(m, 'error'); }
    finally { setLoading(false); }
  }, [page, query, stage, country, dateFrom, dateTo]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setTimeout(() => void load(), query ? 250 : 0); return () => clearTimeout(t); }, [load, query]);

  function openCreate() { setForm(EMPTY); setDialog('create'); }
  function openEdit(lead: LeadRecord) {
    const { firstName, lastName } = splitName(lead);
    setSelected(lead);
    setForm({
      firstName, lastName, businessName: leadBusiness(lead), email: lead.email, phone: lead.phone ?? '',
      website: lead.website ?? '', country: lead.country ?? '', serviceInterest: lead.serviceInterest ?? [],
      estimatedBudget: lead.estimatedBudget != null ? String(lead.estimatedBudget) : (lead.estimatedValue ? String(lead.estimatedValue) : ''),
      source: lead.source ?? 'manual',
      nextFollowUpAt: lead.nextFollowUpAt ? lead.nextFollowUpAt.slice(0, 10) : '',
      notes: lead.notes ?? '', currency: lead.currency ?? 'USD',
    });
    setDialog('edit');
  }
  async function openAssign(lead: LeadRecord) {
    setSelected(lead); setAssignForm({ assignedAgentId: lead.assignedAgentId ?? '', assignedSubAgentId: lead.assignedSubAgentId ?? '' }); setDialog('assign');
    try { const data = await crmFetch<{ items: Assignee[] }>('/assignees'); setAssignees(data.items); } catch { setAssignees([]); }
  }
  function openFollowUp(lead: LeadRecord) { setSelected(lead); setFollowForm({ dueAt: '', note: '' }); setDialog('followup'); }

  function createPayload() {
    return {
      firstName: form.firstName.trim(), lastName: form.lastName.trim(), businessName: form.businessName.trim(),
      email: form.email.trim(), phone: form.phone.trim(), website: form.website.trim(), country: form.country,
      serviceInterest: form.serviceInterest,
      estimatedBudget: form.estimatedBudget.trim() === '' ? undefined : Number(form.estimatedBudget),
      notes: form.notes, source: form.source,
      nextFollowUpAt: form.nextFollowUpAt ? new Date(form.nextFollowUpAt).toISOString() : undefined,
    };
  }
  function editPayload() {
    // Phase 1 fields plus the legacy keys the existing PATCH already accepts.
    return {
      ...createPayload(),
      name: `${form.firstName.trim()} ${form.lastName.trim()}`.trim(),
      company: form.businessName.trim(),
      estimatedValue: form.estimatedBudget.trim() === '' ? 0 : Number(form.estimatedBudget),
      currency: form.currency.toUpperCase(),
    };
  }

  async function run(fn: () => Promise<unknown>, success: string, fail: string, closeDialog = true) {
    setBusy(true); setNotice('');
    try { await fn(); if (closeDialog) setDialog(null); setNotice(success); showToast(success, 'success'); await load(); }
    catch (cause) { const m = cause instanceof Error ? cause.message : fail; setError(m); showToast(m, 'error'); }
    finally { setBusy(false); }
  }
  async function save(event: React.FormEvent) {
    event.preventDefault();
    setError(''); setNotice('');
    if (!form.firstName.trim()) { showToast('Please enter the first name.', 'error'); return; }
    if (!form.lastName.trim()) { showToast('Please enter the last name.', 'error'); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim())) { showToast('Please enter a valid email address.', 'error'); return; }
    if (form.estimatedBudget.trim() !== '' && Number.isNaN(Number(form.estimatedBudget))) { showToast('Estimated budget must be a number.', 'error'); return; }
    if (dialog === 'edit' && selected) {
      if (form.currency.trim().length !== 3) { showToast('Currency must be a 3-letter code, for example USD.', 'error'); return; }
      void run(() => crmFetch(`/leads/${selected.id}`, { method: 'PATCH', body: JSON.stringify(editPayload()) }), 'Lead updated.', 'Lead could not be updated.');
    } else {
      void run(() => crmFetch('/leads', { method: 'POST', body: JSON.stringify(createPayload()) }), 'Lead created.', 'Lead could not be created.');
    }
  }
  async function assign(event: React.FormEvent) {
    event.preventDefault(); if (!selected) return;
    void run(() => crmFetch(`/leads/${selected.id}/assign`, { method: 'POST', body: JSON.stringify({ assignedAgentId: assignForm.assignedAgentId || null, assignedSubAgentId: assignForm.assignedSubAgentId || null }) }), 'Lead assigned.', 'Lead could not be assigned.');
  }
  async function followUp(event: React.FormEvent) {
    event.preventDefault(); if (!selected) return;
    void run(() => crmFetch(`/leads/${selected.id}/follow-up`, { method: 'POST', body: JSON.stringify({ dueAt: new Date(followForm.dueAt).toISOString(), note: followForm.note }) }), 'Follow-up scheduled.', 'Follow-up could not be scheduled.');
  }
  async function changeStage(lead: LeadRecord, to: string) {
    if (to === lead.status) return;
    void run(
      () => crmFetch(`/leads/${lead.id}/stage`, { method: 'PATCH', body: JSON.stringify({ stage: to }) }),
      `${lead.name} moved to ${stageLabel(to)}.`, 'Stage could not be changed.', false,
    );
    setSelected((current) => (current && current.id === lead.id ? { ...current, status: to } : current));
  }
  async function convertLead(lead: LeadRecord) { void run(() => crmFetch(`/leads/${lead.id}/convert`, { method: 'POST', body: JSON.stringify({}) }), 'Lead converted to client.', 'Lead could not be converted.'); }
  async function removeLead(lead: LeadRecord) { if (window.confirm(`Delete lead ${lead.reference || lead.name}?`)) void run(() => crmFetch(`/leads/${lead.id}`, { method: 'DELETE' }), 'Lead deleted.', 'Lead could not be deleted.'); }

  async function onCsvFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setCsvName(file.name);
    setImportResult(null);
    try { setCsvText(await file.text()); }
    catch { showToast('That file could not be read. Please choose a CSV file.', 'error'); }
  }
  function downloadTemplate() {
    const url = URL.createObjectURL(new Blob([CSV_TEMPLATE], { type: 'text/csv' }));
    const link = document.createElement('a');
    link.href = url; link.download = 'leads-import-template.csv'; link.click();
    URL.revokeObjectURL(url);
  }
  async function importCsv(event: React.FormEvent) {
    event.preventDefault();
    if (!csvText.trim()) { showToast('Choose a CSV file or paste CSV rows first.', 'error'); return; }
    setBusy(true); setError(''); setImportResult(null);
    try {
      const result = await crmFetch<{ created: number; skipped: number; errors?: string[] }>('/leads/import', { method: 'POST', body: JSON.stringify({ csv: csvText }) });
      setImportResult({ created: result.created ?? 0, skipped: result.skipped ?? 0, errors: result.errors ?? [] });
      showToast(`Import finished: ${result.created ?? 0} created, ${result.skipped ?? 0} skipped.`, 'success');
      await load();
    } catch (cause) { const m = cause instanceof Error ? cause.message : 'Import could not be completed.'; setError(m); showToast(m, 'error'); }
    finally { setBusy(false); }
  }

  const agents = assignees.filter((a) => a.role === 'agent');
  const subAgents = assignees.filter((a) => a.role === 'sub_agent' && (!assignForm.assignedAgentId || a.parentAgentId === assignForm.assignedAgentId));
  const hasFilters = Boolean(stage || country || dateFrom || dateTo);

  const stageSelect = (lead: LeadRecord) => (
    <select aria-label={`Stage for ${lead.name}`} value={lead.status} onChange={(e) => void changeStage(lead, e.target.value)} className="focus-ring min-h-8 max-w-full rounded-lg border border-slate-300 bg-white px-2 text-xs">
      {LEAD_STAGES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
      {!LEAD_STAGES.some((s) => s.id === lead.status) && <option value={lead.status}>{stageLabel(lead.status)}</option>}
    </select>
  );

  const columns: Column<LeadRecord>[] = [
    { key: 'lead', label: 'Lead', render: (lead) => <button type="button" onClick={() => { setSelected(lead); setDialog('detail'); }} className="focus-ring block max-w-[220px] text-left"><span className="block truncate font-semibold text-slate-900">{lead.name}</span><span className="block truncate text-xs text-slate-500">{[lead.reference, leadBusiness(lead) || 'No business'].filter(Boolean).join(' · ')}</span></button> },
    { key: 'contact', label: 'Contact', render: (lead) => <div className="max-w-[220px]"><p className="truncate">{lead.email}</p><p className="truncate text-xs text-slate-500">{lead.phone || '—'}{lead.country ? ` · ${lead.country}` : ''}</p></div> },
    { key: 'stage', label: 'Stage', render: (lead) => <StatusPill status={stageLabel(lead.status)} /> },
    { key: 'relationship', label: 'Relationship', render: (lead) => lead.relationship ? <span className="capitalize">{lead.relationship.replaceAll('_', ' ')}</span> : '—' },
    { key: 'source', label: 'Source', render: (lead) => lead.source ? <span className="capitalize">{lead.source.replaceAll('_', ' ')}</span> : '—' },
    { key: 'created', label: 'Created', render: (lead) => <span className="whitespace-nowrap">{formatDate(lead.createdAt)}</span> },
    { key: 'actions', label: 'Actions', render: (lead) => (
      <div className="flex flex-wrap items-center gap-1.5">
        {stageSelect(lead)}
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
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-lg border border-slate-300 bg-white p-0.5" role="group" aria-label="Leads view">
          <button type="button" aria-pressed={view === 'list'} onClick={() => setView('list')} className={`focus-ring inline-flex min-h-9 items-center gap-1.5 rounded-md px-3 text-sm font-semibold ${view === 'list' ? 'bg-[#1B4E2C] text-white' : 'text-slate-600 hover:bg-slate-50'}`}><List size={15} aria-hidden="true" />List</button>
          <button type="button" aria-pressed={view === 'board'} onClick={() => setView('board')} className={`focus-ring inline-flex min-h-9 items-center gap-1.5 rounded-md px-3 text-sm font-semibold ${view === 'board' ? 'bg-[#1B4E2C] text-white' : 'text-slate-600 hover:bg-slate-50'}`}><Columns3 size={15} aria-hidden="true" />Board</button>
        </div>
        <button type="button" onClick={() => { setCsvText(''); setCsvName(''); setImportResult(null); setDialog('import'); }} className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"><Upload size={16} aria-hidden="true" />Import CSV</button>
        <button type="button" onClick={openCreate} className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#1B4E2C] px-4 text-sm font-semibold text-white"><Plus size={16} aria-hidden="true" />New lead</button>
      </div>
    </div>
    <div className="flex flex-wrap items-end gap-2">
      <label className="text-xs font-medium text-slate-600">Stage
        <select aria-label="Filter by stage" value={stage} onChange={(e) => { setStage(e.target.value); setPage(1); }} className="focus-ring mt-1 block min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm"><option value="">All stages</option>{LEAD_STAGES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select>
      </label>
      <label className="text-xs font-medium text-slate-600">Country
        <select aria-label="Filter by country" value={country} onChange={(e) => { setCountry(e.target.value); setPage(1); }} className="focus-ring mt-1 block min-h-10 max-w-[200px] rounded-lg border border-slate-300 bg-white px-3 text-sm"><option value="">All countries</option>{COUNTRIES.map((c) => <option key={c} value={c}>{c}</option>)}</select>
      </label>
      <label className="text-xs font-medium text-slate-600">From
        <input aria-label="Created from date" type="date" value={dateFrom} max={dateTo || undefined} onChange={(e) => { setDateFrom(e.target.value); setPage(1); }} className="focus-ring mt-1 block min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm" />
      </label>
      <label className="text-xs font-medium text-slate-600">To
        <input aria-label="Created to date" type="date" value={dateTo} min={dateFrom || undefined} onChange={(e) => { setDateTo(e.target.value); setPage(1); }} className="focus-ring mt-1 block min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm" />
      </label>
      {hasFilters && <button type="button" onClick={() => { setStage(''); setCountry(''); setDateFrom(''); setDateTo(''); setPage(1); }} className="focus-ring min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50">Clear filters</button>}
    </div>
    {notice && <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 ring-1 ring-emerald-200">{notice}</p>}
    {view === 'board'
      ? <PipelineBoard search={query} country={country} dateFrom={dateFrom} dateTo={dateTo} showHeading={false} />
      : <AdminDataTable columns={columns} rows={items} loading={loading} error={error} query={query} onQuery={(v) => { setQuery(v); setPage(1); }} page={page} pages={pages} total={total} onPage={setPage} emptyTitle="No leads found" emptyDescription="Create a lead, import a CSV, or adjust the search and filters." onRetry={() => void load()} rowKey={(lead) => lead.id} />}

    {(dialog === 'create' || dialog === 'edit') && <AccessibleDialog open={Boolean(dialog)} wide title={dialog === 'edit' ? `Edit ${selected?.name ?? 'lead'}` : 'Create Lead'} onClose={() => setDialog(null)}><form onSubmit={save} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="First Name *"><input required value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} autoComplete="given-name" className={inputCls} /></Field>
        <Field label="Last Name *"><input required value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} autoComplete="family-name" className={inputCls} /></Field>
        <Field label="Business Name"><input value={form.businessName} onChange={(e) => setForm({ ...form, businessName: e.target.value })} autoComplete="organization" className={inputCls} /></Field>
        <Field label="Email *"><input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} autoComplete="email" className={inputCls} /></Field>
        <Field label="Phone"><input type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} autoComplete="tel" className={inputCls} /></Field>
        <Field label="Website"><input type="text" inputMode="url" placeholder="https://…" value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} className={inputCls} /></Field>
        <Field label="Country"><select value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} className={inputCls}><option value="">Select country</option>{COUNTRIES.map((c) => <option key={c} value={c}>{c}</option>)}{form.country && !COUNTRIES.includes(form.country as typeof COUNTRIES[number]) && <option value={form.country}>{form.country}</option>}</select></Field>
        <Field label="Source"><select value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} className={inputCls}>{LEAD_SOURCES.map((s) => <option key={s} value={s}>{s}</option>)}</select></Field>
        <Field label="Estimated Budget"><input type="number" min="0" step="any" value={form.estimatedBudget} onChange={(e) => setForm({ ...form, estimatedBudget: e.target.value })} className={inputCls} /></Field>
        <Field label="Next Follow-up"><input type="date" value={form.nextFollowUpAt} onChange={(e) => setForm({ ...form, nextFollowUpAt: e.target.value })} className={inputCls} /></Field>
        {dialog === 'edit' && <Field label="Currency"><input maxLength={3} value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })} className={inputCls} /></Field>}
      </div>
      <fieldset>
        <legend className="text-sm font-medium">Service Interest</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {SERVICE_INTERESTS.map((service) => {
            const checked = form.serviceInterest.includes(service);
            return <label key={service} className={`focus-within:ring-2 focus-within:ring-[#41B349]/40 inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-full border px-3 text-sm ${checked ? 'border-[#1B4E2C] bg-emerald-50 font-semibold text-[#1B4E2C]' : 'border-slate-300 text-slate-700 hover:bg-slate-50'}`}>
              <input type="checkbox" checked={checked} onChange={(e) => setForm({ ...form, serviceInterest: e.target.checked ? [...form.serviceInterest, service] : form.serviceInterest.filter((item) => item !== service) })} className="h-4 w-4 accent-[#1B4E2C]" />
              {service}
            </label>;
          })}
        </div>
      </fieldset>
      <Field label="Notes"><textarea rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inputCls} /></Field>
      <button disabled={busy} className="focus-ring min-h-10 w-full rounded-lg bg-[#1B4E2C] px-4 font-semibold text-white disabled:opacity-60">{busy ? 'Saving…' : dialog === 'edit' ? 'Save lead' : 'Create Lead'}</button>
    </form></AccessibleDialog>}

    {dialog === 'import' && <AccessibleDialog open title="Import Leads from CSV" onClose={() => setDialog(null)}><form onSubmit={importCsv} className="space-y-4">
      <p className="text-sm leading-6 text-slate-600">Upload a CSV with the template columns. Rows that cannot be imported are reported back — nothing is silently dropped.</p>
      <button type="button" onClick={downloadTemplate} className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-[#1B4E2C] hover:bg-emerald-50"><Download size={15} aria-hidden="true" />Download CSV template</button>
      <Field label="CSV file"><input type="file" accept=".csv,text/csv" onChange={(e) => void onCsvFile(e)} className="focus-ring mt-1.5 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-emerald-50 file:px-3 file:py-1.5 file:font-semibold file:text-[#1B4E2C]" /></Field>
      {csvName && <p className="text-sm text-slate-600">Selected: <span className="font-medium text-slate-900">{csvName}</span>{csvText ? ` · ${csvText.split('\n').filter(Boolean).length} lines` : ''}</p>}
      <Field label="Or paste CSV rows"><textarea rows={5} value={csvText} onChange={(e) => { setCsvText(e.target.value); setCsvName(''); setImportResult(null); }} placeholder={CSV_TEMPLATE} className={`${inputCls} font-mono text-xs`} /></Field>
      {importResult && <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
        <p className="font-semibold">Import complete: {importResult.created} created, {importResult.skipped} skipped.</p>
        {importResult.errors.length > 0 && <ul className="mt-2 list-disc space-y-1 pl-5">{importResult.errors.slice(0, 20).map((message, index) => <li key={index}>{message}</li>)}</ul>}
        {importResult.errors.length > 20 && <p className="mt-1 text-xs">…and {importResult.errors.length - 20} more errors.</p>}
      </div>}
      <button disabled={busy || !csvText.trim()} className="focus-ring min-h-10 w-full rounded-lg bg-[#1B4E2C] px-4 font-semibold text-white disabled:opacity-60">{busy ? 'Importing…' : 'Import leads'}</button>
    </form></AccessibleDialog>}

    {dialog === 'detail' && selected && <AccessibleDialog open wide title={selected.name} onClose={() => setDialog(null)}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2"><StatusPill status={stageLabel(selected.status)} />{selected.reference && <span className="font-mono text-xs text-slate-500">{selected.reference}</span>}<span className="text-xs text-slate-500">Created {formatDate(selected.createdAt)}</span></div>
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          {[
            ['Business', leadBusiness(selected) || '—'], ['Email', selected.email], ['Phone', selected.phone || '—'],
            ['Website', selected.website || '—'], ['Country', selected.country || '—'],
            ['Relationship', selected.relationship?.replaceAll('_', ' ') || '—'],
            ['Source', selected.source?.replaceAll('_', ' ') || '—'],
            ['Estimated budget', selected.estimatedBudget != null ? `${selected.currency ?? ''} ${Number(selected.estimatedBudget).toLocaleString()}`.trim() : selected.estimatedValue ? `${selected.currency ?? ''} ${selected.estimatedValue.toLocaleString()}`.trim() : '—'],
            ['Service interest', selected.serviceInterest?.length ? selected.serviceInterest.join(', ') : '—'],
            ['Next follow-up', formatDate(selected.nextFollowUpAt)],
          ].map(([label, value]) => <div key={label} className="rounded-lg bg-slate-50 px-3 py-2"><dt className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</dt><dd className="mt-0.5 break-words font-medium text-slate-900">{value}</dd></div>)}
        </dl>
        {selected.notes && <div><h3 className="text-sm font-semibold">Notes</h3><p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-slate-600">{selected.notes}</p></div>}
        <label className="block max-w-xs text-sm font-medium">Stage<span className="mt-1.5 block">{stageSelect(selected)}</span></label>
        {selected.activity && selected.activity.length > 0 && <div><h3 className="text-sm font-semibold">Activity</h3><ul className="mt-2 divide-y divide-slate-100">{selected.activity.slice(0, 10).map((entry) => <li key={entry.id} className="py-2 text-sm"><span className="font-medium text-slate-900">{entry.message}</span><span className="ml-2 text-xs text-slate-500">{[entry.actorName, formatDate(entry.createdAt)].filter(Boolean).join(' · ')}</span></li>)}</ul></div>}
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => openEdit(selected)} className="focus-ring min-h-10 rounded-lg border border-slate-300 px-4 text-sm font-semibold hover:bg-slate-50">Edit lead</button>
          <button type="button" onClick={() => void convertLead(selected)} className="focus-ring min-h-10 rounded-lg bg-[#1B4E2C] px-4 text-sm font-semibold text-white">Convert to client</button>
        </div>
      </div>
    </AccessibleDialog>}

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
