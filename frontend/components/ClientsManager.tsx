'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import { AdminDataTable, type Column } from '@/components/AdminDataTable';
import { StatusPill } from '@/components/StatusPill';
import { AccessibleDialog } from '@/components/AccessibleDialog';
import { crmFetch, crmQuery, type Paged } from '@/lib/crm-api';
import { LEAD_SOURCES, type Client, type Lead, type Proposal, type Project } from '@/shared/crm-contracts';
import { formatDate } from '@/lib/crm-phase1';
import { formatMoney, statusLabel } from '@/lib/crm-phase2';
import Toast from './Toast';
import { useToast } from '@/lib/use-toast';

type Form = { name: string; email: string; phone: string; company: string; country: string; address: string; source: string; status: string; notes: string };
const EMPTY: Form = { name: '', email: '', phone: '', company: '', country: '', address: '', source: 'manual', status: 'active', notes: '' };
type ClientRow = Client & { projectsCount?: number; revenueTotal?: number; revenueCurrency?: string; relation?: string };
type Detail = { client: Client; projects: Project[]; proposals: Proposal[]; leads: Lead[] };

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block text-sm font-medium">{label}{children}</label>;
}
const inputCls = 'focus-ring mt-1.5 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm';

export function ClientsManager({ base }: { base?: '/agent' | '/sub-agent' } = {}) {
  const { toast, showToast, clearToast } = useToast();
  const [items, setItems] = useState<ClientRow[]>([]);
  const [page, setPage] = useState(1); const [pages, setPages] = useState(1); const [total, setTotal] = useState(0);
  const [query, setQuery] = useState(''); const [status, setStatus] = useState(''); const [relation, setRelation] = useState('all');
  const [loading, setLoading] = useState(true); const [error, setError] = useState(''); const [notice, setNotice] = useState('');
  const [dialog, setDialog] = useState<'create' | 'edit' | 'detail' | null>(null);
  const [selected, setSelected] = useState<Client | null>(null); const [detail, setDetail] = useState<Detail | null>(null);
  const [form, setForm] = useState<Form>(EMPTY); const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const data = await crmFetch<Paged<ClientRow>>(`/clients${crmQuery({ page, limit: 20, search: query, status, relation })}`);
      setItems(data.items); setPages(data.pages); setTotal(data.total);
    } catch (cause) { const m = cause instanceof Error ? cause.message : 'Clients could not be loaded.'; setError(m); showToast(m, 'error'); }
    finally { setLoading(false); }
  }, [page, query, status, relation]);
  useEffect(() => { const t = setTimeout(() => void load(), query ? 250 : 0); return () => clearTimeout(t); }, [load, query]);

  function openCreate() { setForm(EMPTY); setDialog('create'); }
  function openEdit(client: Client) { setSelected(client); setForm({ name: client.name, email: client.email, phone: client.phone, company: client.company, country: client.country, address: client.address, source: client.source, status: client.status, notes: client.notes }); setDialog('edit'); }
  async function openDetail(client: Client) {
    setSelected(client); setDetail(null); setDialog('detail');
    try { setDetail(await crmFetch<Detail>(`/clients/${client.id}/detail`)); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Client details could not be loaded.'); }
  }
  async function run(fn: () => Promise<unknown>, success: string, fail: string) {
    setBusy(true); setNotice('');
    try { await fn(); setDialog(null); setNotice(success); showToast(success, 'success'); await load(); }
    catch (cause) { const m = cause instanceof Error ? cause.message : fail; setError(m); showToast(m, 'error'); }
    finally { setBusy(false); }
  }
  async function save(event: React.FormEvent) {
    event.preventDefault();
    setError(''); setNotice('');
    if (form.name.trim().length < 2) { showToast('Please enter a client name with at least 2 characters.', 'error'); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim())) { showToast('Please enter a valid email address.', 'error'); return; }
    const body = JSON.stringify({ ...form, name: form.name.trim(), email: form.email.trim(), source: form.source, status: form.status });
    if (dialog === 'edit' && selected) void run(() => crmFetch(`/clients/${selected.id}`, { method: 'PATCH', body }), 'Client updated.', 'Client could not be updated.');
    else void run(() => crmFetch('/clients', { method: 'POST', body }), 'Client created.', 'Client could not be created.');
  }
  async function removeClient(client: Client) { if (window.confirm(`Delete client ${client.reference}?`)) void run(() => crmFetch(`/clients/${client.id}`, { method: 'DELETE' }), 'Client deleted.', 'Client could not be deleted.'); }

  const columns: Column<ClientRow>[] = [
    { key: 'name', label: 'Client', render: (client) => <div><p className="font-semibold text-slate-900">{client.name}</p><p className="text-xs text-slate-500">{client.reference} · {client.company || 'No company'}{client.relation ? ` · ${statusLabel(client.relation)}` : ''}</p></div> },
    { key: 'email', label: 'Contact', render: (client) => <div><p>{client.email}</p><p className="text-xs text-slate-500">{client.phone || '—'}{client.country ? ` · ${client.country}` : ''}</p></div> },
    { key: 'projects', label: 'Projects', render: (client) => <span className="tabular-nums">{client.projectsCount ?? 0}</span> },
    { key: 'revenue', label: 'Revenue', render: (client) => <span className="font-semibold tabular-nums">{formatMoney(client.revenueTotal, client.revenueCurrency || 'USD')}</span> },
    { key: 'status', label: 'Status', render: (client) => <StatusPill status={client.status} /> },
    { key: 'joined', label: 'Joined', render: (client) => formatDate(client.createdAt) },
    { key: 'actions', label: 'Actions', render: (client) => (
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" onClick={() => void openDetail(client)} className="focus-ring rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-50">Details</button>
        <button type="button" onClick={() => openEdit(client)} className="focus-ring rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-50">Edit</button>
        <button type="button" onClick={() => void removeClient(client)} className="focus-ring rounded-lg border border-rose-200 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50">Delete</button>
      </div>) },
  ];

  return <div className="space-y-4">
    <Toast message={toast?.message} type={toast?.type} onClose={clearToast} />
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h1 className="text-xl font-semibold">Clients</h1><p className="text-sm text-slate-500">Clients within your authorized scope.</p></div>
      <button type="button" onClick={openCreate} className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#1B4E2C] px-4 text-sm font-semibold text-white"><Plus size={16} aria-hidden="true" />New client</button>
    </div>
    <div className="flex flex-wrap gap-2"><select aria-label="Filter by relation" value={relation} onChange={(e) => { setRelation(e.target.value); setPage(1); }} className="focus-ring min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm"><option value="all">All relations</option><option value="direct">Direct</option><option value="sub_agent">Sub-Agent</option><option value="affiliate">Affiliate</option></select><select aria-label="Filter by status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="focus-ring min-h-10 rounded-lg border border-slate-300 px-3 text-sm"><option value="">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></select></div>
    {notice && <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 ring-1 ring-emerald-200">{notice}</p>}
    <AdminDataTable columns={columns} rows={items} loading={loading} error={error} query={query} onQuery={(v) => { setQuery(v); setPage(1); }} page={page} pages={pages} total={total} onPage={setPage} emptyTitle="No clients found" emptyDescription="Create a client or adjust the search and filters." onRetry={() => void load()} rowKey={(client) => client.id} />
    {base && !loading && !error && items.length === 0 && <section className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-5 text-center"><p className="font-semibold text-slate-900">Grow your client list</p><p className="mx-auto mt-1 max-w-md text-sm text-slate-600">Share your referral link — businesses that sign up through it become your leads, then your clients.</p><Link href={`${base}/referral`} className="focus-ring mt-4 inline-flex min-h-10 items-center rounded-lg bg-[#1B4E2C] px-4 text-sm font-semibold text-white">Open my referral link</Link></section>}
    {(dialog === 'create' || dialog === 'edit') && <AccessibleDialog open={Boolean(dialog)} title={dialog === 'edit' ? `Edit ${selected?.name ?? 'client'}` : 'New client'} onClose={() => setDialog(null)}><form onSubmit={save} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name"><input required minLength={2} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} /></Field>
        <Field label="Email"><input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputCls} /></Field>
        <Field label="Phone"><input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className={inputCls} /></Field>
        <Field label="Company"><input value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} className={inputCls} /></Field>
        <Field label="Country"><input value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} className={inputCls} /></Field>
        <Field label="Source"><select value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} className={inputCls}>{LEAD_SOURCES.map((s) => <option key={s} value={s}>{s}</option>)}</select></Field>
        <Field label="Status"><select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className={inputCls}><option value="active">Active</option><option value="inactive">Inactive</option></select></Field>
      </div>
      <Field label="Address"><textarea rows={2} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className={inputCls} /></Field>
      <Field label="Notes"><textarea rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inputCls} /></Field>
      <button disabled={busy} className="focus-ring min-h-10 w-full rounded-lg bg-[#1B4E2C] px-4 font-semibold text-white disabled:opacity-60">{busy ? 'Saving…' : 'Save client'}</button>
    </form></AccessibleDialog>}
    {dialog === 'detail' && selected && <AccessibleDialog open={Boolean(dialog)} wide title={`Client ${selected.name}`} onClose={() => setDialog(null)}><div className="space-y-5">
      <div className="rounded-lg border border-slate-200 p-4 text-sm"><p className="font-semibold">{selected.name}</p><p className="text-slate-600">{selected.email} · {selected.phone || '—'}</p><p className="text-slate-600">{selected.address || 'No address'}</p></div>
      <section><h3 className="mb-2 text-sm font-semibold">Projects</h3>{detail ? (detail.projects.length ? <ul className="space-y-2">{detail.projects.map((project) => <li key={project.id} className="rounded-lg border border-slate-200 p-3 text-sm"><p className="font-medium">{project.name}</p><p className="text-xs text-slate-500">{project.reference} · {project.status} · {project.progress}%</p></li>)}</ul> : <p className="text-sm text-slate-500">No projects.</p>) : <p className="text-sm text-slate-500">Loading…</p>}</section>
      <section><h3 className="mb-2 text-sm font-semibold">Proposals</h3>{detail ? (detail.proposals.length ? <ul className="space-y-2">{detail.proposals.map((proposal) => <li key={proposal.id} className="rounded-lg border border-slate-200 p-3 text-sm"><p className="font-medium">{proposal.title}</p><p className="text-xs text-slate-500">{proposal.reference} · {proposal.status} · {proposal.currency} {proposal.amount.toLocaleString()}</p></li>)}</ul> : <p className="text-sm text-slate-500">No proposals.</p>) : <p className="text-sm text-slate-500">Loading…</p>}</section>
      <section><h3 className="mb-2 text-sm font-semibold">Related leads</h3>{detail ? (detail.leads.length ? <ul className="space-y-2">{detail.leads.map((lead) => <li key={lead.id} className="rounded-lg border border-slate-200 p-3 text-sm"><p className="font-medium">{lead.name}</p><p className="text-xs text-slate-500">{lead.reference} · {lead.status}</p></li>)}</ul> : <p className="text-sm text-slate-500">No leads.</p>) : <p className="text-sm text-slate-500">Loading…</p>}</section>
    </div></AccessibleDialog>}
  </div>;
}