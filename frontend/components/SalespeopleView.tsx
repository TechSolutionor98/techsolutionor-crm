'use client';

import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { AccessibleDialog } from '@/components/AccessibleDialog';
import { StatusPill } from '@/components/StatusPill';
import { DataTable, EmptyState, ErrorState, Field, LoadingCards, PageHead, StatCards, inputCls, primaryBtn, smallBtn, tdCls } from '@/components/Phase2Shared';
import { crmFetch } from '@/lib/crm-api';
import { formatDate, formatRate } from '@/lib/crm-phase1';
import { errMsg, type SalespeopleData, type Salesperson } from '@/lib/crm-phase2';
import Toast from './Toast';
import { useToast } from '@/lib/use-toast';

const EMPTY = { firstName: '', lastName: '', email: '', phone: '', commissionPercent: '10' };

export function SalespeopleView() {
  const { toast, showToast, clearToast } = useToast();
  const [data, setData] = useState<SalespeopleData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [form, setForm] = useState(EMPTY);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setData(await crmFetch<SalespeopleData>('/salespeople')); }
    catch (cause) { const m = errMsg(cause, 'Salespeople could not be loaded.'); setError(m); showToast(m, 'error'); }
    finally { setLoading(false); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [load]);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!form.firstName.trim()) { showToast('Please enter the first name.', 'error'); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim())) { showToast('Please enter a valid email address.', 'error'); return; }
    const commissionPercent = Number(form.commissionPercent);
    if (!Number.isFinite(commissionPercent) || commissionPercent < 0 || commissionPercent > 100) { showToast('Commission must be between 0 and 100%.', 'error'); return; }
    setBusy(true);
    try {
      await crmFetch('/salespeople', { method: 'POST', body: JSON.stringify({ firstName: form.firstName.trim(), lastName: form.lastName.trim(), email: form.email.trim(), phone: form.phone.trim(), commissionPercent }) });
      setDialog(false); setForm(EMPTY);
      showToast('Salesperson added.', 'success');
      await load();
    } catch (cause) { showToast(errMsg(cause, 'Salesperson could not be added.'), 'error'); }
    finally { setBusy(false); }
  }

  async function toggle(person: Salesperson) {
    const next = person.status === 'active' ? 'inactive' : 'active';
    setBusy(true);
    try {
      await crmFetch(`/salespeople/${person.id}`, { method: 'PATCH', body: JSON.stringify({ status: next }) });
      showToast(next === 'active' ? 'Salesperson activated.' : 'Salesperson deactivated.', 'success');
      await load();
    } catch (cause) { showToast(errMsg(cause, 'Salesperson could not be updated.'), 'error'); }
    finally { setBusy(false); }
  }

  return <div className="space-y-5">
    <Toast message={toast?.message} type={toast?.type} onClose={clearToast} />
    <PageHead eyebrow="Team" title="Salespeople" sub="Salespeople working your pipeline, their leads, and conversions."
      action={<button type="button" onClick={() => setDialog(true)} className={primaryBtn}><Plus size={16} aria-hidden="true" />Add salesperson</button>} />
    {loading && !data ? <LoadingCards />
      : error && !data ? <ErrorState title="Salespeople unavailable" message={error} onRetry={() => void load()} />
      : data && <>
        <StatCards cards={[
          { label: 'Total Salespeople', value: data.cards?.total ?? 0 },
          { label: 'Active', value: data.cards?.active ?? 0 },
          { label: 'Assigned Leads', value: data.cards?.leads ?? 0 },
          { label: 'Converted', value: data.cards?.converted ?? 0 },
        ]} />
        {data.items?.length
          ? <DataTable head={['Salesperson', 'Contact', 'Commission', 'Leads', 'Converted', 'Conversion', 'Status', 'Joined', 'Actions']}>
              {data.items.map((person) => <tr key={person.id} className="hover:bg-slate-50">
                <td className={`${tdCls} font-semibold text-slate-900`}>{[person.firstName, person.lastName].filter(Boolean).join(' ')}</td>
                <td className={tdCls}><p>{person.email}</p><p className="text-xs text-slate-500">{person.phone || '—'}</p></td>
                <td className={`${tdCls} tabular-nums`}>{person.commissionPercent != null ? `${person.commissionPercent}%` : '—'}</td>
                <td className={`${tdCls} tabular-nums`}>{person.leads}</td>
                <td className={`${tdCls} tabular-nums`}>{person.converted}</td>
                <td className={`${tdCls} tabular-nums`}>{formatRate(person.conversionRate, 'auto')}</td>
                <td className={tdCls}><StatusPill status={person.status} /></td>
                <td className={tdCls}>{formatDate(person.joinedAt)}</td>
                <td className={tdCls}><button type="button" disabled={busy} onClick={() => void toggle(person)} className={smallBtn}>{person.status === 'active' ? 'Deactivate' : 'Activate'}</button></td>
              </tr>)}
            </DataTable>
          : <EmptyState title="No salespeople yet" description="Add a salesperson, then assign leads to them from Bulk Operations or the Leads page."
              action={<button type="button" onClick={() => setDialog(true)} className={primaryBtn}><Plus size={16} aria-hidden="true" />Add salesperson</button>} />}
      </>}

    {dialog && <AccessibleDialog open title="Add salesperson" onClose={() => setDialog(false)}>
      <form onSubmit={save} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="First name *"><input required value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} className={inputCls} /></Field>
          <Field label="Last name"><input value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} className={inputCls} /></Field>
          <Field label="Email *"><input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputCls} /></Field>
          <Field label="Phone"><input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className={inputCls} /></Field>
          <Field label="Commission %"><input type="number" min="0" max="100" step="0.5" value={form.commissionPercent} onChange={(e) => setForm({ ...form, commissionPercent: e.target.value })} className={inputCls} /></Field>
        </div>
        <button disabled={busy} className={`${primaryBtn} w-full justify-center`}>{busy ? 'Adding…' : 'Add salesperson'}</button>
      </form>
    </AccessibleDialog>}
  </div>;
}
