const fs=require('fs');
const p='staging/auth-regression/final/ApplicationsManager.tsx';
let s=fs.readFileSync(p,'utf8');
const broken='  ];\n  return <div className="space-y-5"><div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-sm font-medium text-[#1B4E2C]">Partnership management</p>';
const good='  return <div className="space-y-5"><div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-sm font-medium text-[#1B4E2C]">Partnership management</p>';
if (!s.includes(broken)) throw new Error('marker not found');
s=s.replace(broken,good);
fs.writeFileSync(p,s);
