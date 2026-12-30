const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const outDir = 'frontend/staging/auth-regression/final';
fs.mkdirSync(outDir, { recursive: true });

for (const name of ['AccountsManager.tsx', 'ApplicationsManager.tsx']) {
  const src = 'frontend/components/' + name;
  let s = execSync('git show HEAD:' + src).toString('utf8');
  const orig = s;

  // BOM was already present in HEAD; keep it.
  s = s.replace("import { AdminDataTable, type Column } from './AdminDataTable';",
                "import { AdminDataTable, type Column } from './AdminDataTable';\nimport { adminFetch, adminList } from '@/lib/admin-client';");

  // AccountsManager: list load -> adminList
  s = s.replace(
    "const response = await fetch(`/api/admin/accounts?${search}`, { cache: 'no-store' }); const body = await response.json(); if (!response.ok) throw new Error(body.error || 'Accounts could not be loaded.'); setItems(body.items); setPages(body.pages); setTotal(body.total);",
    "const data = await adminList<Account>(`/api/admin/accounts?${search}`); setItems(data.items); setPages(data.pages); setTotal(data.total);"
  );

  // AccountsManager: status update -> adminFetch
  s = s.replace(
    "const response = await fetch(`/api/admin/accounts/${selected.id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ status: next, reason: next === 'suspended' ? 'Suspended during administrative review.' : 'Reactivated after administrative review.' }) }); const body = await response.json(); if (!response.ok) { setNotice(body.error || 'Status could not be changed.'); return; } setNotice(`Account ${next}.`); setDialog(null); await load();",
    "await adminFetch(`/api/admin/accounts/${selected.id}`, { method: 'PATCH', body: JSON.stringify({ status: next, reason: next === 'suspended' ? 'Suspended during administrative review.' : 'Reactivated after administrative review.' }) }); setNotice(`Account ${next}.`); setDialog(null); await load();"
  );

  // AccountsManager: agent options fetch
  s = s.replace(
    "fetch('/api/admin/accounts?role=agent&status=active&limit=100', { cache: 'no-store' }).then((response) => response.json()).then((body) => setAgents(body.items || [])).catch(() => undefined);",
    "adminList<Account>('/api/admin/accounts?role=agent&status=active&limit=100').then((d) => setAgents(d.items || [])).catch(() => undefined);"
  );

  // AccountsManager: create account -> adminFetch
  s = s.replace(
    "const response = await fetch('/api/admin/accounts', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ applicationId: applicationId || undefined, name, email, applicantType: type, partnershipCategory: category, role, parentAgentId: parentAgentId || undefined }) });",
    "await adminFetch('/api/admin/accounts', { method: 'POST', body: JSON.stringify({ applicationId: applicationId || undefined, name, email, applicantType: type, partnershipCategory: category, role, parentAgentId: parentAgentId || undefined }) });"
  );

  // AccountsManager: invite -> adminFetch
  s = s.replace(
    "const response = await fetch('/api/admin/invitations', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ accountId }) }); const body = await response.json(); if (!response.ok) throw new Error(body.error || 'Invitation could not be recorded.'); onDone(body.notice);",
    "const body = await adminFetch<{ notice: string }>('/api/admin/invitations', { method: 'POST', body: JSON.stringify({ accountId }) }); onDone(body.notice);"
  );

  // ApplicationsManager: list load -> adminList
  s = s.replace(
    "const response = await fetch(`/api/admin/applications?${search}`, { cache: 'no-store' }); const body = await response.json(); if (!response.ok) throw new Error(body.error || 'Could not load applications.'); setItems(body.items); setPages(body.pages); setTotal(body.total);",
    "const data = await adminList<Application>(`/api/admin/applications?${search}`); setItems(data.items); setPages(data.pages); setTotal(data.total);"
  );

  // ApplicationsManager: detail -> adminFetch
  s = s.replace(
    "const response = await fetch(`/api/admin/applications/${id}`, { cache: 'no-store' }); const body = await response.json(); if (!response.ok) throw new Error(body.error || 'Application unavailable.'); setSelected(body.item);",
    "setSelected(await adminFetch<{ item: Application }>(`/api/admin/applications/${id}`).then((d) => d.item));"
  );

  // ApplicationsManager: status change -> adminFetch
  s = s.replace(
    "const response = await fetch(`/api/admin/applications/${selected.id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ status: next, rejectionReason: reason }) }); const body = await response.json(); if (!response.ok) throw new Error(body.error || 'Status could not be changed.'); setSelected(body.item);",
    "setSelected(await adminFetch<{ item: Application }>(`/api/admin/applications/${selected.id}`, { method: 'PATCH', body: JSON.stringify({ status: next, rejectionReason: reason }) }).then((d) => d.item));"
  );

  // ApplicationsManager: notes effect -> adminFetch
  s = s.replace(
    "useEffect(() => { let active = true; fetch(`/api/admin/applications/${applicationId}`, { cache: 'no-store' }).then((response) => response.json()).then((body) => { if (active && body.notes) setNotes(body.notes); }).catch(() => undefined); return () => { active = false; }; }, [applicationId]);",
    "useEffect(() => { let active = true; adminFetch<{ notes: Array<{ id: string; text: string; createdAt: string; actorName: string }>>(`/api/admin/applications/${applicationId}`).then((d) => { if (active && d.notes) setNotes(d.notes); }).catch(() => undefined); return () => { active = false; }; }, [applicationId]);"
  );

  // ApplicationsManager: add note -> adminFetch
  s = s.replace(
    "const response = await fetch('/api/admin/notes', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ targetType: 'application', targetId: applicationId, text }) }); const body = await response.json(); if (!response.ok) throw new Error(body.error || 'Note could not be saved.'); setNotes((current) => [body.item, ...current]); setText('');",
    "const d = await adminFetch<{ item: { id: string; text: string; createdAt: string; actorName: string } }>('/api/admin/notes', { method: 'POST', body: JSON.stringify({ targetType: 'application', targetId: applicationId, text }) }); setNotes((current) => [d.item, ...current]); setText('');"
  );

  if (s === orig) { console.error('NO CHANGES for ' + name); process.exit(1); }
  const out = path.join(outDir, name);
  fs.writeFileSync(out, s, 'utf8');
  console.log('wrote', out, s.length, 'chars');
}
