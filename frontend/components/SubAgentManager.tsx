'use client';

import { useCallback, useEffect, useState } from 'react';
import { MailCheck, Plus, ShieldCheck } from 'lucide-react';
import { AdminDataTable, type Column } from '@/components/AdminDataTable';
import { StatusPill } from '@/components/StatusPill';
import { AccessibleDialog } from '@/components/AccessibleDialog';
import { partnerFetch, partnerQuery } from '@/lib/partner-api';
import { PERMISSION_ACTIONS, PERMISSION_RESOURCES, RESOURCE_LABELS, hasPermission, type PermissionMatrix, type PermissionResource } from '@/lib/rbac-contracts';
import type { PartnerSubAgent } from '../../shared/partner.js';
import { COMPENSATION_MODELS } from '@/lib/crm-phase1';
import Toast from './Toast';
import { useToast } from '@/lib/use-toast';

type Payload = { items: PartnerSubAgent[]; page: number; pages: number; total: number };
type Detail = { item: PartnerSubAgent; permissions: PermissionMatrix; recentActivity: Array<{ id: string; action: string; createdAt: string | null }> };
const MANAGEABLE_RESOURCES: PermissionResource[] = ['dashboard', 'applications', 'sub_agents', 'network', 'activity', 'settings', 'invitations'];

