'use client';

import { useCallback, useEffect, useState } from 'react';
import { Ban, CalendarClock, CheckCircle2, Clock, Copy, Eye, Mail, MailPlus, RefreshCw, Search, UserRound, XCircle } from 'lucide-react';
import { AccessibleDialog } from './AccessibleDialog';
import { adminFetch } from '@/lib/admin-client';
import Toast from './Toast';
import { useToast } from '@/lib/use-toast';

type Account = { _id?: string; name: string; email: string; accountReference: string; status: string; role?: string };
type Invitation = {
  id: string; accountId?: string; status: string; effectiveStatus?: string; deliveryStatus?: string;
  createdAt: string; expiresAt: string; usedAt?: string; revokedAt?: string; account?: Account | null;
};
type Statistics = { total: number; pending: number; used: number; expired: number; revoked: number; failed: number };
type Payload = { items: Invitation[]; total: number; page: number; pages: number; stats?: Statistics };
type Action = { kind: 'revoke' | 'reissue'; item: Invitation };

const format = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
const date = (value?: string) => value && Number.isFinite(Date.parse(value)) ? format.format(new Date(value)) : '—';
const effective = (item: Invitation) => item.status === 'activated' ? 'used' : item.status === 'pending' && Date.parse(item.expiresAt) <= Date.now() ? 'expired' : item.effectiveStatus || item.status;
const displayStatus: Record<string, string> = { pending: 'Pending', used: 'Used', revoked: 'Revoked', expired: 'Expired', sent: 'Sent', failed: 'Failed', not_sent: 'Not sent', not_sent_development_transport: 'Not sent' };
const colors: Record<string, string> = {
  pending: 'border-amber-200 bg-amber-50 text-amber-800',
  used: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  sent: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  revoked: 'border-rose-200 bg-rose-50 text-rose-800',
  failed: 'border-rose-200 bg-rose-50 text-rose-800',
};
function Badge({ value }: { value?: string }) {
  const key = value || 'unknown';
  return <span className={`inline-flex whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-medium ${colors[key] || 'border-slate-200 bg-slate-50 text-slate-600'}`}>{displayStatus[key] || key.replaceAll('_', ' ')}</span>;
}
function remaining(item: Invitation) {
  if (effective(item) !== 'pending') return '';
  const ms = Date.parse(item.expiresAt) - Date.now();
  if (!Number.isFinite(ms)) return 'Expiry unknown';
  if (ms <= 0) return 'Expired';
  if (ms < 3600000) return `${Math.max(1, Math.ceil(ms / 60000))} min left`;
  if (ms < 86400000) return `${Math.ceil(ms / 3600000)}h left`;
  return `${Math.ceil(ms / 86400000)} days left`;
}
const accountHref = (ref: string) => '/admin/accounts?q=' + encodeURIComponent(ref);
const iconClass = 'focus-ring inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:border-[#1B4E2C] hover:text-[#1B4E2C] disabled:opacity-40';
const fieldClass = 'focus-ring w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700';
const outline = 'focus-ring inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50';
const primary = 'focus-ring inline-flex items-center justify-center gap-2 rounded-lg bg-[#1B4E2C] px-4 py-2 text-sm font-semibold text-white hover:bg-[#153e23] disabled:opacity-50';

