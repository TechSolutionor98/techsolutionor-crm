const fs = require('fs');
function patch(file, replacements) {
  let c = fs.readFileSync(file, 'utf8');
  for (const [oldStr, newStr] of replacements) {
    if (!c.includes(oldStr)) { console.error(`MISS in ${file}`); process.exitCode = 1; continue; }
    c = c.split(oldStr).join(newStr);
  }
  fs.writeFileSync(file, c, 'utf8');
  console.log(`patched ${file}`);
}
patch('frontend/staging/auth-regression/SettingsManager.tsx', [
  [
    "async function revoke(id: string) { const response = await fetch(`/api/admin/sessions/${id}`, { method: 'DELETE' }); const body = await response.json(); if (!response.ok) { setError(body.error || 'Session could not be revoked.'); return; } setNotice('Session revoked.');",
    "async function revoke(id: string) { await adminFetch(`/api/admin/sessions/${id}`, { method: 'DELETE' }); setNotice('Session revoked.');",
  ],
]);
patch('frontend/staging/auth-regression/NetworkManager.tsx', [
  [
    "fetch(`/api/admin/network?limit=100&q=${encodeURIComponent(query)}`, { cache: 'no-store' }).then(async (response) => { const body = await response.json(); if (!response.ok) throw new Error(body.error || 'Network could not be loaded.'); setAgents(body.items); }).catch((cause) => setError(cause instanceof Error ? cause.message : 'Network could not be loaded.')).finally(() => setLoading(false));",
    "adminList<Agent>(`/api/admin/network?limit=100&q=${encodeURIComponent(query)}`).then((data) => setAgents(data.items)).catch((cause) => setError(cause instanceof Error ? cause.message : 'Network could not be loaded.')).finally(() => setLoading(false));",
  ],
]);
console.log('done');