export function SubAgentManager({ agentPermissions }: { agentPermissions: PermissionMatrix }) {
  const { toast, showToast, clearToast } = useToast();
  const [items, setItems] = useState<PartnerSubAgent[]>([]); const [page, setPage] = useState(1); const [pages, setPages] = useState(1); const [total, setTotal] = useState(0); const [query, setQuery] = useState(''); const [status, setStatus] = useState(''); const [loading, setLoading] = useState(true); const [error, setError] = useState('');
  const [notice, setNotice] = useState(''); const [dialog, setDialog] = useState<'create' | 'edit' | 'permissions' | 'invite' | null>(null); const [selected, setSelected] = useState<PartnerSubAgent | null>(null); const [detail, setDetail] = useState<Detail | null>(null);
  const [form, setForm] = useState({ name: '', email: '', applicantType: 'individual', partnershipCategory: 'agents-and-companies', compensationModel: 'revenue_share', commissionPercent: '50' }); const [statusForm, setStatusForm] = useState({ status: 'suspended', reason: '' }); const [perm, setPerm] = useState<Record<string, Record<string, boolean>>>({}); const [busy, setBusy] = useState(false);

  const canCreate = hasPermission(agentPermissions, 'sub_agents', 'create');
  const canEdit = hasPermission(agentPermissions, 'sub_agents', 'edit');
  const canManage = hasPermission(agentPermissions, 'sub_agents', 'manage');
  const canInvite = hasPermission(agentPermissions, 'invitations', 'create');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const data = await partnerFetch<Payload>(`/sub-agents${partnerQuery({ page, limit: 20, q: query, status })}`);
      setItems(data.items); setPages(data.pages); setTotal(data.total);
    } catch (cause) { const m = cause instanceof Error ? cause.message : 'Sub-Agents could not be loaded.'; setError(m); showToast(m, 'error'); }
    finally { setLoading(false); }
  }, [page, query, status]);
  useEffect(() => { const timer = setTimeout(() => void load(), query ? 250 : 0); return () => clearTimeout(timer); }, [load, query]);

  async function openDetail(item: PartnerSubAgent) {
    setSelected(item); setNotice('');
    try { const data = await partnerFetch<Detail>(`/sub-agents/${item.id}`); setDetail(data); setPerm(data.permissions as unknown as Record<string, Record<string, boolean>>); } catch (cause) { const m = cause instanceof Error ? cause.message : 'Sub-Agent details could not be loaded.'; setError(m); showToast(m, 'error'); }
  }
  async function create(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setNotice(''); setError('');
    if (form.name.trim().length < 2) { const m = 'Name must be at least 2 characters.'; setError(m); showToast(m, 'error'); setBusy(false); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim())) { const m = 'Please enter a valid email address.'; setError(m); showToast(m, 'error'); setBusy(false); return; }
    const commissionPercent = Number(form.commissionPercent);
    if (Number.isNaN(commissionPercent) || commissionPercent < 0 || commissionPercent > 100) { const m = 'Commission % must be a number between 0 and 100.'; setError(m); showToast(m, 'error'); setBusy(false); return; }
    try { await partnerFetch('/sub-agents', { method: 'POST', body: JSON.stringify({ ...form, commissionPercent }) }); setDialog(null); setForm({ name: '', email: '', applicantType: 'individual', partnershipCategory: 'agents-and-companies', compensationModel: 'revenue_share', commissionPercent: '50' }); setNotice('Sub-Agent created as pending activation. No invitation was sent.'); showToast('Sub-Agent created as pending activation. No invitation was sent.', 'success'); await load(); }
    catch (cause) { const m = cause instanceof Error ? cause.message : 'Sub-Agent could not be created.'; setError(m); showToast(m, 'error'); }
    finally { setBusy(false); }
  }
  async function updateStatus(event: React.FormEvent) {
    event.preventDefault(); if (!selected) return; setBusy(true); setNotice('');
    try { await partnerFetch(`/sub-agents/${selected.id}`, { method: 'PATCH', body: JSON.stringify(statusForm) }); setDialog(null); setNotice('Sub-Agent updated.'); showToast('Sub-Agent updated.', 'success'); await load(); }
    catch (cause) { const m = cause instanceof Error ? cause.message : 'Sub-Agent could not be updated.'; setError(m); showToast(m, 'error'); }
    finally { setBusy(false); }
  }
  async function savePermissions(event: React.FormEvent) {
    event.preventDefault(); if (!selected) return; setBusy(true); setNotice('');
    try { await partnerFetch(`/sub-agents/${selected.id}/permissions`, { method: 'POST', body: JSON.stringify({ permissions: perm }) }); setDialog(null); setNotice('Permissions updated.'); showToast('Permissions updated.', 'success'); await load(); }
    catch (cause) { const m = cause instanceof Error ? cause.message : 'Permissions could not be updated.'; setError(m); showToast(m, 'error'); }
    finally { setBusy(false); }
  }
  async function invite(event: React.FormEvent) {
    event.preventDefault(); if (!selected) return; setBusy(true); setNotice('');
    try { await partnerFetch('/invitations', { method: 'POST', body: JSON.stringify({ accountId: selected.id }) }); setDialog(null); setNotice('Invitation recorded. No email is sent in development.'); showToast('Invitation recorded. No email is sent in development.', 'success'); await load(); }
    catch (cause) { const m = cause instanceof Error ? cause.message : 'Invitation could not be recorded.'; setError(m); showToast(m, 'error'); }
    finally { setBusy(false); }
  }

  const columns: Column<PartnerSubAgent>[] = [
    { key: 'name', label: 'Sub-Agent', render: (item) => <button type="button" onClick={() => void openDetail(item)} className="focus-ring text-left"><p className="truncate font-semibold text-slate-900">{item.name}</p><p className="truncate text-xs text-slate-500">{item.email}</p></button> },
    { key: 'reference', label: 'Reference', render: (item) => <span className="font-mono text-xs text-[#1B4E2C]">{item.accountReference}</span> },
    { key: 'status', label: 'Status', render: (item) => <StatusPill status={item.status} /> },
    { key: 'actions', label: 'Actions', render: (item) => <div className="flex flex-wrap gap-2">{canEdit && <button type="button" onClick={() => { setSelected(item); setStatusForm({ status: 'suspended', reason: '' }); setDialog('edit'); }} className="focus-ring rounded-lg border border-slate-300 px-2 py-1 text-xs font-semibold hover:bg-slate-50">Manage</button>}{canManage && <button type="button" onClick={() => void openDetail(item).then(() => setDialog('permissions'))} className="focus-ring rounded-lg border border-slate-300 px-2 py-1 text-xs font-semibold hover:bg-slate-50">Permissions</button>}{canInvite && item.status === 'pending_activation' && <button type="button" onClick={() => { setSelected(item); setDialog('invite'); }} className="focus-ring inline-flex items-center gap-1 rounded-lg border border-emerald-200 px-2 py-1 text-xs font-semibold text-[#1B4E2C] hover:bg-emerald-50"><MailCheck size={13} aria-hidden="true" />Invite</button>}</div> },
  ];

  return <div className="space-y-5">
    <Toast message={toast?.message} type={toast?.type} onClose={clearToast}/>
    <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-sm font-medium text-[#1B4E2C]">Partnership</p><h1 className="mt-1 text-2xl font-semibold tracking-tight">Sub-Agents</h1><p className="mt-1 text-sm text-slate-600">Your assigned Sub-Agent network.</p></div>{canCreate && <button type="button" onClick={() => setDialog('create')} className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#1B4E2C] px-3 text-sm font-semibold text-white hover:bg-[#153f24]"><Plus size={16} aria-hidden="true" />Create Sub-Agent</button>}</div>
    {notice && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{notice}</p>}
    <label className="block max-w-xs text-sm font-medium text-slate-700">Status<select value={status} onChange={(event) => { setPage(1); setStatus(event.target.value); }} className="focus-ring mt-1.5 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3"><option value="">All statuses</option><option value="pending_activation">Pending activation</option><option value="active">Active</option><option value="suspended">Suspended</option><option value="disabled">Disabled</option></select></label>
    <AdminDataTable columns={columns} rows={items} loading={loading} error={error} query={query} onQuery={(value) => { setPage(1); setQuery(value); }} page={page} pages={pages} total={total} onPage={setPage} emptyTitle="No Sub-Agents found" emptyDescription="Create a Sub-Agent account manually, then initiate an invitation separately." onRetry={() => void load()} rowKey={(item) => item.id} />
    {detail && <div className="rounded-xl border border-slate-200 bg-white p-5"><div className="flex items-center gap-3"><ShieldCheck size={18} className="text-[#1B4E2C]" aria-hidden="true" /><div><h2 className="font-semibold">Recent Sub-Agent activity</h2><p className="text-xs text-slate-500">Latest 20 audit events for {detail.item.name}</p></div></div>{detail.recentActivity.length ? <ul className="mt-4 divide-y divide-slate-100">{detail.recentActivity.map((event) => <li key={event.id} className="py-2 text-sm"><span className="font-medium capitalize">{event.action.replaceAll('_', ' ')}</span><span className="ml-2 text-xs text-slate-500">{event.createdAt ? new Date(event.createdAt).toLocaleString() : ''}</span></li>)}</ul> : <p className="mt-4 text-sm text-slate-500">No audit events recorded yet.</p>}</div>}

    {dialog === 'create' && <AccessibleDialog open={Boolean(dialog)} title="Create Sub-Agent" onClose={() => setDialog(null)}><form onSubmit={create} className="space-y-4"><p className="text-sm text-slate-600">Creates a pending account only. Activation requires a separate manual invitation.</p><label className="block text-sm font-medium">Name<input required minLength={2} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="focus-ring mt-1.5 min-h-10 w-full rounded-lg border border-slate-300 px-3" /></label><label className="block text-sm font-medium">Email<input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="focus-ring mt-1.5 min-h-10 w-full rounded-lg border border-slate-300 px-3" /></label><label className="block text-sm font-medium">Applicant type<select value={form.applicantType} onChange={(e) => setForm({ ...form, applicantType: e.target.value })} className="focus-ring mt-1.5 min-h-10 w-full rounded-lg border border-slate-300 px-3"><option value="individual">Individual</option><option value="company">Company</option></select></label><label className="block text-sm font-medium">Partnership category<select value={form.partnershipCategory} onChange={(e) => setForm({ ...form, partnershipCategory: e.target.value })} className="focus-ring mt-1.5 min-h-10 w-full rounded-lg border border-slate-300 px-3"><option value="agents-and-companies">Agents &amp; Companies</option><option value="software-builders">Software Builders</option><option value="product-api-integration">Product &amp; API Integration Partners</option><option value="agency-partnerships">Agency Partnerships</option></select></label><div className="grid gap-4 sm:grid-cols-2"><label className="block text-sm font-medium">Compensation Model<select value={form.compensationModel} onChange={(e) => setForm({ ...form, compensationModel: e.target.value })} className="focus-ring mt-1.5 min-h-10 w-full rounded-lg border border-slate-300 px-3">{COMPENSATION_MODELS.map((model) => <option key={model.id} value={model.id}>{model.label}</option>)}</select></label><label className="block text-sm font-medium">Commission %<input type="number" min="0" max="100" step="any" value={form.commissionPercent} onChange={(e) => setForm({ ...form, commissionPercent: e.target.value })} className="focus-ring mt-1.5 min-h-10 w-full rounded-lg border border-slate-300 px-3" /></label></div><button disabled={busy} className="focus-ring min-h-10 w-full rounded-lg bg-[#1B4E2C] px-4 font-semibold text-white disabled:opacity-60">{busy ? 'Creating…' : 'Create pending account'}</button></form></AccessibleDialog>}
    {dialog === 'edit' && selected && <AccessibleDialog open={Boolean(dialog)} title={`Manage ${selected.name}`} onClose={() => setDialog(null)}><form onSubmit={updateStatus} className="space-y-4"><label className="block text-sm font-medium">Status<select value={statusForm.status} onChange={(e) => setStatusForm({ ...statusForm, status: e.target.value })} className="focus-ring mt-1.5 min-h-10 w-full rounded-lg border border-slate-300 px-3"><option value="active">Active</option><option value="suspended">Suspended</option><option value="disabled">Disabled</option></select></label>{statusForm.status !== 'active' && <label className="block text-sm font-medium">Reason<input required minLength={3} value={statusForm.reason} onChange={(e) => setStatusForm({ ...statusForm, reason: e.target.value })} className="focus-ring mt-1.5 min-h-10 w-full rounded-lg border border-slate-300 px-3" /></label>}<p className="text-xs text-slate-500">Pending accounts cannot be activated here; use the manual invitation flow.</p><button disabled={busy} className="focus-ring min-h-10 w-full rounded-lg bg-[#1B4E2C] px-4 font-semibold text-white disabled:opacity-60">{busy ? 'Saving…' : 'Save changes'}</button></form></AccessibleDialog>}
    {dialog === 'permissions' && selected && <AccessibleDialog open={Boolean(dialog)} title={`Permissions for ${selected.name}`} onClose={() => setDialog(null)}><form onSubmit={savePermissions} className="space-y-4"><p className="text-sm text-slate-600">Grant only permissions you hold. Actions are checkboxes per resource.</p><div className="max-h-80 space-y-3 overflow-y-auto pr-1">{MANAGEABLE_RESOURCES.map((resource) => <div key={resource} className="rounded-lg border border-slate-200 p-3"><p className="text-sm font-semibold">{RESOURCE_LABELS[resource]}</p><div className="mt-2 flex flex-wrap gap-3">{PERMISSION_ACTIONS.filter((action) => action !== 'delete' && action !== 'approve').map((action) => <label key={action} className="inline-flex items-center gap-1.5 text-sm"><input type="checkbox" checked={Boolean(perm[resource]?.[action])} onChange={(e) => setPerm((current) => ({ ...current, [resource]: { ...(current[resource] || {}), [action]: e.target.checked } }))} />{action}</label>)}</div></div>)}</div><button disabled={busy} className="focus-ring min-h-10 w-full rounded-lg bg-[#1B4E2C] px-4 font-semibold text-white disabled:opacity-60">{busy ? 'Saving…' : 'Save permissions'}</button></form></AccessibleDialog>}
    {dialog === 'invite' && selected && <AccessibleDialog open={Boolean(dialog)} title={`Initiate invitation for ${selected.name}`} onClose={() => setDialog(null)}><form onSubmit={invite} className="space-y-4"><p className="text-sm text-slate-600">This records a manual activation invitation. No email is sent from the development CRM.</p><button disabled={busy} className="focus-ring min-h-10 w-full rounded-lg bg-[#1B4E2C] px-4 font-semibold text-white disabled:opacity-60">{busy ? 'Recording…' : 'Record invitation'}</button></form></AccessibleDialog>}
  </div>;
}


