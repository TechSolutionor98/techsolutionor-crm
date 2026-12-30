const ts=require('typescript'),fs=require('fs');
const p='staging/auth-regression/final/ApplicationsManager.tsx';
const s=fs.readFileSync(p,'utf8');
const sf=ts.createSourceFile(p,s,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
function walk(n,d){ if(n.pos>=15900&&n.pos<16100) console.log(' '.repeat(d),ts.SyntaxKind[n.kind],n.pos,n.end,JSON.stringify(s.slice(Math.max(n.pos,0),n.end).slice(0,120))); n.forEachChild(c=>walk(c,d+1)); }
walk(sf,0);
