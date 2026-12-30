const fs=require('fs');
const p='staging/auth-regression/final/ApplicationsManager.tsx';
let s=fs.readFileSync(p,'utf8');
s=s.replace('useState<Array<{ id: string; text: string; createdAt: string; actorName: string }>>','useState<Array<{ id: string; text: string; createdAt: string; actorName: string }> >');
s=s.replace('adminFetch<{ notes: Array<{ id: string; text: string; createdAt: string; actorName: string }>>','adminFetch<{ notes: Array<{ id: string; text: string; createdAt: string; actorName: string }> }>');
fs.writeFileSync(p,s);
