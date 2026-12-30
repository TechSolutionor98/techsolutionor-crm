const ts=require('typescript'),fs=require('fs');
for(const s of [
'const x = useState<Array<{ id: string; text: string }>>([]);',
'adminFetch<{ notes: Array<{ id: string; text: string; createdAt: string; actorName: string }>>(`/api/admin/applications/${applicationId}`).then((d) => d.notes);',
'const x = adminFetch<{ notes: Array<{ id: string; text: string; createdAt: string; actorName: string }>>(`/api/admin/applications/${applicationId}`).then((d) => { if (d.notes) console.log(d.notes); });'
]){
 const p='probe.tsx';
 const sf=ts.createSourceFile(p,s,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 console.log('parse diags',s, sf.parseDiagnostics.map(d=>ts.flattenDiagnosticMessageText(d.messageText,' ')));
}
