'use client';

import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { AccessibleDialog } from '@/components/AccessibleDialog';
import { StatusPill } from '@/components/StatusPill';
import { DataTable, EmptyState, ErrorState, Field, LoadingCards, PageHead, StatCards, filterCls, inputCls, primaryBtn, smallBtn, tdCls } from '@/components/Phase2Shared';
import { crmFetch, crmQuery, type Paged } from '@/lib/crm-api';
import { formatDate } from '@/lib/crm-phase1';
import { CURRENCIES, INVOICE_STATUSES, errMsg, formatMoney, statusLabel, type ClientRow, type Invoice, type RevenueData, type RevenueWindows } from '@/lib/crm-phase2';
import Toast from './Toast';
import { useToast } from '@/lib/use-toast';

const WINDOWS: Array<{ key: keyof RevenueWindows; label: string }> = [
  { key: 'today', label: 'Today' }, { key: 'week', label: 'This Week' },
  { key: 'month', label: 'This Month' }, { key: 'allTime', label: 'All Time' },
];

type InvoiceForm = { clientId: string; amount: string; currency: string; status: string; issuedAt: string; paidAt: string; notes: string };
const EMPTY_FORM: InvoiceForm = { clientId: '', amount: '', currency: 'USD', status: 'pending', issuedAt: '', paidAt: '', notes: '' };

