const fs = require('fs');

function patch(file, replacements) {
  let c = fs.readFileSync(file, 'utf8');
  for (const [oldStr, newStr] of replacements) {
    if (!c.includes(oldStr)) { console.error(`MISS in ${file}: ${oldStr.slice(0, 80)}...`); process.exitCode = 1; continue; }
    c = c.split(oldStr).join(newStr);
  }
  fs.writeFileSync(file, c, 'utf8');
  console.log(`patched ${file}`);
}

// ActivityManager
patch('frontend/staging/auth-regression/ActivityManager.tsx', [
  [
    "const response = await fetch(`/api/admin/activity?${search}`, { cache: 'no-store' }); const body = await response.json(); if (!response.ok) throw new Error(body.error || 'Activity logs could not be loaded.'); setItems(body.items); setPages(body.pages); setTotal(body.total);",
    "const data = await adminList<Event>(`/api/admin/activity?${search}`); setItems(data.items); setPages(data.pages); setTotal(data.total);",
  ],
]);

// InvitationsManager
patch('frontend/staging/auth-regression/InvitationsManager.tsx', [
  [
    "const response = await fetch(`/api/admin/invitations/${id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'revoke' }) }); const body = await response.json(); if (!response.ok) { setError(body.error || 'Invitation could not be revoked.'); return; } setNotice('Invitation revoked.');",
    "await adminFetch(`/api/admin/invitations/${id}`, { method: 'PATCH', body: JSON.stringify({ action: 'revoke' }) }); setNotice('Invitation revoked.');",
  ],
]);

// ApplicationsManager
patch('frontend/staging/auth-regression/ApplicationsManager.tsx', [
  [
    "const response = await fetch(`/api/admin/applications?${search}`, { cache: 'no-store' }); const body = await response.json(); if (!response.ok) throw new Error(body.error || 'Could not load applications.'); setItems(body.items); setPages(body.pages); setTotal(body.total);",
    "const data = await adminList<Application>(`/api/admin/applications?${search}`); setItems(data.items); setPages(data.pages); setTotal(data.total);",
  ],
  [
    "const response = await fetch(`/api/admin/applications/${id}`, { cache: 'no-store' }); const body = await response.json(); if (!response.ok) throw new Error(body.error || 'Application unavailable.'); setSelected(body.item);",
    "setSelected(await adminFetch<{ item: Application }>(`/api/admin/applications/${id}`).then((d) => d.item));",
  ],
  [
    "const response = await fetch(`/api/admin/applications/${selected.id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ status: next, rejectionReason: reason }) }); const body = await response.json(); if (!response.ok) throw new Error(body.error || 'Status could not be changed.'); setSelected(body.item);",
    "setSelected(await adminFetch<{ item: Application }>(`/api/admin/applications/${selected.id}`, { method: 'PATCH', body: JSON.stringify({ status: next, rejectionReason: reason }) }).then((d) => d.item));",
  ],
  [
    "fetch(`/api/admin/applications/${applicationId}`, { cache: 'no-store' }).then((response) => response.json()).then((body) => { if (active && body.notes) setNotes(body.notes); }).catch(() => undefined);",
    "adminFetch<{ notes: Array<{ id: string; text: string; createdAt: string; actorName: string }>>(`/api/admin/applications/${applicationId}`).then((d) => { if (active && d.notes) setNotes(d.notes); }).catch(() => undefined);",
  ],
  [
    "const response = await fetch('/api/admin/notes', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ targetType: 'application', targetId: applicationId, text }) }); const body = await response.json(); if (!response.ok) throw new Error(body.error || 'Note could not be saved.'); setNotes((current) => [body.item, ...current]);",
    "const d = await adminFetch<{ item: { id: string; text: string; createdAt: string; actorName: string } }>('/api/admin/notes', { method: 'POST', body: JSON.stringify({ targetType: 'application', targetId: applicationId, text }) }); setNotes((current) => [d.item, ...current]);",
  ],
  // dedupe triple import
  [
    "import { adminFetch, adminList, type PagedResult } from '@/lib/admin-client';\nimport { StatusPill } from './StatusPill';\nimport { adminFetch, adminList, type PagedResult } from '@/lib/admin-client';\nimport { AccessibleDialog } from './AccessibleDialog';\nimport { adminFetch, adminList, type PagedResult } from '@/lib/admin-client';",
    "import { adminFetch, adminList } from '@/lib/admin-client';\nimport { StatusPill } from './StatusPill';\nimport { AccessibleDialog } from './AccessibleDialog';",
  ],
]);

// SettingsManager: replace remaining useEffect fetch
patch('frontend/staging/auth-regression/SettingsManager.tsx', [
  [
    "fetch('/api/admin/settings', { cache: 'no-store' }).then((response) => response.json()).then((body) => { setData(body); setName(body.profile?.name || ''); setEmail(body.profile?.email || ''); }).catch(() => setError('Settings could not be loaded.'));",
    "adminFetch<Settings>('/api/admin/settings').then((body) => { setData(body); setName(body.profile?.name || ''); setEmail(body.profile?.email || ''); }).catch(() => setError('Settings could not be loaded.'));",
  ],
]);
console.log('done');
