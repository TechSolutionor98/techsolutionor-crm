'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Ban, CheckCircle, Clock, Copy, Eye, MailPlus, Plus, RefreshCw, Users, XCircle } from 'lucide-react';
import { AdminDataTable, type Column } from './AdminDataTable';
import { adminFetch, adminList } from '@/lib/admin-client';
import { StatusPill } from './StatusPill';
import { AccessibleDialog } from './AccessibleDialog';
import { CATEGORY_LABELS, NEW_CATEGORY_OPTIONS, isKnownPartnershipCategory } from '@/lib/partnership-domain/categories';
import Toast from './Toast';
import { useToast } from '@/lib/use-toast';

type Account = { id: string; accountReference: string; name: string; email: string; companyName?: string; applicantType: string; partnershipCategory: string; role: string; status: string; applicationId?: string | null; applicationReference?: string; createdAt?: string; parentAgent?: { id?: string; name: string; reference: string } | null; application?: { id: string; reference: string; status: string } | null; subAgents?: Array<{ id: string; name: string; reference: string; status: string }> };
type Application = { id: string; reference: string; applicantName: string; companyName: string; email: string; applicantType: string; category: string; categoryLabel: string; status: string };
type Invitation = { id: string; accountId?: string; account?: { id?: string; accountReference?: string }; status: string; deliveryStatus: string; createdAt: string; expiresAt: string };
type Stats = { total: number; pending: number; active: number; suspended: number; disabled: number };
type Dialog = 'create' | 'view' | 'status' | 'invite' | null;
const control = 'focus-ring min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-700';
const primary = 'focus-ring inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-[#1B4E2C] px-4 text-sm font-semibold text-white hover:bg-[#153f24] disabled:cursor-not-allowed disabled:opacity-50';
const secondary = 'focus-ring inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50';
const dateFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
const normalizedEmail = (value: string) => value.trim().toLowerCase();
function formatDate(value?: string) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : dateFormat.format(date);
}
function getReason(cause: unknown, fallback: string) { return cause instanceof Error ? cause.message : fallback; }
function invitationStatus(invite?: Invitation) {
  if (!invite) return '';
  if (invite.status === 'pending' && Number.isFinite(Date.parse(invite.expiresAt)) && Date.parse(invite.expiresAt) <= Date.now()) return 'expired';
  return invite.status;
}
function Action({ label, children, onClick, tone = 'neutral', disabled = false }: { label: string; children: ReactNode; onClick: () => void; tone?: 'neutral' | 'green' | 'red'; disabled?: boolean }) {
  const color = tone === 'green' ? 'text-[#1B4E2C] hover:bg-emerald-50' : tone === 'red' ? 'text-rose-700 hover:bg-rose-50' : 'text-slate-600 hover:bg-slate-100';
  return <button type="button" aria-label={label} title={label} disabled={disabled} onClick={onClick} className={`focus-ring inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white transition-colors disabled:opacity-40 ${color}`}>{children}</button>;
}

