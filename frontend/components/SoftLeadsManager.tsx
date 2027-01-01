'use client';

import { useCallback, useEffect, useState } from 'react';
import { ArrowRightCircle, Plus } from 'lucide-react';
import { AdminDataTable, type Column } from '@/components/AdminDataTable';
import { StatusPill } from '@/components/StatusPill';
import { AccessibleDialog } from '@/components/AccessibleDialog';
import { crmFetch, crmQuery } from '@/lib/crm-api';
import { formatDate, formatRate, type SoftLead, type SoftLeadList } from '@/lib/crm-phase1';
import Toast from './Toast';
import { useToast } from '@/lib/use-toast';

type Tab = '' | 'open' | 'converted';
const TABS: Array<{ id: Tab; label: string }> = [
  { id: '', label: 'All' },
  { id: 'open', label: 'Open' },
  { id: 'converted', label: 'Converted' },
];
const EMPTY = { name: '', email: '', phone: '', businessName: '', source: 'manual', note: '' };
const inputCls = 'focus-ring mt-1.5 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm';

export function SoftLeadsManager() {
  const { toast, showToast, clearToast } = useToast();
  const [items, setItems] = useState<SoftLead[]>([]);
  const [total, setTotal] = useState(0);
  const [stats, setStats] = useState<SoftLeadList['stats']>(undefined);
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<Tab>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [dialog, setDialog] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [convertingId, setConvertingId] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const data = await crmFetch<SoftLeadList>(`/soft-leads${crmQuery({ search: query, status: tab })}`);
      setItems(data.items ?? []);
      setTotal(data.total ?? data.items?.length ?? 0);
      if (data.stats) setStats(data.stats);
    } catch (cause) {
      const m = cause instanceof Error ? cause.message : 'Soft leads could not be loaded.';
      setError(m); showToast(m, 'error');
    } finally { setLoading(false); }
  }, [query, tab]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setTimeout(() => void load(), query ? 250 : 0); return () => clearTimeout(t); }, [load, query]);

  async function create(event: React.FormEvent) {
    event.preventDefault();
    if (form.name.trim().length < 2) { showToast('Please enter a name with at least 2 characters.', 'error'); return; }
    if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim())) { showToast('Please enter a valid email address, or leave it blank.', 'error'); return; }
    if (!form.email.trim() && !form.phone.trim()) { showToast('Enter an email or a phone number so this soft lead can be followed up.', 'error'); return; }
    setBusy(true); setNotice('');
    try {
      await crmFetch('/soft-leads', { method: 'POST', body: JSON.stringify({ ...form, name: form.name.trim(), email: form.email.trim() }) });
      setDialog(false); setForm(EMPTY);
      setNotice('Soft lead added.'); showToast('Soft lead added.', 'success');
      await load();
    } catch (cause) { const m = cause instanceof Error ? cause.message : 'Soft lead could not be added.'; setError(m); showToast(m, 'error'); }
    finally { setBusy(false); }
  }

  async function convert(lead: SoftLead) {
    setConvertingId(lead.id); setNotice('');
    try {
      await crmFetch(`/soft-leads/${lead.id}/convert`, { method: 'POST', body: JSON.stringify({}) });
      setNotice(`${lead.name} converted to a full lead.`); showToast(`${lead.name} converted to a full lead.`, 'success');
      await load();
    } catch (cause) { const m = cause instanceof Error ? cause.message : 'Soft lead could not be converted.'; setError(m); showToast(m, 'error'); }
    finally { setConvertingId(''); }
  }

  async function remove(lead: SoftLead) {
    if (!window.confirm(`Delete soft lead ${lead.name}?`)) return;
    setNotice('');
    try {
      await crmFetch(`/soft-leads/${lead.id}`, { method: 'DELETE' });
      setNotice('Soft lead deleted.'); showToast('Soft lead deleted.', 'success');
      await load();
    } catch (cause) { const m = cause instanceof Error ? cause.message : 'Soft lead could not be deleted.'; setError(m); showToast(m, 'error'); }
  }

  const cards = [
    { label: 'Total soft leads', value: stats ? String(stats.total) : '—' },
    { label: 'Converted', value: stats ? String(stats.converted) : '—' },
    { label: 'Conversion rate', value: stats ? formatRate(stats.conversionRate) : '—' },
  ];

  const columns: Column<SoftLead>[] = [
    { key: 'name', label: 'Name', render: (lead) => <div className="max-w-[200px]"><p className="truncate font-semibold text-slate-900">{lead.name}</p>{lead.businessName && <p className="truncate text-xs text-slate-500">{lead.businessName}</p>}</div> },
    { key: 'contact', label: 'Contact', render: (lead) => <div className="max-w-[220px]"><p className="truncate">{lead.email || '—'}</p><p className="truncate text-xs text-slate-500">{lead.phone || '—'}</p></div> },
    { key: 'source', label: 'Source', render: (lead) => lead.source ? <span className="capitalize">{lead.source.replaceAll('_', ' ')}</span> : '—' },
    { key: 'note', label: 'Note', render: (lead) => <p className="max-w-[240px] truncate" title={lead.note}>{lead.note || '—'}</p> },
    { key: 'status', label: 'Status', render: (lead) => <StatusPill status={lead.status === 'converted' ? 'Converted' : 'Open'} /> },
    { key: 'created', label: 'Created', render: (lead) => <span className="whitespace-nowrap">{formatDate(lead.createdAt)}</span> },
    { key: 'actions', label: 'Actions', render: (lead) => (
      <div className="flex flex-wrap items-center gap-1.5">
        {lead.status !== 'converted' && <button type="button" disabled={convertingId === lead.id} onClick={() => void convert(lead)} className="focus-ring inline-flex items-center gap-1 rounded-lg bg-[#1B4E2C] px-2.5 py-1.5 text-xs font-semibold text-white disabled:opacity-60"><ArrowRightCircle size={13} aria-hidden="true" />{convertingId === lead.id ? 'Converting…' : 'Convert'}</button>}
        <button type="button" onClick={() => void remove(lead)} className="focus-ring rounded-lg border border-rose-200 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50">Delete</button>
      </div>) },
  ];

  return <div className="space-y-4">
    <Toast message={toast?.message} type={toast?.type} onClose={clearToast} />
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <p className="text-sm font-medium text-[#1B4E2C]">Sales</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950">Soft Leads</h1>
        <p className="mt-1 text-sm text-slate-600">Early enquiries that are not full pipeline leads yet. Convert one when it is ready.</p>
      </div>
      <button type="button" onClick={() => { setForm(EMPTY); setDialog(true); }} className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#1B4E2C] px-4 text-sm font-semibold text-white"><Plus size={16} aria-hidden="true" />New Soft Lead</button>
    </div>
    <div className="grid gap-3 sm:grid-cols-3">
      {cards.map((card) => <div key={card.label} className="rounded-xl border border-slate-200 bg-white p-5"><p className="text-sm font-medium text-slate-600">{card.label}</p><p className="mt-2 text-3xl font-bold tabular-nums text-slate-950">{card.value}</p></div>)}
    </div>
    <div className="flex flex-wrap gap-1" role="tablist" aria-label="Soft lead status">
      {TABS.map((item) => <button key={item.label} type="button" role="tab" aria-selected={tab === item.id} onClick={() => setTab(item.id)} className={`focus-ring min-h-9 rounded-full px-4 text-sm font-semibold ${tab === item.id ? 'bg-[#1B4E2C] text-white' : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}>{item.label}</button>)}
    </div>
    {notice && <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 ring-1 ring-emerald-200">{notice}</p>}
    <AdminDataTable columns={columns} rows={items} loading={loading} error={error} query={query} onQuery={setQuery} page={1} pages={1} total={total} onPage={() => undefined} emptyTitle="No soft leads found" emptyDescription="Add a soft lead or adjust the search and tab." onRetry={() => void load()} rowKey={(lead) => lead.id} />
    {dialog && <AccessibleDialog open title="New Soft Lead" onClose={() => setDialog(false)}><form onSubmit={create} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-medium">Name *<input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoComplete="name" className={inputCls} /></label>
        <label className="block text-sm font-medium">Business Name<input value={form.businessName} onChange={(e) => setForm({ ...form, businessName: e.target.value })} autoComplete="organization" className={inputCls} /></label>
        <label className="block text-sm font-medium">Email<input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} autoComplete="email" className={inputCls} /></label>
        <label className="block text-sm font-medium">Phone<input type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} autoComplete="tel" className={inputCls} /></label>
        <label className="block text-sm font-medium">Source<select value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} className={inputCls}><option value="manual">Manual</option><option value="referral">Referral</option><option value="website">Website</option><option value="campaign">Campaign</option><option value="other">Other</option></select></label>
      </div>
      <label className="block text-sm font-medium">Note<textarea rows={3} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} className={inputCls} /></label>
      <button disabled={busy} className="focus-ring min-h-10 w-full rounded-lg bg-[#1B4E2C] px-4 font-semibold text-white disabled:opacity-60">{busy ? 'Adding…' : 'Add soft lead'}</button>
    </form></AccessibleDialog>}
  </div>;
}
