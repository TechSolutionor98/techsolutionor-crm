const ts=require('typescript'),fs=require('fs');
const p='staging/auth-regression/final/ApplicationsManager.tsx';
const s=fs.readFileSync(p,'utf8');
for(const pos of [s.indexOf('adminFetch<{ notes'), s.indexOf('/api/admin/applications/${applicationId}'), s.indexOf('type Payload')]) {
 const sf=ts.createSourceFile(p,s,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 console.log('pos',pos,JSON.stringify(s.slice(pos-30,pos+250)));
 console.log('line',sf.getLineAndCharacterOfPosition(pos));
}
