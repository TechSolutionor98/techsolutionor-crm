'use client';


import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, ShieldCheck } from 'lucide-react';
import type { PermissionAction, PermissionMatrix, PermissionResource, Role } from '@/lib/rbac-contracts';
import Toast from './Toast';
import { useToast } from '@/lib/use-toast';
type RoleEntry = { role: Role; permissions: PermissionMatrix; overrides: Record<string, Record<string, boolean>> | null; updatedAt: string | null };
type RolesPayload = { actions: PermissionAction[]; resources: PermissionResource[]; roles: RoleEntry[] };

const ROLE_LABELS: Record<Role, string> = { super_admin: 'Super Admin', agent: 'Agent', sub_agent: 'Sub-Agent' };
const RESOURCE_LABELS: Record<PermissionResource, string> = {
  dashboard: 'Dashboard', applications: 'Partner applications', accounts: 'Partner accounts', invitations: 'Activation invitations',
  agents: 'Agents', sub_agents: 'Sub-Agents', network: 'Agent network', activity: 'Activity logs', settings: 'Settings', roles: 'Roles & permissions',
  leads: 'Leads', clients: 'Clients', services: 'Service catalog', projects: 'Projects', proposals: 'Proposals',
};

export function RolesPermissionsPage() {
  return <RolesPermissionsManager />;
}
export function RolesPermissionsManager() {
  const { toast, showToast, clearToast } = useToast();
  const [payload, setPayload] = useState<RolesPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyRole, setBusyRole] = useState<Role | null>(null);
  const [draft, setDraft] = useState<Record<string, Record<string, boolean>>>({});

  const load = useCallback(async () => {
    setLoading(true); setError(''); setNotice('');
    try {
      const response = await fetch('/api/admin/roles', { cache: 'no-store' });
      const body = await response.json();
      if (!response.ok || !body?.ok) throw new Error(body?.error?.message || 'Role permissions could not be loaded.');
      const data = body.data as RolesPayload;
      setPayload(data);
      const next: Record<string, Record<string, boolean>> = {};
      for (const entry of data.roles) {
        if (entry.role === 'super_admin') continue;
        const row: Record<string, boolean> = {};
        for (const resource of data.resources) {
          const granted = new Set(entry.permissions[resource] || []);
          for (const action of data.actions) row[`${resource}.${action}`] = granted.has(action);
        }
        next[entry.role] = row;
      }
      setDraft(next);
    } catch (cause) { const message = cause instanceof Error ? cause.message : 'Role permissions could not be loaded.'; setError(message); showToast(message, 'error'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function save(role: Role) {
    setBusyRole(role); setError(''); setNotice('');
    try {
      const overrides: Record<string, Record<string, boolean>> = {};
      const row = draft[role] || {};
      for (const key of Object.keys(row)) {
        const [resource, action] = key.split('.');
        overrides[resource] = overrides[resource] || {};
        overrides[resource][action] = row[key];
      }
      const response = await fetch(`/api/admin/roles/${role}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ overrides }) });
      const body = await response.json();
      if (!response.ok || !body?.ok) throw new Error(body?.error?.message || 'Permissions could not be saved.');
      const saved = `${ROLE_LABELS[role]} permissions saved.`;
      setNotice(saved);
      showToast(saved, 'success');
      await load();
    } catch (cause) { const message = cause instanceof Error ? cause.message : 'Permissions could not be saved.'; setError(message); showToast(message, 'error'); }
    finally { setBusyRole(null); }
  }

  function toggle(role: Role, key: string, value: boolean) {
    setDraft((current) => ({ ...current, [role]: { ...(current[role] || {}), [key]: value } }));
  }

  if (loading && !payload) return <div className="space-y-5" aria-busy="true" aria-label="Loading roles"><Toast message={toast?.message} type={toast?.type} onClose={clearToast} /><div className="h-9 w-72 animate-pulse rounded bg-slate-200" /><div className="h-96 animate-pulse rounded-xl bg-white ring-1 ring-slate-200" /></div>;
  if (error && !payload) return <><Toast message={toast?.message} type={toast?.type} onClose={clearToast} /><section className="rounded-xl border border-rose-200 bg-rose-50 p-6" role="alert"><h1 className="text-lg font-semibold text-rose-950">Roles unavailable</h1><p className="mt-1 text-sm text-rose-800">{error}</p><button type="button" onClick={() => void load()} className="focus-ring mt-4 inline-flex items-center gap-2 rounded-lg bg-[#1B4E2C] px-3 py-2 text-sm font-semibold text-white hover:bg-[#153f24]"><RefreshCw size={15} aria-hidden="true" />Retry</button></section></>;
  if (!payload) return null;

  return <div className="space-y-6">
    <Toast message={toast?.message} type={toast?.type} onClose={clearToast} />
    <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-sm font-medium text-[#1B4E2C]">Access control</p><h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">Roles &amp; permissions</h1><p className="mt-1 max-w-2xl text-sm text-slate-600">Super Admin authority is fixed. Agent and Sub-Agent access is granted page by page and action by action. Changes apply to new API requests immediately.</p></div><button type="button" onClick={() => void load()} className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"><RefreshCw size={15} aria-hidden="true" />Refresh</button></div>
    {notice && <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-900">{notice}</div>}
    {error && <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2 text-sm text-rose-900">{error}</div>}
    {payload.roles.map((entry) => {
      const locked = entry.role === 'super_admin';
      const row = draft[entry.role] || {};
      return <section key={entry.role} className="rounded-xl bg-white ring-1 ring-slate-200">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-3"><span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#1B4E2C] text-white"><ShieldCheck size={17} aria-hidden="true" /></span><div><h2 className="text-base font-semibold text-slate-950">{ROLE_LABELS[entry.role]}</h2><p className="text-xs text-slate-500">{locked ? 'Full management authority, always enabled.' : 'Uncheck an action to deny it for this role.'}</p></div></div>
          {!locked && <button type="button" onClick={() => void save(entry.role)} disabled={busyRole === entry.role} className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#1B4E2C] px-4 text-sm font-semibold text-white hover:bg-[#153f24] disabled:opacity-60">{busyRole === entry.role ? 'Saving…' : 'Save changes'}</button>}
        </header>
        <div className="overflow-x-auto"><table className="w-full border-collapse text-sm"><thead><tr className="border-b border-slate-200 bg-slate-50/70 text-left text-xs font-semibold uppercase tracking-wide text-slate-500"><th className="px-5 py-3 font-semibold">Page / resource</th>{payload.actions.map((action) => <th key={action} className="px-4 py-3 text-center font-semibold capitalize">{action}</th>)}</tr></thead><tbody>{payload.resources.map((resource, index) => <tr key={resource} className={index % 2 ? 'bg-slate-50/40' : ''}><th scope="row" className="px-5 py-3 text-left font-medium text-slate-800">{RESOURCE_LABELS[resource]}</th>{payload.actions.map((action) => { const key = `${resource}.${action}`; return <td key={action} className="px-4 py-3 text-center"><input type="checkbox" className="h-4 w-4 rounded border-slate-300 accent-[#1B4E2C]" checked={locked ? true : Boolean(row[key])} disabled={locked} onChange={(event) => toggle(entry.role, key, event.target.checked)} aria-label={`${RESOURCE_LABELS[resource]} ${action} for ${ROLE_LABELS[entry.role]}`} /></td>; })}</tr>)}</tbody></table></div>
      </section>;
    })}
  </div>;
}
