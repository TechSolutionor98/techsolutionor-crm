const fs=require('fs');
const p='staging/auth-regression/final/ApplicationsManager.tsx';
let s=fs.readFileSync(p,'utf8');
const a=s.indexOf('</button> },\n  return <div');
const b=s.indexOf('</button> },\n  ];\n  return <div');
if(a>=0) s=s.slice(0,a+12)+'  ];'+s.slice(a+12);
else if(b<0) throw new Error('columns end not found');
fs.writeFileSync(p,s);
