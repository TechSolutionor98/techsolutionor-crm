const fs=require('fs');
const p='staging/auth-regression/final/AccountsManager.tsx';
let s=fs.readFileSync(p,'utf8');
const bad="await adminFetch('/api/admin/accounts', { method: 'POST', body: JSON.stringify({ applicationId: applicationId || undefined, name, email, applicantType: type, partnershipCategory: category, role, parentAgentId: parentAgentId || undefined }) }); const body = await response.json(); if (!response.ok) throw new Error(body.error || 'Account could not be created.'); onDone();";
const good="await adminFetch('/api/admin/accounts', { method: 'POST', body: JSON.stringify({ applicationId: applicationId || undefined, name, email, applicantType: type, partnershipCategory: category, role, parentAgentId: parentAgentId || undefined }) }); onDone();";
if(!s.includes(bad)) throw new Error('submit block not found');
s=s.replace(bad,good);
fs.writeFileSync(p,s);
