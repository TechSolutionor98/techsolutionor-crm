'use client';

import { useCallback, useEffect, useState } from 'react';
import { Copy, Plus } from 'lucide-react';
import { AccessibleDialog } from '@/components/AccessibleDialog';
import { StatusPill } from '@/components/StatusPill';
import { DataTable, EmptyState, ErrorState, Field, LoadingCards, PageHead, StatCards, inputCls, primaryBtn, smallBtn, tdCls } from '@/components/Phase2Shared';
import { crmFetch } from '@/lib/crm-api';
import { formatDate } from '@/lib/crm-phase1';
import { errMsg, type Affiliate, type AffiliatesData } from '@/lib/crm-phase2';
import Toast from './Toast';
import { useToast } from '@/lib/use-toast';

export function AffiliatesView() {
  const { toast, showToast, clearToast } = useToast();
  const [data, setData] = useState<AffiliatesData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', commissionPercent: '10', notes: '' });

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setData(await crmFetch<AffiliatesData>('/affiliates')); }
    catch (cause) { const m = errMsg(cause, 'Affiliates could not be loaded.'); setError(m); showToast(m, 'error'); }
    finally { setLoading(false); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [load]);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (form.name.trim().length < 2) { showToast('Please enter the affiliate name.', 'error'); return; }
    if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim())) { showToast('Please enter a valid email address.', 'error'); return; }
    const commissionPercent = Number(form.commissionPercent);
    if (!Number.isFinite(commissionPercent) || commissionPercent < 0 || commissionPercent > 100) { showToast('Commission must be between 0 and 100%.', 'error'); return; }
    setBusy(true);
    try {
      await crmFetch('/affiliates', { method: 'POST', body: JSON.stringify({ name: form.name.trim(), email: form.email.trim() || undefined, commissionPercent, notes: form.notes.trim() || undefined }) });
      setDialog(false); setForm({ name: '', email: '', commissionPercent: '10', notes: '' });
      showToast('Affiliate created. Their referral link is ready to copy.', 'success');
      await load();
    } catch (cause) { showToast(errMsg(cause, 'Affiliate could not be created.'), 'error'); }
    finally { setBusy(false); }
  }

  async function toggle(affiliate: Affiliate) {
    const next = affiliate.status === 'active' ? 'disabled' : 'active';
    setBusy(true);
    try {
      await crmFetch(`/affiliates/${affiliate.id}`, { method: 'PATCH', body: JSON.stringify({ status: next }) });
      showToast(next === 'active' ? 'Affiliate link enabled.' : 'Affiliate link disabled.', 'success');
      await load();
    } catch (cause) { showToast(errMsg(cause, 'Affiliate could not be updated.'), 'error'); }
    finally { setBusy(false); }
  }

  async function copyLink(affiliate: Affiliate) {
    const link = `${window.location.origin}/referral/${affiliate.code}`;
    try { await navigator.clipboard.writeText(link); showToast('Referral link copied.', 'success'); }
    catch { showToast(`Copy this link manually: ${link}`, 'info'); }
  }

  return <div className="space-y-5">
    <Toast message={toast?.message} type={toast?.type} onClose={clearToast} />
    <PageHead eyebrow="Team" title="Affiliates" sub="Affiliate partners, their referral links, signups, and clients."
      action={<button type="button" onClick={() => setDialog(true)} className={primaryBtn}><Plus size={16} aria-hidden="true" />New affiliate</button>} />
    {loading && !data ? <LoadingCards />
      : error && !data ? <ErrorState title="Affiliates unavailable" message={error} onRetry={() => void load()} />
      : data && <>
        <StatCards cards={[
          { label: 'Total Links', value: data.cards?.totalLinks ?? 0 },
          { label: 'Active Links', value: data.cards?.activeLinks ?? 0 },
          { label: 'Total Signups', value: data.cards?.totalSignups ?? 0 },
          { label: 'Total Clients', value: data.cards?.totalClients ?? 0 },
        ]} />
        {data.items?.length
          ? <DataTable head={['Affiliate', 'Code', 'Commission', 'Signups', 'Clients', 'Status', 'Created', 'Actions']}>
              {data.items.map((affiliate) => <tr key={affiliate.id} className="hover:bg-slate-50">
                <td className={tdCls}><p className="font-semibold text-slate-900">{affiliate.name}</p><p className="text-xs text-slate-500">{affiliate.email || '—'}</p></td>
                <td className={`${tdCls} font-mono text-xs`}>{affiliate.code}</td>
                <td className={`${tdCls} tabular-nums`}>{affiliate.commissionPercent}%</td>
                <td className={`${tdCls} tabular-nums`}>{affiliate.signups}</td>
                <td className={`${tdCls} tabular-nums`}>{affiliate.clients}</td>
                <td className={tdCls}><StatusPill status={affiliate.status} /></td>
                <td className={tdCls}>{formatDate(affiliate.createdAt)}</td>
                <td className={tdCls}><div className="flex flex-wrap gap-1.5">
                  <button type="button" onClick={() => void copyLink(affiliate)} className={`${smallBtn} inline-flex items-center gap-1`}><Copy size={13} aria-hidden="true" />Copy link</button>
                  <button type="button" disabled={busy} onClick={() => void toggle(affiliate)} className={smallBtn}>{affiliate.status === 'active' ? 'Disable' : 'Enable'}</button>
                </div></td>
              </tr>)}
            </DataTable>
          : <EmptyState title="No affiliates yet" description="Create an affiliate to get a referral link they can share. Signups and clients from that link will be tracked here."
              action={<button type="button" onClick={() => setDialog(true)} className={primaryBtn}><Plus size={16} aria-hidden="true" />New affiliate</button>} />}
      </>}

    {dialog && <AccessibleDialog open title="New affiliate" onClose={() => setDialog(false)}>
      <form onSubmit={save} className="space-y-4">
        <Field label="Name *"><input required minLength={2} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} /></Field>
        <Field label="Email"><input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputCls} /></Field>
        <Field label="Commission %"><input type="number" min="0" max="100" step="0.5" value={form.commissionPercent} onChange={(e) => setForm({ ...form, commissionPercent: e.target.value })} className={inputCls} /></Field>
        <Field label="Notes"><textarea rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inputCls} /></Field>
        <button disabled={busy} className={`${primaryBtn} w-full justify-center`}>{busy ? 'Creating…' : 'Create affiliate'}</button>
      </form>
    </AccessibleDialog>}
  </div>;
}
