'use client';

import { useCallback, useEffect, useState } from 'react';
import { Copy, Plus } from 'lucide-react';
import { AccessibleDialog } from '@/components/AccessibleDialog';
import { StatusPill } from '@/components/StatusPill';
import { DataTable, EmptyState, ErrorState, Field, LoadingCards, PageHead, inputCls, primaryBtn, smallBtn, tdCls } from '@/components/Phase2Shared';
import { crmFetch } from '@/lib/crm-api';
import { formatDate } from '@/lib/crm-phase1';
import { errMsg, statusLabel, type TeamInviteResult, type TeamMember } from '@/lib/crm-phase2';
import Toast from './Toast';
import { useToast } from '@/lib/use-toast';

const ROLES = [
  { id: 'salesperson', label: 'Salesperson' },
  { id: 'manager', label: 'Manager' },
  { id: 'support', label: 'Support' },
  { id: 'admin', label: 'Admin' },
];

export function TeamView() {
  const { toast, showToast, clearToast } = useToast();
  const [items, setItems] = useState<TeamMember[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [form, setForm] = useState({ email: '', role: 'salesperson' });
  const [invite, setInvite] = useState<TeamInviteResult | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { const data = await crmFetch<{ items: TeamMember[] }>('/team'); setItems(data.items ?? []); }
    catch (cause) { const m = errMsg(cause, 'Your team could not be loaded.'); setError(m); showToast(m, 'error'); }
    finally { setLoading(false); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [load]);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim())) { showToast('Please enter a valid email address.', 'error'); return; }
    setBusy(true);
    try {
      const result = await crmFetch<TeamInviteResult>('/team/invite', { method: 'POST', body: JSON.stringify({ email: form.email.trim(), role: form.role }) });
      setDialog(false); setForm({ email: '', role: 'salesperson' }); setInvite(result);
      showToast(result.emailSent ? 'Invitation created and email sent.' : 'Invitation created. Share the activation link below.', result.emailSent ? 'success' : 'info');
      await load();
    } catch (cause) { showToast(errMsg(cause, 'Invitation could not be created.'), 'error'); }
    finally { setBusy(false); }
  }

  async function remove(member: TeamMember) {
    if (!window.confirm(`Remove ${member.email} from your team?`)) return;
    setBusy(true);
    try {
      await crmFetch(`/team/${member.id}`, { method: 'DELETE' });
      showToast('Team member removed.', 'success');
      await load();
    } catch (cause) { showToast(errMsg(cause, 'Team member could not be removed.'), 'error'); }
    finally { setBusy(false); }
  }

  async function copyLink(link: string) {
    try { await navigator.clipboard.writeText(link); showToast('Activation link copied.', 'success'); }
    catch { showToast('Copy the activation link manually from the box below.', 'info'); }
  }

  return <div className="space-y-5">
    <Toast message={toast?.message} type={toast?.type} onClose={clearToast} />
    <PageHead eyebrow="Team" title="Team" sub="People you invite to work in your CRM workspace."
      action={<button type="button" onClick={() => setDialog(true)} className={primaryBtn}><Plus size={16} aria-hidden="true" />Invite member</button>} />

    {invite && <section className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-5" role="status">
      <h2 className="font-semibold text-slate-950">Invitation created{invite.item?.email ? ` for ${invite.item.email}` : ''}</h2>
      <p className="mt-1 text-sm text-slate-600">
        {invite.emailSent ? 'The activation email was sent.' : 'The activation email was not sent — share this link with them directly.'}
        {invite.emailNote ? ` ${invite.emailNote}` : ''}
      </p>
      {invite.activationLink && <div className="mt-3 flex flex-wrap items-center gap-2">
        <code className="min-w-0 flex-1 break-all rounded-lg bg-white px-3 py-2 text-xs ring-1 ring-slate-200">{invite.activationLink}</code>
        <button type="button" onClick={() => void copyLink(invite.activationLink!)} className={`${smallBtn} inline-flex items-center gap-1`}><Copy size={13} aria-hidden="true" />Copy link</button>
      </div>}
      <button type="button" onClick={() => setInvite(null)} className={`${smallBtn} mt-3`}>Dismiss</button>
    </section>}

    {loading && !items ? <LoadingCards />
      : error && !items ? <ErrorState title="Team unavailable" message={error} onRetry={() => void load()} />
      : items && (items.length
        ? <DataTable head={['Member', 'Role', 'Status', 'Joined', 'Actions']}>
            {items.map((member) => <tr key={member.id} className="hover:bg-slate-50">
              <td className={tdCls}><p className="font-semibold text-slate-900">{member.name || member.email}</p>{member.name && <p className="text-xs text-slate-500">{member.email}</p>}</td>
              <td className={tdCls}>{statusLabel(member.role)}</td>
              <td className={tdCls}><StatusPill status={member.status} /></td>
              <td className={tdCls}>{formatDate(member.joinedAt)}</td>
              <td className={tdCls}><button type="button" disabled={busy} onClick={() => void remove(member)} className="focus-ring rounded-lg border border-rose-200 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-60">Remove</button></td>
            </tr>)}
          </DataTable>
        : <EmptyState title="No team members yet" description="Invite a team member by email. They set their own password from the activation link."
            action={<button type="button" onClick={() => setDialog(true)} className={primaryBtn}><Plus size={16} aria-hidden="true" />Invite member</button>} />)}

    {dialog && <AccessibleDialog open title="Invite team member" onClose={() => setDialog(false)}>
      <form onSubmit={save} className="space-y-4">
        <Field label="Email *"><input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputCls} /></Field>
        <Field label="Role"><select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} className={inputCls}>{ROLES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</select></Field>
        <p className="text-sm text-slate-500">They will receive an activation link to set their password. If email is not configured, you can copy and share the link yourself.</p>
        <button disabled={busy} className={`${primaryBtn} w-full justify-center`}>{busy ? 'Inviting…' : 'Send invitation'}</button>
      </form>
    </AccessibleDialog>}
  </div>;
}