export function RevenueView() {
  const { toast, showToast, clearToast } = useToast();
  const [data, setData] = useState<RevenueData | null>(null);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [clients, setClients] = useState<ClientRow[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [form, setForm] = useState<InvoiceForm>(EMPTY_FORM);

  const loadInvoices = useCallback(async () => {
    const result = await crmFetch<{ items: Invoice[] } | Invoice[]>(`/invoices${crmQuery({ status: statusFilter })}`);
    setInvoices(Array.isArray(result) ? result : result.items ?? []);
  }, [statusFilter]);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [revenue] = await Promise.all([crmFetch<RevenueData>('/revenue'), loadInvoices()]);
      setData(revenue);
    } catch (cause) {
      const m = errMsg(cause, 'Revenue could not be loaded.');
      setError(m); showToast(m, 'error');
    } finally { setLoading(false); }
  }, [loadInvoices]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [load]);

  async function openAdd() {
    setForm(EMPTY_FORM); setDialog(true);
    if (!clients.length) {
      try {
        const result = await crmFetch<Paged<ClientRow>>(`/clients${crmQuery({ page: 1, limit: 100 })}`);
        setClients(result.items ?? []);
      } catch (cause) { showToast(errMsg(cause, 'Clients could not be loaded for the invoice form.'), 'error'); }
    }
  }

  async function run(fn: () => Promise<unknown>, success: string, fail: string) {
    setBusy(true);
    try { await fn(); showToast(success, 'success'); await load(); }
    catch (cause) { showToast(errMsg(cause, fail), 'error'); }
    finally { setBusy(false); }
  }

  async function saveInvoice(event: React.FormEvent) {
    event.preventDefault();
    const amount = Number(form.amount);
    if (!form.clientId) { showToast('Please select a client.', 'error'); return; }
    if (!Number.isFinite(amount) || amount <= 0) { showToast('Please enter an amount greater than 0.', 'error'); return; }
    const body = JSON.stringify({
      clientId: form.clientId, amount, currency: form.currency, status: form.status,
      issuedAt: form.issuedAt || undefined,
      paidAt: form.status === 'paid' ? (form.paidAt || new Date().toISOString().slice(0, 10)) : (form.paidAt || undefined),
      notes: form.notes.trim() || undefined,
    });
    setBusy(true);
    try {
      await crmFetch('/invoices', { method: 'POST', body });
      setDialog(false); showToast('Invoice added.', 'success'); await load();
    } catch (cause) { showToast(errMsg(cause, 'Invoice could not be added.'), 'error'); }
    finally { setBusy(false); }
  }

  const currencies = data?.cardsByCurrency ? Object.entries(data.cardsByCurrency).filter(([, w]) => w.allTime || w.today || w.week || w.month) : [];
  const multiCurrency = currencies.length > 1;
  const mainCurrency = data?.currency || currencies[0]?.[0] || 'USD';
  const commission = data?.commission;

  return <div className="space-y-5">
    <Toast message={toast?.message} type={toast?.type} onClose={clearToast} />
    <PageHead eyebrow="Clients" title="Revenue" sub="Paid invoice revenue in your scope, your commission estimate, and your invoices."
      action={<button type="button" onClick={() => void openAdd()} className={primaryBtn}><Plus size={16} aria-hidden="true" />Add invoice</button>} />
    {loading && !data ? <LoadingCards />
      : error && !data ? <ErrorState title="Revenue unavailable" message={error} onRetry={() => void load()} />
      : data && <>
        {multiCurrency
          ? currencies.map(([currency, windows]) => <section key={currency} className="space-y-2">
              <h2 className="text-sm font-semibold text-slate-700">Revenue in {currency}</h2>
              <StatCards cards={WINDOWS.map((w) => ({ label: w.label, value: formatMoney(windows[w.key], currency) }))} />
            </section>)
          : <StatCards cards={WINDOWS.map((w) => ({ label: w.label, value: formatMoney(data.cards?.[w.key], mainCurrency) }))} />}

        {commission && <section className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-semibold text-slate-950">Commission earned <span className="text-xs font-medium uppercase tracking-wide text-emerald-800">(estimate)</span></h2>
            {commission.commissionPercent != null && <p className="text-sm text-slate-600">Your rate: {commission.commissionPercent}%</p>}
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <div><p className="text-xs font-medium text-slate-500">From your own clients</p><p className="mt-1 text-xl font-bold tabular-nums">{formatMoney(commission.ownEarned, commission.currency || mainCurrency)}</p></div>
            <div><p className="text-xs font-medium text-slate-500">Override from your network</p><p className="mt-1 text-xl font-bold tabular-nums">{formatMoney(commission.overrideEarned, commission.currency || mainCurrency)}</p></div>
            <div><p className="text-xs font-medium text-slate-500">Total estimate</p><p className="mt-1 text-xl font-bold tabular-nums text-[#1B4E2C]">{formatMoney(commission.totalEarned, commission.currency || mainCurrency)}</p></div>
          </div>
          <p className="mt-3 text-xs text-slate-500">Estimate based on paid invoices. Final payout is confirmed by Tech Solutionor.</p>
        </section>}

        <section className="space-y-3">
          <h2 className="font-semibold text-slate-950">Revenue by client</h2>
          {data.perClient?.length
            ? <DataTable head={['Client', 'Today', 'This Week', 'This Month', 'All Time']}>
                {data.perClient.map((row) => <tr key={row.clientId} className="hover:bg-slate-50">
                  <td className={`${tdCls} font-semibold text-slate-900`}>{row.clientName}</td>
                  {WINDOWS.map((w) => <td key={w.key} className={`${tdCls} tabular-nums`}>{formatMoney(row[w.key], row.currency || mainCurrency)}</td>)}
                </tr>)}
              </DataTable>
            : <EmptyState title="No client revenue yet" description="Paid invoices will appear here grouped by client. Add an invoice to record your first revenue." />}
        </section>

        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-semibold text-slate-950">Invoices</h2>
            <select aria-label="Filter invoices by status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={filterCls}>
              <option value="">All statuses</option>
              {INVOICE_STATUSES.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
            </select>
          </div>
          {invoices.length
            ? <DataTable head={['Client', 'Amount', 'Status', 'Issued', 'Paid', 'Actions']}>
                {invoices.map((invoice) => <tr key={invoice.id} className="hover:bg-slate-50">
                  <td className={tdCls}><p className="font-semibold text-slate-900">{invoice.clientName || 'Client'}</p>{invoice.projectName && <p className="text-xs text-slate-500">{invoice.projectName}</p>}{invoice.notes && <p className="max-w-xs truncate text-xs text-slate-500" title={invoice.notes}>{invoice.notes}</p>}</td>
                  <td className={`${tdCls} font-semibold tabular-nums`}>{formatMoney(invoice.amount, invoice.currency)}</td>
                  <td className={tdCls}><StatusPill status={invoice.status} /></td>
                  <td className={tdCls}>{formatDate(invoice.issuedAt)}</td>
                  <td className={tdCls}>{formatDate(invoice.paidAt)}</td>
                  <td className={tdCls}><div className="flex flex-wrap gap-1.5">
                    {invoice.status !== 'paid' && <button type="button" disabled={busy} onClick={() => void run(() => crmFetch(`/invoices/${invoice.id}`, { method: 'PATCH', body: JSON.stringify({ status: 'paid', paidAt: new Date().toISOString().slice(0, 10) }) }), 'Invoice marked paid.', 'Invoice could not be updated.')} className={smallBtn}>Mark paid</button>}
                    <button type="button" disabled={busy} onClick={() => { if (window.confirm('Delete this invoice?')) void run(() => crmFetch(`/invoices/${invoice.id}`, { method: 'DELETE' }), 'Invoice deleted.', 'Invoice could not be deleted.'); }} className="focus-ring rounded-lg border border-rose-200 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-60">Delete</button>
                  </div></td>
                </tr>)}
              </DataTable>
            : <EmptyState title={statusFilter ? 'No invoices with this status' : 'No invoices yet'} description={statusFilter ? 'Try a different status filter.' : 'Record a client invoice to start tracking revenue and commission.'}
                action={!statusFilter && <button type="button" onClick={() => void openAdd()} className={primaryBtn}><Plus size={16} aria-hidden="true" />Add invoice</button>} />}
        </section>
      </>}

    {dialog && <AccessibleDialog open title="Add invoice" onClose={() => setDialog(false)}>
      <form onSubmit={saveInvoice} className="space-y-4">
        <Field label="Client *">
          <select required value={form.clientId} onChange={(e) => setForm({ ...form, clientId: e.target.value })} className={inputCls}>
            <option value="">Select a client…</option>
            {clients.map((client) => <option key={client.id} value={client.id}>{client.name}{client.company ? ` — ${client.company}` : ''}</option>)}
          </select>
        </Field>
        {!clients.length && <p className="text-sm text-slate-500">No clients loaded yet — create a client first, then add its invoice.</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Amount *"><input required type="number" min="0" step="0.01" inputMode="decimal" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className={inputCls} /></Field>
          <Field label="Currency"><select value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })} className={inputCls}>{CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}</select></Field>
          <Field label="Status"><select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className={inputCls}>{INVOICE_STATUSES.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}</select></Field>
          <Field label="Issued date"><input type="date" value={form.issuedAt} onChange={(e) => setForm({ ...form, issuedAt: e.target.value })} className={inputCls} /></Field>
          <Field label="Paid date"><input type="date" value={form.paidAt} onChange={(e) => setForm({ ...form, paidAt: e.target.value })} className={inputCls} /></Field>
        </div>
        <Field label="Notes"><textarea rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inputCls} /></Field>
        <button disabled={busy} className={`${primaryBtn} w-full justify-center`}>{busy ? 'Saving…' : 'Add invoice'}</button>
      </form>
    </AccessibleDialog>}
  </div>;
}