export function InvitationsManager() {
  const { toast, showToast, clearToast } = useToast();
  const [data, setData] = useState<Payload>({ items: [], total: 0, page: 1, pages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [warning, setWarning] = useState('');
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [delivery, setDelivery] = useState('');
  const [role, setRole] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [order, setOrder] = useState('createdAt:desc');
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [selected, setSelected] = useState<Invitation | null>(null);
  const [action, setAction] = useState<Action | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const badRange = Boolean(from && to && from > to);

  useEffect(() => {
    const timer = window.setTimeout(() => { setSearch(query.trim()); setPage(1); }, 300);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    if (badRange) { setLoading(false); showToast('The end date must be on or after the start date.', 'error'); return; }
    let cancelled = false;
    async function load() {
      setLoading(true); setError('');
      const [sort, direction] = order.split(':');
      const params = new URLSearchParams({ page: String(page), limit: '20', stats: '1', sort, direction });
      for (const [key, value] of Object.entries({ q: search, status, delivery, role, from, to })) {
        if (value) params.set(key, value);
      }
      try {
        const result = await adminFetch<Payload>('/api/admin/invitations?' + params.toString());
        if (cancelled) return;
        if (page > result.pages) { setPage(result.pages); return; }
        setData(result);
      } catch (cause) { if (!cancelled) { const message = cause instanceof Error ? cause.message : 'Invitations could not be loaded.'; setError(message); showToast(message, 'error'); } }
      finally { if (!cancelled) setLoading(false); }
    }
    void load();
    return () => { cancelled = true; };
  }, [search, status, delivery, role, from, to, order, page, revision, badRange]);

  const refresh = useCallback(() => setRevision(value => value + 1), []);
  useEffect(() => {
    const timer = window.setInterval(refresh, 60000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  function clear() {
    setQuery(''); setSearch(''); setStatus(''); setDelivery(''); setRole(''); setFrom(''); setTo(''); setOrder('createdAt:desc'); setPage(1);
  }
  function ask(kind: Action['kind'], item: Invitation) {
    setActionError(''); setAction({ kind, item }); setSelected(null);
  }
  async function copy(value: string) {
    try { await navigator.clipboard.writeText(value); setNotice('Account reference copied.'); setWarning(''); showToast('Account reference copied.', 'success'); }
    catch { setWarning('Clipboard unavailable. Copy the reference manually.'); showToast('Clipboard unavailable. Copy the reference manually.', 'error'); }
  }
  async function confirmAction() {
    if (!action || busy) return;
    setBusy(true); setActionError(''); setNotice(''); setWarning('');
    try {
      if (action.kind === 'revoke') {
        await adminFetch(`/api/admin/invitations/${encodeURIComponent(action.item.id)}`, { method: 'PATCH', body: JSON.stringify({ action: 'revoke' }) });
        setNotice('Invitation revoked.'); showToast('Invitation revoked.', 'success');
      } else {
        const accountId = action.item.accountId || action.item.account?._id;
        if (!accountId) throw new Error('Partner account could not be identified.');
        const result = await adminFetch<{ item?: { deliveryStatus?: string }; notice?: string }>('/api/admin/invitations', { method: 'POST', body: JSON.stringify({ accountId }) });
        if (result.item?.deliveryStatus === 'sent') { const message = result.notice || 'Invitation accepted by configured mail transport.'; setNotice(message); showToast(message, 'success'); }
        else { const message = result.notice || 'Invitation created. Delivery could not be confirmed; check its delivery status.'; setWarning(message); showToast(message, 'error'); }
      }
      setAction(null); refresh();
    } catch (cause) { const message = cause instanceof Error ? cause.message : 'Action failed. Refresh and try again.'; setActionError(message); showToast(message, 'error'); refresh(); }
    finally { setBusy(false); }
  }

  const cards = [
    { key: 'total' as const, label: 'Total invitations', icon: Mail, tone: 'bg-slate-100 text-slate-600' },
    { key: 'pending' as const, label: 'Pending', icon: Clock, tone: 'bg-amber-50 text-amber-700' },
    { key: 'used' as const, label: 'Used', icon: CheckCircle2, tone: 'bg-emerald-50 text-emerald-700' },
    { key: 'expired' as const, label: 'Expired', icon: CalendarClock, tone: 'bg-slate-100 text-slate-600' },
    { key: 'revoked' as const, label: 'Revoked', icon: Ban, tone: 'bg-rose-50 text-rose-700' },
    { key: 'failed' as const, label: 'Delivery failed', icon: XCircle, tone: 'bg-rose-50 text-rose-700' },
  ];

  function actions(item: Invitation) {
    const canRevoke = item.status === 'pending' && effective(item) === 'pending';
    const canReissue = item.account?.status === 'pending_activation' && Boolean(item.accountId || item.account?._id) && (['expired', 'revoked'].includes(effective(item)) || (effective(item) === 'pending' && item.deliveryStatus !== 'sent'));
    return <div className="flex flex-wrap items-center justify-end gap-1">
      <button type="button" className={iconClass} title="View invitation" aria-label="View invitation" onClick={() => setSelected(item)}><Eye size={15}/></button>
      {item.account?.accountReference && <a className={iconClass} title="View partner account" aria-label="View partner account" href={accountHref(item.account.accountReference)}><UserRound size={15}/></a>}
      {canReissue && <button type="button" className={iconClass} title="Reissue invitation for this account" aria-label="Reissue invitation for this account" disabled={busy || loading} onClick={() => ask('reissue', item)}><MailPlus size={15}/></button>}
      {canRevoke && <button type="button" className={iconClass + ' hover:border-rose-300 hover:text-rose-700'} title="Revoke invitation" aria-label="Revoke invitation" disabled={busy || loading} onClick={() => ask('revoke', item)}><Ban size={15}/></button>}
    </div>;
  }

  return <div className="min-w-0 space-y-5">
    <Toast message={toast?.message} type={toast?.type} onClose={clearToast}/>
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div><p className="text-sm font-medium text-[#1B4E2C]">Account management</p><h1 className="mt-1 text-2xl font-semibold tracking-tight">Activation invitations</h1><p className="mt-1 text-sm text-slate-600">Track activation links, email transport status and manual invitation actions.</p></div>
      <div className="flex flex-wrap gap-2"><button type="button" className={outline} onClick={refresh} disabled={loading}><RefreshCw size={16} className={loading ? 'animate-spin' : ''}/>Refresh</button><a href="/admin/accounts" className={primary}><UserRound size={16}/>Partner accounts</a></div>
    </header>

    {notice && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{notice}</p>}
    {warning && <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">{warning}</p>}
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
      {cards.map(({ key, label, icon: Icon, tone }) => {
        const active = key === 'failed' ? delivery === 'failed' : key === 'total' ? !status && !delivery : status === key && !delivery;
        return <button key={key} type="button" aria-pressed={active} onClick={() => { setStatus(key === 'total' || key === 'failed' ? '' : key); setDelivery(key === 'failed' ? 'failed' : ''); setPage(1); }} className={`focus-ring min-w-0 rounded-xl border bg-white p-3 text-left shadow-sm hover:border-[#1B4E2C] ${active ? 'border-[#1B4E2C]' : 'border-slate-200'}`}>
          <div className="flex items-center justify-between gap-1"><span className="text-xs font-medium text-slate-600">{label}</span><span className={`rounded-lg p-2 ${tone}`}><Icon size={16}/></span></div>
          <p className="mt-2 text-2xl font-semibold tabular-nums">{loading || error || !data.stats ? '—' : data.stats[key]}</p>
        </button>;
      })}
    </div>

    <p className="text-xs text-slate-500">All invitations · Delivery failures can overlap lifecycle statuses.</p>
    <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="min-w-0 text-xs font-medium text-slate-600">Invitation status<select className={fieldClass + ' mt-1'} value={status} onChange={e => { setStatus(e.target.value); setPage(1); }}><option value="">All statuses</option>{['pending', 'used', 'expired', 'revoked'].map(key => <option key={key} value={key}>{displayStatus[key]}</option>)}</select></label>
        <label className="min-w-0 text-xs font-medium text-slate-600">Delivery<select className={fieldClass + ' mt-1'} value={delivery} onChange={e => { setDelivery(e.target.value); setPage(1); }}><option value="">All delivery statuses</option><option value="sent">Sent</option><option value="failed">Failed</option><option value="not_sent">Not sent</option></select></label>
        <label className="min-w-0 text-xs font-medium text-slate-600">Role<select className={fieldClass + ' mt-1'} value={role} onChange={e => { setRole(e.target.value); setPage(1); }}><option value="">All roles</option><option value="agent">Agent</option><option value="sub_agent">Sub-Agent</option></select></label>
        <label className="min-w-0 text-xs font-medium text-slate-600">Created from (UTC)<input type="date" className={fieldClass + ' mt-1'} value={from} onChange={e => { setFrom(e.target.value); setPage(1); }}/></label>
        <label className="min-w-0 text-xs font-medium text-slate-600">Created to (UTC)<input type="date" className={fieldClass + ' mt-1'} value={to} onChange={e => { setTo(e.target.value); setPage(1); }}/></label>
        <label className="min-w-0 text-xs font-medium text-slate-600">Sort by<select className={fieldClass + ' mt-1'} value={order} onChange={e => { setOrder(e.target.value); setPage(1); }}><option value="createdAt:desc">Newest first</option><option value="createdAt:asc">Oldest first</option><option value="expiresAt:asc">Earliest expiry</option><option value="expiresAt:desc">Latest expiry</option></select></label>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-xs text-slate-500">Delivery indicates mail transport acceptance, not inbox receipt.</span><button type="button" className={outline} onClick={clear}>Clear filters</button></div>
    </section>

    <section className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-3">
        <div className="relative w-full max-w-md"><Search size={17} aria-hidden="true" className="absolute left-3 top-2.5 text-slate-400"/><input aria-label="Search invitations" className={fieldClass + ' pl-9'} placeholder="Search name, email or reference..." value={query} onChange={e => setQuery(e.target.value)} maxLength={100}/></div>
        <span className="text-xs text-slate-500">{loading || error || badRange ? '—' : data.total} records</span>
      </div>
      {badRange ? <p role="alert" className="p-6 text-sm text-rose-700">End date must be on or after the start date.</p> : error ? <div role="alert" className="p-6 text-sm text-rose-700">{error}<button className={outline + ' ml-3'} onClick={refresh}>Retry</button></div> : loading ? <div aria-busy="true" className="space-y-3 p-5">{[0,1,2,3].map(n => <div key={n} className="h-12 animate-pulse rounded-lg bg-slate-100"/>)}</div> : !data.items.length ? <div className="p-12 text-center"><Mail size={28} className="mx-auto text-slate-400"/><p className="mt-3 font-semibold">No matching invitations</p><button type="button" className={outline + ' mt-4'} onClick={clear}>Clear filters</button></div> : <>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500"><tr>{['Partner / reference', 'Role', 'Created', 'Expires', 'Delivery', 'Status', 'Actions'].map((label, i) => <th key={label} scope="col" className={`px-3 py-3 ${i === 6 ? 'sticky right-0 bg-slate-50 text-right' : ''}`}>{label}</th>)}</tr></thead>
            <tbody className="divide-y divide-slate-100">
              {data.items.map(item => <tr key={item.id} className="hover:bg-slate-50/70">
                <td className="max-w-[245px] px-3 py-3"><p className="font-semibold break-words">{item.account?.name || 'Unknown account'}</p><p className="break-all text-xs text-slate-500">{item.account?.email || '—'}</p>{item.account?.accountReference && <div className="mt-1 flex items-center gap-1"><a href={accountHref(item.account.accountReference)} className="break-all text-xs font-medium text-[#1B4E2C] hover:underline">{item.account.accountReference}</a><button type="button" className="focus-ring shrink-0 rounded p-1 text-slate-500 hover:text-[#1B4E2C]" title="Copy account reference" aria-label="Copy account reference" onClick={() => void copy(item.account!.accountReference)}><Copy size={13}/></button></div>}</td>
                <td className="px-3 py-3 text-xs text-slate-600">{item.account?.role === 'agent' ? 'Agent' : item.account?.role === 'sub_agent' ? 'Sub-Agent' : '—'}</td>
                <td className="whitespace-nowrap px-3 py-3 text-xs text-slate-600">{date(item.createdAt)}</td>
                <td className="whitespace-nowrap px-3 py-3 text-xs text-slate-600">{date(item.expiresAt)}{remaining(item) && <p className="mt-1 text-amber-700">{remaining(item)}</p>}</td>
                <td className="px-3 py-3"><Badge value={item.deliveryStatus}/></td>
                <td className="px-3 py-3"><Badge value={effective(item)}/></td>
                <td className="sticky right-0 min-w-[112px] border-l border-slate-100 bg-white px-2 py-3">{actions(item)}</td>
              </tr>)}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 p-3 text-xs text-slate-500"><span>Page {data.page} of {data.pages} · {data.total} records</span><div className="flex gap-2"><button className={outline} disabled={page <= 1} onClick={() => setPage(p => p - 1)}>Previous</button><button className={outline} disabled={page >= data.pages} onClick={() => setPage(p => p + 1)}>Next</button></div></div>
      </>}
    </section>

    <AccessibleDialog open={Boolean(selected)} title="Invitation details" onClose={() => setSelected(null)}>
      {selected && <div className="space-y-4"><dl className="grid grid-cols-2 gap-3 text-sm">{[
        ['Partner', selected.account?.name || 'Unknown account'], ['Email', selected.account?.email || '—'],
        ['Reference', selected.account?.accountReference || '—'], ['Account status', selected.account?.status?.replaceAll('_', ' ') || '—'],
        ['Created', date(selected.createdAt)], ['Expires', date(selected.expiresAt)],
        ['Used on', date(selected.usedAt)], ['Revoked on', date(selected.revokedAt)],
      ].map(([label, value]) => <div key={label}><dt className="text-xs text-slate-500">{label}</dt><dd className="mt-1 break-words font-medium">{value}</dd></div>)}</dl><div className="flex flex-wrap gap-2"><Badge value={effective(selected)}/><Badge value={selected.deliveryStatus}/></div><div className="border-t border-slate-100 pt-3">{actions(selected)}</div></div>}
    </AccessibleDialog>
    <AccessibleDialog open={Boolean(action)} title={action?.kind === 'revoke' ? 'Revoke invitation?' : 'Reissue activation invitation?'} onClose={() => { if (!busy) setAction(null); }}>
      {action && <div className="space-y-4"><p className="text-sm text-slate-700">{action.kind === 'revoke' ? 'This invitation will no longer be usable.' : 'A new activation email will be initiated manually. The server will revoke any current unused invitation for this account before issuing the replacement.'}</p><p className="break-all rounded-lg bg-slate-50 p-3 text-sm font-medium">{action.item.account?.name || 'Unknown account'} — {action.item.account?.email || '—'}</p>{actionError && <p role="alert" className="text-sm text-rose-700">{actionError}</p>}<div className="flex justify-end gap-2"><button type="button" className={outline} disabled={busy} onClick={() => setAction(null)}>Cancel</button><button type="button" className={action.kind === 'revoke' ? primary + ' !bg-rose-700' : primary} disabled={busy} onClick={() => void confirmAction()}>{busy ? 'Processing...' : action.kind === 'revoke' ? 'Revoke invitation' : 'Reissue invitation'}</button></div></div>}
    </AccessibleDialog>
  </div>;
}
