'use client';

import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { AdminDataTable, type Column } from '@/components/AdminDataTable';
import { StatusPill } from '@/components/StatusPill';
import { AccessibleDialog } from '@/components/AccessibleDialog';
import { crmFetch, crmQuery, type Paged } from '@/lib/crm-api';
import type { ServiceCatalogItem } from '@/shared/crm-contracts';
import Toast from './Toast';
import { useToast } from '@/lib/use-toast';

type Form = { name: string; description: string; category: string; pricingModel: string; price: string; currency: string; status: string };
const EMPTY: Form = { name: '', description: '', category: 'General', pricingModel: 'fixed', price: '0', currency: 'USD', status: 'active' };

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block text-sm font-medium">{label}{children}</label>;
}
const inputCls = 'focus-ring mt-1.5 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm';

export function ServiceCatalogManager() {
  const { toast, showToast, clearToast } = useToast();
  const [items, setItems] = useState<ServiceCatalogItem[]>([]);
  const [page, setPage] = useState(1); const [pages, setPages] = useState(1); const [total, setTotal] = useState(0);
  const [query, setQuery] = useState(''); const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true); const [error, setError] = useState(''); const [notice, setNotice] = useState('');
  const [dialog, setDialog] = useState<'create' | 'edit' | null>(null); const [selected, setSelected] = useState<ServiceCatalogItem | null>(null);
  const [form, setForm] = useState<Form>(EMPTY); const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const data = await crmFetch<Paged<ServiceCatalogItem>>(`/services${crmQuery({ page, limit: 20, q: query, status })}`);
      setItems(data.items); setPages(data.pages); setTotal(data.total);
    } catch (cause) { const m = cause instanceof Error ? cause.message : 'Services could not be loaded.'; setError(m); showToast(m, 'error'); }
    finally { setLoading(false); }
  }, [page, query, status]);
  useEffect(() => { const t = setTimeout(() => void load(), query ? 250 : 0); return () => clearTimeout(t); }, [load, query]);

  function openCreate() { setForm(EMPTY); setDialog('create'); }
  function openEdit(service: ServiceCatalogItem) { setSelected(service); setForm({ name: service.name, description: service.description, category: service.category, pricingModel: service.pricingModel, price: String(service.price), currency: service.currency, status: service.status }); setDialog('edit'); }
  async function run(fn: () => Promise<unknown>, success: string, fail: string) {
    setBusy(true); setNotice('');
    try { await fn(); setDialog(null); setNotice(success); showToast(success, 'success'); await load(); }
    catch (cause) { const m = cause instanceof Error ? cause.message : fail; setError(m); showToast(m, 'error'); }
    finally { setBusy(false); }
  }
  async function save(event: React.FormEvent) {
    event.preventDefault();
    setError(''); setNotice('');
    if (form.name.trim().length < 2) { showToast('Please enter a service name with at least 2 characters.', 'error'); return; }
    if (form.category.trim().length < 2) { showToast('Please enter a category for this service.', 'error'); return; }
    const price = Number(form.price || 0);
    if (Number.isNaN(price) || price < 0) { showToast('Price must be a number that is zero or higher.', 'error'); return; }
    if (form.currency.trim().length !== 3) { showToast('Currency must be a 3-letter code, for example USD.', 'error'); return; }
    const body = JSON.stringify({ name: form.name, description: form.description, category: form.category, pricingModel: form.pricingModel, price: Number(form.price || 0), currency: form.currency.toUpperCase(), status: form.status });
    if (dialog === 'edit' && selected) void run(() => crmFetch(`/services/${selected.id}`, { method: 'PATCH', body }), 'Service updated.', 'Service could not be updated.');
    else void run(() => crmFetch('/services', { method: 'POST', body }), 'Service created.', 'Service could not be created.');
  }
  async function toggleStatus(service: ServiceCatalogItem) {
    const status = service.status === 'active' ? 'inactive' : 'active';
    void run(() => crmFetch(`/services/${service.id}`, { method: 'PATCH', body: JSON.stringify({ status }) }), status === 'active' ? 'Service activated.' : 'Service deactivated.', 'Service status could not be changed.');
  }
  async function removeService(service: ServiceCatalogItem) { if (window.confirm(`Delete service ${service.name}?`)) void run(() => crmFetch(`/services/${service.id}`, { method: 'DELETE' }), 'Service deleted.', 'Service could not be deleted.'); }

  const columns: Column<ServiceCatalogItem>[] = [
    { key: 'name', label: 'Service', render: (service) => <div><p className="font-semibold text-slate-900">{service.name}</p><p className="text-xs text-slate-500">{service.description || 'No description'}</p></div> },
    { key: 'category', label: 'Category', render: (service) => service.category },
    { key: 'pricingModel', label: 'Pricing', render: (service) => `${service.pricingModel} · ${service.currency} ${service.price.toLocaleString()}` },
    { key: 'status', label: 'Status', render: (service) => <StatusPill status={service.status} /> },
    { key: 'actions', label: 'Actions', render: (service) => (
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" onClick={() => openEdit(service)} className="focus-ring rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-50">Edit</button>
        <button type="button" onClick={() => void toggleStatus(service)} className="focus-ring rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-50">{service.status === 'active' ? 'Deactivate' : 'Activate'}</button>
        <button type="button" onClick={() => void removeService(service)} className="focus-ring rounded-lg border border-rose-200 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50">Delete</button>
      </div>) },
  ];

  return <div className="space-y-4">
    <Toast message={toast?.message} type={toast?.type} onClose={clearToast} />
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h1 className="text-xl font-semibold">Service catalog</h1><p className="text-sm text-slate-500">Central services available across the CRM.</p></div>
      <button type="button" onClick={openCreate} className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#1B4E2C] px-4 text-sm font-semibold text-white"><Plus size={16} aria-hidden="true" />New service</button>
    </div>
    <select aria-label="Filter by status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="focus-ring min-h-10 rounded-lg border border-slate-300 px-3 text-sm"><option value="">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></select>
    {notice && <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 ring-1 ring-emerald-200">{notice}</p>}
    <AdminDataTable columns={columns} rows={items} loading={loading} error={error} query={query} onQuery={(v) => { setQuery(v); setPage(1); }} page={page} pages={pages} total={total} onPage={setPage} emptyTitle="No services found" emptyDescription="Create a service or adjust the search and filters." onRetry={() => void load()} rowKey={(service) => service.id} />
    {(dialog === 'create' || dialog === 'edit') && <AccessibleDialog open={Boolean(dialog)} title={dialog === 'edit' ? `Edit ${selected?.name ?? 'service'}` : 'New service'} onClose={() => setDialog(null)}><form onSubmit={save} className="space-y-4">
      <Field label="Name"><input required minLength={2} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} /></Field>
      <Field label="Description"><textarea rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={inputCls} /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Category"><input required minLength={2} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className={inputCls} /></Field>
        <Field label="Pricing model"><select value={form.pricingModel} onChange={(e) => setForm({ ...form, pricingModel: e.target.value })} className={inputCls}><option value="fixed">Fixed</option><option value="hourly">Hourly</option><option value="monthly">Monthly</option><option value="custom">Custom</option></select></Field>
        <Field label="Price"><input type="number" min="0" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} className={inputCls} /></Field>
        <Field label="Currency"><input maxLength={3} value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })} className={inputCls} /></Field>
        <Field label="Status"><select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className={inputCls}><option value="active">Active</option><option value="inactive">Inactive</option></select></Field>
      </div>
      <button disabled={busy} className="focus-ring min-h-10 w-full rounded-lg bg-[#1B4E2C] px-4 font-semibold text-white disabled:opacity-60">{busy ? 'Saving…' : 'Save service'}</button>
    </form></AccessibleDialog>}
  </div>;
}