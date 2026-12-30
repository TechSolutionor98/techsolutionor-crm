const fs=require('fs');
const p='staging/auth-regression/final/ApplicationsManager.tsx';
let s=fs.readFileSync(p,'utf8');
const broken='  ];\n  return <div className="space-y-5"><div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-sm font-medium text-[#1B4E2C]">Account management</p>';
const good='  return <div className="space-y-5"><div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-sm font-medium text-[#1B4E2C]">Application review</p>';
if (!s.includes(broken)) { console.log('has spaces',s.includes('  ];')); console.log('has return',s.includes('return <div')); console.log(JSON.stringify(s.slice(s.indexOf('  ];'),s.indexOf('  ];')+220))); throw new Error('marker not found'); }
s=s.replace(broken,good);
fs.writeFileSync(p,s);
