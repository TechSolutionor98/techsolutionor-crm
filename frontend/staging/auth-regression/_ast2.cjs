const ts=require('typescript'),fs=require('fs');
const p='staging/auth-regression/final/ApplicationsManager.tsx';
const s=fs.readFileSync(p,'utf8');
const sf=ts.createSourceFile(p,s,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
function walk(n){ if(n.pos>=15600&&n.end<=16090) console.log(ts.SyntaxKind[n.kind],n.pos,n.end,JSON.stringify(s.slice(n.pos,n.end).slice(0,200))); n.forEachChild(walk); }
walk(sf);
