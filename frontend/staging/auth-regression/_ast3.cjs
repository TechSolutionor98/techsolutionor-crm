const ts=require('typescript'),fs=require('fs');
const p='staging/auth-regression/final/ApplicationsManager.tsx';
const s=fs.readFileSync(p,'utf8');
const sf=ts.createSourceFile(p,s,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
function walk(n,d){ if(n.pos>=3300&&n.end<=4100) console.log(' '.repeat(d),ts.SyntaxKind[n.kind],n.pos,n.end,JSON.stringify(s.slice(n.pos,n.end).slice(0,160))); n.forEachChild(c=>walk(c,d+1)); }
walk(sf,0);
