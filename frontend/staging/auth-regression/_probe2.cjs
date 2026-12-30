const ts=require('typescript');
for(const s of [
'const x = adminFetch<{ notes: Array<{ id: string }>>(`/api/admin/applications/${applicationId}`).then((d) => d.notes);',
'const x = adminFetch<{ notes: Array<{ id: string }>>(`/api/admin/applications/${applicationId}`);',
'const x = adminFetch<{ notes: Array<{ id: string }>>("");',
'const x = adminFetch<{ notes: Array<{ id: string }>>(`a${b}`).then();',
'const x = adminFetch<{ notes: Array<{ id: string }>>(`a${b}`).then((d)=>d.notes);'
]){
 const sf=ts.createSourceFile('probe.tsx',s,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 console.log(JSON.stringify(s), sf.parseDiagnostics.map(d=>ts.flattenDiagnosticMessageText(d.messageText,' ')));
}
