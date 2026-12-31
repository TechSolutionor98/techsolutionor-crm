'use client';

import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { AdminDataTable, type Column } from '@/components/AdminDataTable';
import { StatusPill } from '@/components/StatusPill';
import { AccessibleDialog } from '@/components/AccessibleDialog';
import { crmFetch, crmQuery, type Paged } from '@/lib/crm-api';
import { PROJECT_STATUSES, TASK_STATUSES, type Client, type Project, type ProjectTask, type ServiceCatalogItem } from '@/shared/crm-contracts';
import Toast from './Toast';
import { useToast } from '@/lib/use-toast';

type Form = { name: string; clientId: string; description: string; status: string; progress: string; startDate: string; endDate: string };
const EMPTY: Form = { name: '', clientId: '', description: '', status: 'planning', progress: '0', startDate: '', endDate: '' };
type TaskForm = { title: string; description: string; status: string; priority: string; dueDate: string };
type ActivityItem = { id: string; message: string; createdAt: string };

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block text-sm font-medium">{label}{children}</label>;
}
const inputCls = 'focus-ring mt-1.5 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm';
function dateValue(value: string | null): string { return value ? value.slice(0, 10) : ''; }

export function ProjectsManager() {
  const { toast, showToast, clearToast } = useToast();
  const [items, setItems] = useState<Project[]>([]);
  const [page, setPage] = useState(1); const [pages, setPages] = useState(1); const [total, setTotal] = useState(0);
  const [query, setQuery] = useState(''); const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true); const [error, setError] = useState(''); const [notice, setNotice] = useState('');
  const [dialog, setDialog] = useState<'create' | 'edit' | 'detail' | 'task' | 'note' | null>(null);
  const [selected, setSelected] = useState<Project | null>(null);
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [form, setForm] = useState<Form>(EMPTY);
  const [clients, setClients] = useState<Client[]>([]); const [services, setServices] = useState<ServiceCatalogItem[]>([]);
  const [serviceIds, setServiceIds] = useState<string[]>([]);
  const [taskForm, setTaskForm] = useState<TaskForm>({ title: '', description: '', status: 'todo', priority: 'medium', dueDate: '' });
  const [note, setNote] = useState(''); const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const data = await crmFetch<Paged<Project>>(`/projects${crmQuery({ page, limit: 20, q: query, status })}`);
      setItems(data.items); setPages(data.pages); setTotal(data.total);
    } catch (cause) { const m = cause instanceof Error ? cause.message : 'Projects could not be loaded.'; setError(m); showToast(m, 'error'); }
    finally { setLoading(false); }
  }, [page, query, status]);
  useEffect(() => { const t = setTimeout(() => void load(), query ? 250 : 0); return () => clearTimeout(t); }, [load, query]);

  async function loadLookups() {
    try { const c = await crmFetch<Paged<Client>>('/clients?limit=100'); setClients(c.items); } catch { setClients([]); }
    try { const s = await crmFetch<Paged<ServiceCatalogItem>>('/services?limit=100'); setServices(s.items); } catch { setServices([]); }
  }
  function openCreate() { setForm(EMPTY); setServiceIds([]); void loadLookups(); setDialog('create'); }
  function openEdit(project: Project) { setSelected(project); setForm({ name: project.name, clientId: project.clientId, description: project.description, status: project.status, progress: String(project.progress), startDate: dateValue(project.startDate), endDate: dateValue(project.endDate) }); setServiceIds(project.serviceIds); void loadLookups(); setDialog('edit'); }
  async function openDetail(project: Project) {
    setSelected(project); setActivity([]); setDialog('detail');
    try { const data = await crmFetch<{ items: ActivityItem[] }>(`/projects/${project.id}/activity`); setActivity(data.items); } catch { setActivity([]); }
  }
  function projectPayload() {
    return { name: form.name, description: form.description, status: form.status, progress: Number(form.progress || 0), serviceIds, startDate: form.startDate || undefined, endDate: form.endDate || undefined };
  }
  async function run(fn: () => Promise<unknown>, success: string, fail: string) {
    setBusy(true); setNotice('');
    try { await fn(); setDialog(null); setNotice(success); showToast(success, 'success'); await load(); }
    catch (cause) { const m = cause instanceof Error ? cause.message : fail; setError(m); showToast(m, 'error'); }
    finally { setBusy(false); }
  }  async function save(event: React.FormEvent) {
    event.preventDefault();
    setError(''); setNotice('');
    if (form.name.trim().length < 2) { showToast('Please enter a project name with at least 2 characters.', 'error'); return; }
    if (dialog !== 'edit' && !form.clientId) { showToast('Please select a client for this project.', 'error'); return; }
    const progress = Number(form.progress || 0);
    if (Number.isNaN(progress) || progress < 0 || progress > 100) { showToast('Progress must be a number between 0 and 100.', 'error'); return; }
    if (form.startDate && form.endDate && form.endDate < form.startDate) { showToast('End date cannot be before the start date.', 'error'); return; }
    if (dialog === 'edit' && selected) void run(() => crmFetch(`/projects/${selected.id}`, { method: 'PATCH', body: JSON.stringify(projectPayload()) }), 'Project updated.', 'Project could not be updated.');
    else void run(() => crmFetch('/projects', { method: 'POST', body: JSON.stringify({ ...projectPayload(), clientId: form.clientId }) }), 'Project created.', 'Project could not be created.');
  }
  async function saveTask(event: React.FormEvent) {
    event.preventDefault(); if (!selected) return;
    void run(() => crmFetch('/tasks', { method: 'POST', body: JSON.stringify({ projectId: selected.id, title: taskForm.title, description: taskForm.description, status: taskForm.status, priority: taskForm.priority, dueDate: taskForm.dueDate || undefined }) }), 'Task added.', 'Task could not be added.');
  }
  async function updateTask(task: ProjectTask, patch: Record<string, unknown>) {
    void run(() => crmFetch(`/tasks/${task.id}`, { method: 'PATCH', body: JSON.stringify(patch) }), 'Task updated.', 'Task could not be updated.');
  }
  async function saveNote(event: React.FormEvent) {
    event.preventDefault(); if (!selected) return;
    void run(() => crmFetch(`/projects/${selected.id}/notes`, { method: 'POST', body: JSON.stringify({ note }) }), 'Note added.', 'Note could not be added.');
  }
  async function removeProject(project: Project) { if (window.confirm('Delete project ' + project.reference + '?')) void run(() => crmFetch(`/projects/${project.id}`, { method: 'DELETE' }), 'Project deleted.', 'Project could not be deleted.'); }

  const columns: Column<Project>[] = [
    { key: 'name', label: 'Project', render: (project) => <div><p className="font-semibold text-slate-900">{project.name}</p><p className="text-xs text-slate-500">{project.reference}</p></div> },
    { key: 'client', label: 'Client', render: (project) => project.clientName || '—' },
    { key: 'status', label: 'Status', render: (project) => <StatusPill status={project.status} /> },
    { key: 'progress', label: 'Progress', render: (project) => `${project.progress}%` },
    { key: 'tasks', label: 'Tasks', render: (project) => `${project.tasks.filter((t) => t.status === 'done').length}/${project.tasks.length} done` },
    { key: 'actions', label: 'Actions', render: (project) => (
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" onClick={() => void openDetail(project)} className="focus-ring rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-50">Details</button>
        <button type="button" onClick={() => openEdit(project)} className="focus-ring rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-50">Edit</button>
        <button type="button" onClick={() => void removeProject(project)} className="focus-ring rounded-lg border border-rose-200 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50">Delete</button>
      </div>) },
  ];

  return <div className="space-y-4">
    <Toast message={toast?.message} type={toast?.type} onClose={clearToast} />
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h1 className="text-xl font-semibold">Projects</h1><p className="text-sm text-slate-500">Client projects, milestones and tasks.</p></div>
      <button type="button" onClick={openCreate} className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#1B4E2C] px-4 text-sm font-semibold text-white"><Plus size={16} aria-hidden="true" />New project</button>
    </div>
    <select aria-label="Filter by status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="focus-ring min-h-10 rounded-lg border border-slate-300 px-3 text-sm"><option value="">All statuses</option>{PROJECT_STATUSES.map((s) => <option key={s} value={s}>{s.replaceAll('_', ' ')}</option>)}</select>
    {notice && <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 ring-1 ring-emerald-200">{notice}</p>}
    <AdminDataTable columns={columns} rows={items} loading={loading} error={error} query={query} onQuery={(v) => { setQuery(v); setPage(1); }} page={page} pages={pages} total={total} onPage={setPage} emptyTitle="No projects found" emptyDescription="Create a project or adjust the search and filters." onRetry={() => void load()} rowKey={(project) => project.id} />    {(dialog === 'create' || dialog === 'edit') && <AccessibleDialog open={Boolean(dialog)} wide title={dialog === 'edit' ? `Edit ${selected?.name ?? 'project'}` : 'New project'} onClose={() => setDialog(null)}><form onSubmit={save} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Project name"><input required minLength={2} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} /></Field>
        {dialog === 'create' && <Field label="Client"><select required value={form.clientId} onChange={(e) => setForm({ ...form, clientId: e.target.value })} className={inputCls}><option value="">Select client</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.name} — {c.email}</option>)}</select></Field>}
        <Field label="Status"><select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className={inputCls}>{PROJECT_STATUSES.map((s) => <option key={s} value={s}>{s.replaceAll('_', ' ')}</option>)}</select></Field>
        <Field label="Progress %"><input type="number" min="0" max="100" value={form.progress} onChange={(e) => setForm({ ...form, progress: e.target.value })} className={inputCls} /></Field>
        <Field label="Start date"><input type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} className={inputCls} /></Field>
        <Field label="End date"><input type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} className={inputCls} /></Field>
      </div>
      <Field label="Description"><textarea rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={inputCls} /></Field>
      <fieldset className="rounded-lg border border-slate-200 p-3"><legend className="px-1 text-sm font-medium">Services</legend><div className="flex flex-wrap gap-3">{services.length ? services.map((service) => <label key={service.id} className="inline-flex items-center gap-1.5 text-sm"><input type="checkbox" checked={serviceIds.includes(service.id)} onChange={(e) => setServiceIds((current) => e.target.checked ? [...current, service.id] : current.filter((id) => id !== service.id))} />{service.name}</label>) : <p className="text-sm text-slate-500">No services available.</p>}</div></fieldset>
      <button disabled={busy} className="focus-ring min-h-10 w-full rounded-lg bg-[#1B4E2C] px-4 font-semibold text-white disabled:opacity-60">{busy ? 'Saving…' : 'Save project'}</button>
    </form></AccessibleDialog>}
    {dialog === 'detail' && selected && <AccessibleDialog open={Boolean(dialog)} wide title={`Project ${selected.name}`} onClose={() => setDialog(null)}><div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm"><p className="font-semibold">{selected.clientName}</p><p className="text-xs text-slate-500">{selected.reference} — {selected.progress}% complete</p></div>
        <div className="flex gap-2">
          <button type="button" onClick={() => { setTaskForm({ title: '', description: '', status: 'todo', priority: 'medium', dueDate: '' }); setDialog('task'); }} className="focus-ring rounded-lg bg-[#1B4E2C] px-3 py-1.5 text-xs font-semibold text-white">Add task</button>
          <button type="button" onClick={() => { setNote(''); setDialog('note'); }} className="focus-ring rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-50">Add note</button>
        </div>
      </div>
      <section><h3 className="mb-2 text-sm font-semibold">Milestones</h3>{selected.milestones.length ? <ul className="space-y-2">{selected.milestones.map((m) => <li key={m.id} className="flex items-center justify-between rounded-lg border border-slate-200 p-3 text-sm"><span>{m.name}</span><span className="text-xs text-slate-500">{m.status} — {m.progress}%</span></li>)}</ul> : <p className="text-sm text-slate-500">No milestones.</p>}</section>
      <section><h3 className="mb-2 text-sm font-semibold">Tasks</h3>{selected.tasks.length ? <ul className="space-y-2">{selected.tasks.map((task) => <li key={task.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3 text-sm"><div><p className="font-medium">{task.title}</p><p className="text-xs text-slate-500">{task.priority} priority</p></div><select aria-label={`Status for ${task.title}`} value={task.status} onChange={(e) => void updateTask(task, { status: e.target.value })} className="focus-ring min-h-8 rounded-lg border border-slate-300 px-2 text-xs">{TASK_STATUSES.map((s) => <option key={s} value={s}>{s.replaceAll('_', ' ')}</option>)}</select></li>)}</ul> : <p className="text-sm text-slate-500">No tasks.</p>}</section>
      <section><h3 className="mb-2 text-sm font-semibold">Activity</h3>{activity.length ? <ul className="space-y-2">{activity.map((item) => <li key={item.id} className="rounded-lg border border-slate-200 p-3 text-sm"><p>{item.message}</p><p className="text-xs text-slate-500">{new Date(item.createdAt).toLocaleString()}</p></li>)}</ul> : <p className="text-sm text-slate-500">No activity recorded.</p>}</section>
    </div></AccessibleDialog>}
    {dialog === 'task' && selected && <AccessibleDialog open={Boolean(dialog)} title={`New task — ${selected.name}`} onClose={() => setDialog('detail')}><form onSubmit={saveTask} className="space-y-4">
      <Field label="Title"><input required minLength={2} value={taskForm.title} onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })} className={inputCls} /></Field>
      <Field label="Description"><textarea rows={2} value={taskForm.description} onChange={(e) => setTaskForm({ ...taskForm, description: e.target.value })} className={inputCls} /></Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Status"><select value={taskForm.status} onChange={(e) => setTaskForm({ ...taskForm, status: e.target.value })} className={inputCls}>{TASK_STATUSES.map((s) => <option key={s} value={s}>{s.replaceAll('_', ' ')}</option>)}</select></Field>
        <Field label="Priority"><select value={taskForm.priority} onChange={(e) => setTaskForm({ ...taskForm, priority: e.target.value })} className={inputCls}><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></Field>
        <Field label="Due date"><input type="date" value={taskForm.dueDate} onChange={(e) => setTaskForm({ ...taskForm, dueDate: e.target.value })} className={inputCls} /></Field>
      </div>
      <button disabled={busy} className="focus-ring min-h-10 w-full rounded-lg bg-[#1B4E2C] px-4 font-semibold text-white disabled:opacity-60">{busy ? 'Saving…' : 'Add task'}</button>
    </form></AccessibleDialog>}
    {dialog === 'note' && selected && <AccessibleDialog open={Boolean(dialog)} title={`Internal note — ${selected.name}`} onClose={() => setDialog('detail')}><form onSubmit={saveNote} className="space-y-4">
      <Field label="Note"><textarea required rows={4} value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} /></Field>
      <button disabled={busy} className="focus-ring min-h-10 w-full rounded-lg bg-[#1B4E2C] px-4 font-semibold text-white disabled:opacity-60">{busy ? 'Saving…' : 'Save note'}</button>
    </form></AccessibleDialog>}
  </div>;
}