export function AccountsManager() {
  const { toast, showToast, clearToast } = useToast();
  const router = useRouter();
  const params = useSearchParams();
  const routeApplicationId = params.get('applicationId') || '';
  const routeCreate = params.get('create') === '1';
  const routeQuery = params.get('q') || '';
  const [items, setItems] = useState<Account[]>([]);
  const [query, setQuery] = useState(routeQuery);
  const [role, setRole] = useState('');
  const [status, setStatus] = useState(params.get('status') || '');
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [stats, setStats] = useState<Stats | null>(null);
  const [statsError, setStatsError] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [dialog, setDialog] = useState<Dialog>(routeCreate ? 'create' : null);
  const [createApplicationId, setCreateApplicationId] = useState(routeCreate ? routeApplicationId : '');
  const [selected, setSelected] = useState<Account | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [notice, setNotice] = useState('');
  const [noticeError, setNoticeError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState('');
  const [mutationError, setMutationError] = useState('');
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [invitationsKnown, setInvitationsKnown] = useState(false);
  const sequence = useRef(0);
  const detailSequence = useRef(0);

  const load = useCallback(async () => {
    const current = ++sequence.current;
    setLoading(true); setError('');
    try {
      const search = new URLSearchParams({ page: String(page), limit: '20' });
      if (query.trim()) search.set('q', query.trim());
      if (role) search.set('role', role);
      if (status) search.set('status', status);
      const data = await adminList<Account>(`/api/admin/accounts?${search}`);
      if (current !== sequence.current) return;
      if (page > data.pages) { setPage(Math.max(1, data.pages)); return; }
      setItems(data.items); setPages(data.pages); setTotal(data.total);
    } catch (cause) { if (current === sequence.current) { const m = getReason(cause, 'Accounts could not be loaded.'); setError(m); showToast(m, 'error'); } }
    finally { if (current === sequence.current) setLoading(false); }
  }, [page, query, role, status]);
  const loadStats = useCallback(async () => {
    setStatsError('');
    try {
      const responses = await Promise.all(['', 'pending_activation', 'active', 'suspended', 'disabled'].map(value => {
        const search = new URLSearchParams({ page: '1', limit: '1' });
        if (value) search.set('status', value);
        return adminList<Account>(`/api/admin/accounts?${search}`);
      }));
      const [total, pending, active, suspended, disabled] = responses.map(data => data.total);
      setStats({ total, pending, active, suspended, disabled });
    } catch { setStats(null); setStatsError('Account totals are temporarily unavailable.'); }
  }, []);
  const loadInvitations = useCallback(async () => {
    setInvitationsKnown(false);
    try {
      const rows: Invitation[] = [];
      let page = 1, pages = 1;
      do {
        const data = await adminList<Invitation>(`/api/admin/invitations?page=${page}&limit=100`);
        pages = data.pages;
        if (!Number.isSafeInteger(pages) || pages < 1) throw new Error('Invitation pagination is unavailable.');
        rows.push(...data.items);
        page++;
      } while (page <= pages && page <= 20);
      setInvitations(rows);
      setInvitationsKnown(page > pages && rows.every(item => [item.accountId, item.account?.id, item.account?.accountReference].some(value => typeof value === 'string' && value.length > 0)));
    } catch { setInvitations([]); }
  }, []);
  const refresh = useCallback(async () => { await Promise.all([load(), loadStats(), loadInvitations()]); }, [load, loadStats, loadInvitations]);
  useEffect(() => { const timer = setTimeout(() => void load(), query ? 250 : 0); return () => { clearTimeout(timer); sequence.current++; }; }, [load, query]);
  useEffect(() => { void loadStats(); void loadInvitations(); }, [loadStats, loadInvitations]);
  useEffect(() => { if (routeCreate) { setCreateApplicationId(routeApplicationId); setDialog('create'); } }, [routeCreate, routeApplicationId]);
  useEffect(() => { setQuery(routeQuery); setPage(1); }, [routeQuery]);
  useEffect(() => { const onFocus = () => { void refresh(); }; window.addEventListener('focus', onFocus); return () => window.removeEventListener('focus', onFocus); }, [refresh]);

  function matchingInvitations(account: Account) {
    return invitations.filter(invite => invite.accountId === account.id || invite.account?.id === account.id || (Boolean(invite.account?.accountReference) && invite.account?.accountReference === account.accountReference));
  }
  function latestInvitation(account: Account) {
    return matchingInvitations(account).sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0))[0];
  }
  function canInvite(account: Account) {
    return account.status === 'pending_activation' && invitationsKnown && !matchingInvitations(account).some(invite => invitationStatus(invite) === 'pending');
  }
  function clearFilters() { setPage(1); setRole(''); setStatus(''); setQuery(''); }
  function dismiss() {
    if (busy) return;
    detailSequence.current++;
    setDialog(null); setSelected(null); setReason(''); setMutationError(''); setDetailLoading(false);
    if (routeCreate) router.replace('/admin/accounts');
  }
  function openCreate() { setCreateApplicationId(''); setNotice(''); setDialog('create'); }
  async function showDetails(item: Account) {
    const current = ++detailSequence.current;
    setSelected(item); setDialog('view'); setDetailError(''); setDetailLoading(true);
    try {
      const detail = await adminFetch<{ item: Account }>(`/api/admin/accounts/${item.id}`);
      if (current === detailSequence.current) setSelected(detail.item);
    } catch (cause) { if (current === detailSequence.current) { const m = getReason(cause, 'Account details could not be loaded.'); setDetailError(m); showToast(m, 'error'); } }
    finally { if (current === detailSequence.current) setDetailLoading(false); }
  }
  function openStatus(item: Account) {
    if (item.status !== 'active' && item.status !== 'suspended') return;
    detailSequence.current++; setDetailLoading(false); setSelected(item); setReason(''); setMutationError(''); setDialog('status');
  }
  function openInvite(item: Account) {
    if (!canInvite(item)) { router.push('/admin/invitations'); return; }
    detailSequence.current++; setDetailLoading(false); setSelected(item); setMutationError(''); setDialog('invite');
  }
  async function updateStatus() {
    if (!selected || busy || (selected.status !== 'active' && selected.status !== 'suspended')) return;
    const next = selected.status === 'active' ? 'suspended' : 'active';
    if (next === 'suspended' && !reason.trim()) { const m = 'Enter a reason for suspending this account.'; setMutationError(m); showToast(m, 'error'); return; }
    setBusy(true); setMutationError('');
    try {
      await adminFetch(`/api/admin/accounts/${selected.id}`, { method: 'PATCH', body: JSON.stringify({ status: next, reason: reason.trim() }) });
      setNoticeError(false); setNotice(`Account ${next}.`); showToast(`Account ${next}.`, 'success'); setDialog(null); setSelected(null); setReason('');
      await refresh();
    } catch (cause) { const m = getReason(cause, 'Account status could not be changed.'); setMutationError(m); showToast(m, 'error'); }
    finally { setBusy(false); }
  }
  async function initiateInvitation() {
    if (!selected || busy || selected.status !== 'pending_activation') return;
    if (!canInvite(selected)) { const m = 'Refresh the invitation records before initiating another invitation.'; setMutationError(m); showToast(m, 'error'); return; }
    setBusy(true); setMutationError('');
    try {
      const data = await adminFetch<{ notice?: string; item?: { deliveryStatus?: string } }>('/api/admin/invitations', { method: 'POST', body: JSON.stringify({ accountId: selected.id }) });
      const failed = data.item?.deliveryStatus === 'failed';
      setNoticeError(failed);
      const message = data.notice || (failed ? 'Invitation recorded, but delivery failed. Review Activation invitations.' : 'Invitation initiated. Review Activation invitations to verify delivery.');
      setNotice(message); showToast(message, failed ? 'error' : 'success');
      setDialog(null); setSelected(null); await refresh();
    } catch (cause) { const m = getReason(cause, 'Invitation could not be initiated.'); setMutationError(m); showToast(m, 'error'); }
    finally { setBusy(false); }
  }
  async function copyReference(reference: string) {
    try { await navigator.clipboard.writeText(reference); setNoticeError(false); setNotice('Reference copied.'); showToast('Reference copied.', 'success'); }
    catch { setNoticeError(true); setNotice('Could not copy the reference.'); showToast('Could not copy the reference.', 'error'); }
  }

  const columns: Column<Account>[] = [
    { key: 'account', label: 'Partner', render: item => <button type="button" onClick={() => void showDetails(item)} className="focus-ring block min-w-36 max-w-56 rounded text-left"><span className="block font-semibold text-slate-900">{item.name}</span>{item.companyName && <span className="block truncate text-xs text-slate-600" title={item.companyName}>{item.companyName}</span>}<span className="mt-0.5 block break-all text-xs text-slate-500">{item.email}</span></button> },
    { key: 'reference', label: 'Reference', render: item => <div className="flex items-center gap-1 whitespace-nowrap"><span className="font-mono text-xs font-semibold text-[#1B4E2C]">{item.accountReference}</span><Action label="Copy account reference" onClick={() => void copyReference(item.accountReference)}><Copy size={14} aria-hidden="true"/></Action></div> },
    { key: 'application', label: 'Application', render: item => item.applicationReference ? <button type="button" title={item.applicationReference} onClick={() => router.push(`/admin/applications?q=${encodeURIComponent(item.applicationReference || '')}`)} className="focus-ring whitespace-nowrap rounded text-xs font-semibold text-[#1B4E2C] underline-offset-2 hover:underline">{item.applicationReference.length > 17 ? `${item.applicationReference.slice(0, 8)}…${item.applicationReference.slice(-6)}` : item.applicationReference}</button> : <span className="whitespace-nowrap text-xs text-slate-500">{item.applicationId ? 'Unavailable' : 'Direct account'}</span> },
    { key: 'relationship', label: 'Role & partnership', render: item => <div className="min-w-28 max-w-40"><span className="font-medium capitalize text-slate-800">{item.role.replace(/_/g, ' ')}</span><span className="mt-0.5 block text-xs text-slate-500" title={item.parentAgent?.name}>{item.parentAgent ? `Agent: ${item.parentAgent.name}` : CATEGORY_LABELS[item.partnershipCategory] || item.partnershipCategory}</span><span className="block text-xs capitalize text-slate-500">{item.applicantType}</span></div> },
    { key: 'created', label: 'Created', render: item => <span className="whitespace-nowrap text-xs text-slate-600">{formatDate(item.createdAt)}</span> },
    { key: 'invite', label: 'Invitation', render: item => { const invite = latestInvitation(item); return <div className="min-w-24 text-xs text-slate-600">{invite ? <><StatusPill status={invitationStatus(invite)}/><span className="mt-1 block capitalize">{invite.deliveryStatus?.replace(/_/g, ' ') || 'Delivery unknown'}</span></> : invitationsKnown ? 'Not initiated' : 'Not verified'}</div>; } },
    { key: 'status', label: 'Status', render: item => <StatusPill status={item.status}/> },
    { key: 'actions', label: 'Actions', className: 'text-right', render: item => <div className="flex min-w-max justify-end gap-1"><Action label="View account" onClick={() => void showDetails(item)}><Eye size={16} aria-hidden="true"/></Action>{item.status === 'pending_activation' && <Action label={canInvite(item) ? 'Initiate invitation' : 'View invitations'} tone="green" onClick={() => openInvite(item)}><MailPlus size={16} aria-hidden="true"/></Action>}{item.status === 'active' && <Action label="Suspend account" tone="red" onClick={() => openStatus(item)}><Ban size={16} aria-hidden="true"/></Action>}{item.status === 'suspended' && <Action label="Reactivate account" tone="green" onClick={() => openStatus(item)}><RefreshCw size={16} aria-hidden="true"/></Action>}</div> },
  ];
  const cards = [
    { label: 'Total accounts', value: stats?.total, icon: Users, status: '', color: 'bg-slate-100 text-slate-600' },
    { label: 'Pending activation', value: stats?.pending, icon: Clock, status: 'pending_activation', color: 'bg-amber-50 text-amber-700' },
    { label: 'Active', value: stats?.active, icon: CheckCircle, status: 'active', color: 'bg-emerald-50 text-emerald-700' },
    { label: 'Suspended', value: stats?.suspended, icon: Ban, status: 'suspended', color: 'bg-orange-50 text-orange-700' },
    { label: 'Disabled', value: stats?.disabled, icon: XCircle, status: 'disabled', color: 'bg-rose-50 text-rose-700' },
  ];
  return <div className="min-w-0 space-y-5">
    <Toast message={toast?.message} type={toast?.type} onClose={clearToast}/>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h1 className="text-2xl font-semibold tracking-tight text-slate-900">Partner accounts</h1><p className="mt-1 text-sm text-slate-600">Manage partner identities, account access and activation.</p></div>
      <div className="flex flex-wrap items-center gap-2"><button type="button" onClick={() => void refresh()} disabled={loading} className={secondary}><RefreshCw size={16} aria-hidden="true"/>Refresh</button><button type="button" onClick={() => router.push('/admin/invitations')} className={secondary}>Activation invitations</button><button type="button" onClick={openCreate} className={primary}><Plus size={16} aria-hidden="true"/>Create account</button></div>
    </div>
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">{cards.map(({label, value, icon: Icon, status: filter, color}) => <button key={label} type="button" aria-pressed={status === filter} onClick={() => { setPage(1); setStatus(filter); }} className={`focus-ring rounded-xl border bg-white p-3 text-left shadow-sm transition-colors hover:border-[#1B4E2C] ${status === filter ? 'border-[#1B4E2C]' : 'border-slate-200'}`}><div className="flex items-center justify-between gap-2"><span className="text-xs font-medium text-slate-600">{label}</span><span className={`rounded-lg p-2 ${color}`}><Icon size={17} aria-hidden="true"/></span></div><p className="mt-2 text-2xl font-semibold tabular-nums text-slate-900">{value === undefined ? '—' : value.toLocaleString()}</p></button>)}</div>
    {statsError && <p role="status" className="text-sm text-amber-800">{statsError}</p>}
    <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4">
      <label className="min-w-36 flex-1 space-y-1 text-xs font-medium text-slate-600">Role<select value={role} onChange={event => { setPage(1); setRole(event.target.value); }} className={control}><option value="">All roles</option><option value="agent">Agents</option><option value="sub_agent">Sub-Agents</option></select></label>
      <label className="min-w-36 flex-1 space-y-1 text-xs font-medium text-slate-600">Account status<select value={status} onChange={event => { setPage(1); setStatus(event.target.value); }} className={control}><option value="">All statuses</option><option value="pending_activation">Pending activation</option><option value="active">Active</option><option value="suspended">Suspended</option><option value="disabled">Disabled</option></select></label>
      <button type="button" onClick={clearFilters} className={secondary}>Clear filters</button>
    </div>
    {notice && <p role={noticeError ? 'alert' : 'status'} className={`rounded-lg border px-4 py-3 text-sm ${noticeError ? 'border-rose-200 bg-rose-50 text-rose-900' : 'border-emerald-200 bg-emerald-50 text-emerald-900'}`}>{notice}</p>}
    <div className="min-w-0 overflow-x-auto"><AdminDataTable columns={columns} rows={items} loading={loading} error={error} query={query} onQuery={(value) => { setPage(1); setQuery(value); }} page={page} pages={pages} total={total} onPage={setPage} emptyTitle="No partner accounts match" emptyDescription="Change your filters or create an account manually." onRetry={() => void refresh()} rowKey={item => item.id}/></div>
    <AccessibleDialog open={dialog === 'create'} onClose={dismiss} title="Create partner account" wide>{dialog === 'create' && <CreateAccountForm key={createApplicationId || 'manual'} initialApplicationId={createApplicationId} onBusy={setBusy} onDone={() => { setNoticeError(false); setNotice('Partner account created. Initiate activation separately when ready.'); showToast('Partner account created. Initiate activation separately when ready.', 'success'); setDialog(null); setSelected(null); if (routeCreate) router.replace('/admin/accounts'); setPage(1); void refresh(); }}/>}</AccessibleDialog>
    <AccessibleDialog open={dialog === 'view'} onClose={dismiss} title={selected ? `Account: ${selected.name}` : 'Account details'} wide>{selected && <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl bg-slate-50 p-4"><div><h3 className="text-lg font-semibold">{selected.name}</h3><p className="break-all text-sm text-slate-600">{selected.email}</p><p className="mt-1 font-mono text-xs text-[#1B4E2C]">{selected.accountReference}</p></div><StatusPill status={selected.status}/></div>
      {detailLoading && <p role="status" className="text-sm text-slate-500">Loading account details…</p>}
      {detailError && <p role="alert" className="text-sm text-rose-700">{detailError}</p>}
      <div className="grid gap-3 sm:grid-cols-2">{[['Role', selected.role.replace(/_/g,' ')], ['Applicant type', selected.applicantType], ['Company', selected.companyName], ['Partnership', CATEGORY_LABELS[selected.partnershipCategory] || selected.partnershipCategory], ['Parent agent', selected.parentAgent?.name], ['Created', formatDate(selected.createdAt)], ['Linked application', selected.application?.reference || selected.applicationReference], ['Latest invitation', invitationStatus(latestInvitation(selected)) || (invitationsKnown ? 'Not initiated' : 'Not verified')]].map(([label, value]) => <div key={label}><p className="text-xs font-semibold uppercase text-slate-500">{label}</p><p className="mt-1 break-words text-sm capitalize text-slate-900">{value || '—'}</p></div>)}</div>
      {selected.subAgents && selected.subAgents.length > 0 && <div className="border-t border-slate-200 pt-3"><h4 className="text-sm font-semibold">Own sub-agents</h4><ul className="mt-2 space-y-2">{selected.subAgents.map(child => <li key={child.id} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 p-2 text-sm"><span>{child.name} <span className="text-xs text-slate-500">{child.reference}</span></span><StatusPill status={child.status}/></li>)}</ul></div>}
      <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-4">{selected.status === 'pending_activation' && <button type="button" onClick={() => openInvite(selected)} className={primary}><MailPlus size={16} aria-hidden="true"/>{canInvite(selected) ? 'Initiate invitation' : 'View invitations'}</button>}{(selected.status === 'active' || selected.status === 'suspended') && <button type="button" onClick={() => openStatus(selected)} className={secondary}>{selected.status === 'active' ? 'Suspend account' : 'Reactivate account'}</button>}<button type="button" onClick={dismiss} className={secondary}>Close</button></div>
    </div>}</AccessibleDialog>
    <AccessibleDialog open={dialog === 'status'} onClose={dismiss} title={selected?.status === 'active' ? 'Suspend partner account?' : 'Reactivate partner account?'}>{selected && <div className="space-y-4"><p className="text-sm text-slate-700"><strong>{selected.name}</strong> ({selected.accountReference}). {selected.status === 'active' ? 'Suspension revokes active partner sessions and blocks new logins.' : 'Reactivation restores access subject to the existing authorization rules.'}</p><label className="block text-sm font-medium text-slate-700">Administrative reason {selected.status === 'active' ? '(required)' : '(optional)'}<textarea value={reason} onChange={event => setReason(event.target.value)} maxLength={1000} rows={3} className="focus-ring mt-2 block w-full rounded-lg border border-slate-300 p-3 text-sm"/></label>{mutationError && <p role="alert" className="text-sm text-rose-700">{mutationError}</p>}<div className="flex justify-end gap-2"><button type="button" onClick={dismiss} disabled={busy} className={secondary}>Cancel</button><button type="button" disabled={busy || (selected.status === 'active' && !reason.trim())} onClick={() => void updateStatus()} className={selected.status === 'active' ? 'focus-ring min-h-10 rounded-lg bg-rose-700 px-4 text-sm font-semibold text-white disabled:opacity-50' : primary}>{busy ? 'Saving…' : selected.status === 'active' ? 'Confirm suspension' : 'Confirm reactivation'}</button></div></div>}</AccessibleDialog>
    <AccessibleDialog open={dialog === 'invite'} onClose={dismiss} title="Initiate activation invitation">{selected && <div className="space-y-4"><div className="rounded-lg bg-slate-50 p-3"><p className="font-semibold">{selected.name}</p><p className="break-all text-sm text-slate-600">{selected.email}</p></div><p className="text-sm text-slate-700">An invitation will be initiated manually using the configured email transport. Verify delivery in Activation invitations.</p>{mutationError && <p role="alert" className="text-sm text-rose-700">{mutationError}</p>}<div className="flex justify-end gap-2"><button type="button" onClick={dismiss} disabled={busy} className={secondary}>Cancel</button><button type="button" disabled={busy || !canInvite(selected)} onClick={() => void initiateInvitation()} className={primary}>{busy ? 'Initiating…' : 'Initiate invitation'}</button></div></div>}</AccessibleDialog>
  </div>;
}

function CreateAccountForm({ initialApplicationId, onDone, onBusy }: { initialApplicationId: string; onDone: () => void; onBusy: (busy: boolean) => void }) {
  const { toast, showToast, clearToast } = useToast();
  const [mode, setMode] = useState<'linked' | 'direct'>('linked');
  const [applicationId, setApplicationId] = useState(initialApplicationId);
  const [application, setApplication] = useState<Application | null>(null);
  const [applicationQuery, setApplicationQuery] = useState('');
  const [candidates, setCandidates] = useState<Application[]>([]);
  const [candidatesLoading, setCandidatesLoading] = useState(true);
  const [candidatesError, setCandidatesError] = useState('');
  const [applicationLoading, setApplicationLoading] = useState(Boolean(initialApplicationId));
  const [applicationError, setApplicationError] = useState('');
  const [alreadyLinked, setAlreadyLinked] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [type, setType] = useState('individual');
  const [category, setCategory] = useState('agents-and-companies');
  const [role, setRole] = useState('agent');
  const [parentAgentId, setParentAgentId] = useState('');
  const [agents, setAgents] = useState<Account[]>([]);
  const [agentError, setAgentError] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (mode !== 'linked') return;
    let active = true;
    setCandidatesLoading(true); setCandidatesError('');
    const timer = setTimeout(() => {
      const params = new URLSearchParams({ page: '1', limit: '100', status: 'approved' });
      if (applicationQuery.trim()) params.set('q', applicationQuery.trim());
      adminList<Application>(`/api/admin/applications?${params}`).then(data => {
        if (active) setCandidates(data.items.filter(item => item.status === 'approved'));
      }).catch(cause => { if (active) setCandidatesError(getReason(cause, 'Could not load approved applications.')); }).finally(() => { if (active) setCandidatesLoading(false); });
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [mode, applicationQuery]);

  useEffect(() => {
    if (mode !== 'linked' || !applicationId) { setApplication(null); setApplicationLoading(false); setApplicationError(''); setAlreadyLinked(false); return; }
    let active = true;
    setApplication(null); setApplicationLoading(true); setApplicationError(''); setAlreadyLinked(false); setError('');
    (async () => {
      try {
        const result = await adminFetch<{ item: Application }>(`/api/admin/applications/${encodeURIComponent(applicationId)}`);
        const item = result.item;
        if (item.status !== 'approved') throw new Error('Only an approved application can be linked.');
        if (!item.email || !item.applicantName || !['individual', 'company'].includes(item.applicantType) || !isKnownPartnershipCategory(item.category)) throw new Error('The approved application is missing required account details. Review it before continuing.');
        // Existing account endpoint supports email search; creation remains protected by backend uniqueness.
        const accounts = await adminList<Account>(`/api/admin/accounts?limit=100&q=${encodeURIComponent(item.email)}`);
        if (!active) return;
        setApplication(item); setName(item.applicantName); setEmail(item.email); setType(item.applicantType); setCategory(item.category); setRole('agent'); setParentAgentId('');
        setAlreadyLinked(accounts.items.some(account => account.applicationId === item.id || normalizedEmail(account.email) === normalizedEmail(item.email)));
      } catch (cause) { if (active) setApplicationError(getReason(cause, 'Could not verify the approved application.')); }
      finally { if (active) setApplicationLoading(false); }
    })();
    return () => { active = false; };
  }, [mode, applicationId]);

  useEffect(() => {
    if (mode !== 'direct' || role !== 'sub_agent') return;
    let active = true; setAgentError('');
    (async () => { try {
      const rows: Account[] = [];
      let page = 1, pages = 1;
      do { const data = await adminList<Account>(`/api/admin/accounts?role=agent&status=active&limit=100&page=${page}`); pages = data.pages; rows.push(...data.items); page++; } while (page <= pages && page <= 20);
      if (active) { setAgents(rows); if (page <= pages) setAgentError('Only the first 2,000 active Agents are available in this selector.'); }
    } catch (cause) { if (active) setAgentError(getReason(cause, 'Active Agents could not be loaded.')); } })();
    return () => { active = false; };
  }, [mode, role]);

  function changeMode(value: 'linked' | 'direct') {
    setMode(value); setApplicationId(''); setName(''); setEmail(''); setType('individual'); setCategory('agents-and-companies'); setRole('agent'); setParentAgentId(''); setError('');
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (mode === 'linked' && (!application || applicationLoading || applicationError || alreadyLinked || application.id !== applicationId)) { const m = 'Select and verify an approved application before creating the account.'; setError(m); showToast(m, 'error'); return; }
    if (mode === 'direct' && name.trim().length < 2) { const m = 'Account holder name must be at least 2 characters.'; setError(m); showToast(m, 'error'); return; }
    if (mode === 'direct' && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) { const m = 'Please enter a valid email address.'; setError(m); showToast(m, 'error'); return; }
    if (role === 'sub_agent' && !parentAgentId) { const m = 'Choose an active parent Agent.'; setError(m); showToast(m, 'error'); return; }
    setBusy(true); onBusy(true); setError('');
    try {
      const payload = mode === 'linked' && application ? { applicationId: application.id, name: application.applicantName, email: application.email, applicantType: application.applicantType, partnershipCategory: application.category, role: 'agent' } : { name, email, applicantType: type, partnershipCategory: category, role, parentAgentId: role === 'sub_agent' ? parentAgentId : undefined };
      await adminFetch('/api/admin/accounts', { method: 'POST', body: JSON.stringify(payload) });
      onDone();
    } catch (cause) { const m = getReason(cause, 'Account could not be created.'); setError(m); showToast(m, 'error'); }
    finally { setBusy(false); onBusy(false); }
  }
  const selectedCandidate = application && !candidates.some(item => item.id === application.id) ? [application, ...candidates] : candidates;
  const blocked = busy || (mode === 'linked' && (!application || applicationLoading || Boolean(applicationError) || alreadyLinked || application.id !== applicationId)) || (mode === 'direct' && role === 'sub_agent' && !parentAgentId);
  return <form onSubmit={submit} className="space-y-4">
    <Toast message={toast?.message} type={toast?.type} onClose={clearToast}/>
    <p className="text-sm text-slate-600">Create a pending activation account. No password or invitation will be created.</p>
    {!initialApplicationId && <div className="grid gap-2 sm:grid-cols-2"><button type="button" disabled={busy} onClick={() => changeMode('linked')} aria-pressed={mode === 'linked'} className={`focus-ring rounded-lg border p-3 text-left text-sm ${mode === 'linked' ? 'border-[#1B4E2C] bg-emerald-50 font-semibold' : 'border-slate-200 bg-white'}`}>From approved application</button><button type="button" disabled={busy} onClick={() => changeMode('direct')} aria-pressed={mode === 'direct'} className={`focus-ring rounded-lg border p-3 text-left text-sm ${mode === 'direct' ? 'border-[#1B4E2C] bg-emerald-50 font-semibold' : 'border-slate-200 bg-white'}`}>Direct account (no application)</button></div>}
    {mode === 'linked' && <>
      {!initialApplicationId && <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3"><Field label="Search approved applications" value={applicationQuery} onChange={setApplicationQuery} disabled={busy} placeholder="Name, email or full reference"/><Select label="Approved application" value={applicationId} onChange={setApplicationId} options={selectedCandidate.map(item => `${item.id}|${item.applicantName} · ${item.reference}`)} placeholder={candidatesLoading ? 'Loading approved applications…' : 'Select an approved application'} disabled={busy || candidatesLoading}/>{candidatesError && <p role="alert" className="text-sm text-rose-700">{candidatesError}</p>}<p className="text-xs text-slate-500">Search to narrow the first 100 approved results.</p></div>}
      {applicationLoading && <p role="status" className="text-sm text-slate-600">Verifying the application and existing accounts…</p>}
      {applicationError && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{applicationError}</p>}
      {application && <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3"><div className="flex flex-wrap items-center justify-between gap-2"><span className="font-semibold text-emerald-900">{application.reference}</span><StatusPill status="approved"/></div>{application.companyName && <p className="mt-1 text-xs text-emerald-800">{application.companyName}</p>}<p className="mt-1 text-xs text-emerald-800">Account details are locked to the approved application.</p></div>}
      {alreadyLinked && <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">An account already exists for this application or email. Close this form and review the existing account.</p>}
    </>}
    {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
    <Field label="Account holder name" value={name} onChange={setName} required readOnly={mode === 'linked'} disabled={busy}/>
    <Field label="Email address" value={email} onChange={setEmail} type="email" required readOnly={mode === 'linked'} disabled={busy}/>
    <div className="grid gap-3 sm:grid-cols-2">
      <Select label="Applicant type" value={type} onChange={setType} options={['individual','company']} disabled={mode === 'linked' || busy}/>
      <Select label="Partnership category" value={category} onChange={setCategory} options={mode === 'linked' && category && !NEW_CATEGORY_OPTIONS.some(option => option.startsWith(`${category}|`)) ? [...NEW_CATEGORY_OPTIONS, `${category}|${CATEGORY_LABELS[category] || category}`] : NEW_CATEGORY_OPTIONS} disabled={mode === 'linked' || busy}/>
      <Select label="Account role" value={role} onChange={value => { setRole(value); if (value === 'agent') setParentAgentId(''); }} options={['agent','sub_agent']} disabled={mode === 'linked' || busy}/>
      {mode === 'direct' && role === 'sub_agent' && <Select label="Parent Agent" value={parentAgentId} onChange={setParentAgentId} options={agents.map(agent => `${agent.id}|${agent.name} (${agent.accountReference})`)} placeholder="Select an active Agent" disabled={busy}/>}
    </div>
    {agentError && <p role="alert" className="text-sm text-rose-700">{agentError}</p>}
    <div className="flex justify-end"><button type="submit" className={primary} disabled={blocked}>{busy ? 'Creating…' : 'Create pending account'}</button></div>
  </form>;
}
function Field({ label, value, onChange, type = 'text', required = false, placeholder = '', readOnly = false, disabled = false }: { label: string; value: string; onChange: (value: string) => void; type?: string; required?: boolean; placeholder?: string; readOnly?: boolean; disabled?: boolean }) {
  return <label className="block text-sm font-medium text-slate-700">{label}<input required={required} type={type} value={value} onChange={event => onChange(event.target.value)} placeholder={placeholder} autoComplete="off" readOnly={readOnly} disabled={disabled} className={`${control} mt-1.5 read-only:bg-slate-50 disabled:bg-slate-50`}/></label>;
}
function Select({ label, value, onChange, options, placeholder, disabled = false }: { label: string; value: string; onChange: (value: string) => void; options: string[]; placeholder?: string; disabled?: boolean }) {
  return <label className="block text-sm font-medium text-slate-700">{label}<select value={value} disabled={disabled} onChange={event => onChange(event.target.value)} className={`${control} mt-1.5 disabled:bg-slate-50`}>{placeholder && <option value="">{placeholder}</option>}{options.map(option => { const [key, ...labelValue] = option.split('|'); return <option key={key} value={key}>{labelValue.join('|') || key.replaceAll('_',' ')}</option>; })}</select></label>;
}
