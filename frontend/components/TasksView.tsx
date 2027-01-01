'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { AccessibleDialog } from '@/components/AccessibleDialog';
import { StatusPill } from '@/components/StatusPill';
import { DataTable, EmptyState, ErrorState, Field, LoadingCards, PageHead, SearchBox, Tabs, filterCls, inputCls, primaryBtn, smallBtn, tdCls } from '@/components/Phase2Shared';
import { crmFetch, crmQuery, type Paged } from '@/lib/crm-api';
import { formatDate, leadBusiness, type LeadRecord } from '@/lib/crm-phase1';
import { errMsg, statusLabel, type CrmTask } from '@/lib/crm-phase2';
import Toast from './Toast';
import { useToast } from '@/lib/use-toast';

type Tab = 'all' | 'open' | 'completed' | 'overdue';
const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'all', label: 'All' }, { id: 'open', label: 'Open' },
  { id: 'completed', label: 'Completed' }, { id: 'overdue', label: 'Overdue' },
];
const EMPTY = { title: '', dueDate: '', leadId: '', projectId: '', priority: 'medium' };
const isDone = (status: string) => ['done', 'completed'].includes(status);

export function TasksView({ base }: { base: '/agent' | '/sub-agent' }) {
  const { toast, showToast, clearToast } = useToast();
  const [items, setItems] = useState<CrmTask[] | null>(null);
  const [tab, setTab] = useState<Tab>('all');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('due');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [leads, setLeads] = useState<LeadRecord[]>([]);
  const [projects, setProjects] = useState<Array<{ id: string; name: string }>>([]);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const data = await crmFetch<{ items: CrmTask[] }>(`/tasks${crmQuery({ tab, search: query, sort })}`);
      setItems(data.items ?? []);
    } catch (cause) { const m = errMsg(cause, 'Tasks could not be loaded.'); setError(m); showToast(m, 'error'); }
    finally { setLoading(false); }
  }, [tab, query, sort]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setTimeout(() => void load(), query ? 250 : 0); return () => clearTimeout(t); }, [load, query]);

  async function openNew() {
    setForm(EMPTY); setDialog(true);
    if (!leads.length) {
      try { const data = await crmFetch<Paged<LeadRecord>>(`/leads${crmQuery({ page: 1, limit: 100 })}`); setLeads(data.items ?? []); } catch { setLeads([]); }
    }
    if (!projects.length) {
      try { const data = await crmFetch<Paged<{ id: string; name: string }>>(`/projects${crmQuery({ page: 1, limit: 100 })}`); setProjects(data.items ?? []); } catch { setProjects([]); }
    }
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (form.title.trim().length < 2) { showToast('Please enter a task title.', 'error'); return; }
    setBusy(true);
    try {
      await crmFetch('/tasks', { method: 'POST', body: JSON.stringify({ title: form.title.trim(), dueDate: form.dueDate || undefined, leadId: form.leadId || undefined, projectId: form.projectId || undefined, priority: form.priority }) });
      setDialog(false); showToast('Task created.', 'success'); await load();
    } catch (cause) { showToast(errMsg(cause, 'Task could not be created.'), 'error'); }
    finally { setBusy(false); }
  }

  async function toggle(task: CrmTask) {
    const next = isDone(task.status) ? 'todo' : 'done';
    setBusy(true);
    try {
      await crmFetch(`/tasks/${task.id}`, { method: 'PATCH', body: JSON.stringify({ status: next }) });
      showToast(next === 'done' ? 'Task completed.' : 'Task reopened.', 'success');
      await load();
    } catch (cause) { showToast(errMsg(cause, 'Task could not be updated.'), 'error'); }
    finally { setBusy(false); }
  }

  const today = new Date(); today.setHours(0, 0, 0, 0);
  const isOverdue = (task: CrmTask) => !isDone(task.status) && task.dueDate && new Date(task.dueDate) < today;

  return <div className="space-y-5">
    <Toast message={toast?.message} type={toast?.type} onClose={clearToast} />
    <PageHead eyebrow="Sales" title="Tasks" sub="Follow-ups and work items across your leads and projects."
      action={<button type="button" onClick={() => void openNew()} className={primaryBtn}><Plus size={16} aria-hidden="true" />New task</button>} />
    <div className="flex flex-wrap items-center gap-3">
      <Tabs tabs={TABS} value={tab} onChange={setTab} label="Task status" />
      <SearchBox value={query} onChange={setQuery} placeholder="Search tasks…" />
      <select aria-label="Sort tasks" value={sort} onChange={(e) => setSort(e.target.value)} className={filterCls}>
        <option value="due">Sort: due date</option>
        <option value="priority">Sort: priority</option>
        <option value="title">Sort: title</option>
      </select>
    </div>
    {loading && !items ? <LoadingCards />
      : error && !items ? <ErrorState title="Tasks unavailable" message={error} onRetry={() => void load()} />
      : items && (items.length
        ? <DataTable head={['Task', 'Linked to', 'Priority', 'Due', 'Status', 'Actions']}>
            {items.map((task) => <tr key={task.id} className="hover:bg-slate-50">
              <td className={`${tdCls} font-semibold text-slate-900 ${isDone(task.status) ? 'line-through opacity-60' : ''}`}>{task.title}</td>
              <td className={tdCls}>
                {task.leadId ? <Link href={`${base}/leads`} className="focus-ring rounded font-medium text-[#1B4E2C] hover:underline">{task.leadName || 'Lead'}</Link>
                  : task.projectId ? <Link href={`${base}/projects`} className="focus-ring rounded font-medium text-[#1B4E2C] hover:underline">{task.projectName || 'Project'}</Link>
                  : '—'}
                {task.leadId && task.projectId && <span className="block text-xs text-slate-500">{task.projectName}</span>}
              </td>
              <td className={tdCls}>{statusLabel(task.priority)}</td>
              <td className={`${tdCls} ${isOverdue(task) ? 'font-semibold text-rose-700' : ''}`}>{formatDate(task.dueDate)}{isOverdue(task) ? ' (overdue)' : ''}</td>
              <td className={tdCls}><StatusPill status={task.status} /></td>
              <td className={tdCls}><button type="button" disabled={busy} onClick={() => void toggle(task)} className={smallBtn}>{isDone(task.status) ? 'Reopen' : 'Complete'}</button></td>
            </tr>)}
          </DataTable>
        : <EmptyState title={query || tab !== 'all' ? 'No tasks match' : 'No tasks yet'}
            description={query || tab !== 'all' ? 'Try a different search or tab.' : 'Create your first task to track follow-ups and delivery work.'}
            action={<button type="button" onClick={() => void openNew()} className={primaryBtn}><Plus size={16} aria-hidden="true" />New task</button>} />)}

    {dialog && <AccessibleDialog open title="New task" onClose={() => setDialog(false)}>
      <form onSubmit={save} className="space-y-4">
        <Field label="Title *"><input required minLength={2} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className={inputCls} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Due date"><input type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} className={inputCls} /></Field>
          <Field label="Priority"><select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} className={inputCls}><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></Field>
          <Field label="Lead (optional)"><select value={form.leadId} onChange={(e) => setForm({ ...form, leadId: e.target.value })} className={inputCls}><option value="">No lead</option>{leads.map((lead) => <option key={lead.id} value={lead.id}>{lead.name}{leadBusiness(lead) ? ` — ${leadBusiness(lead)}` : ''}</option>)}</select></Field>
          <Field label="Project (optional)"><select value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value })} className={inputCls}><option value="">No project</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></Field>
        </div>
        <button disabled={busy} className={`${primaryBtn} w-full justify-center`}>{busy ? 'Creating…' : 'Create task'}</button>
      </form>
    </AccessibleDialog>}
  </div>;
}
