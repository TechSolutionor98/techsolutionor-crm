const ts=require('typescript'),fs=require('fs');
const p='staging/auth-regression/final/ApplicationsManager.tsx';
const s=fs.readFileSync(p,'utf8');
const program=ts.createProgram([p],{strict:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.ESNext,moduleResolution:ts.ModuleResolutionKind.Bundler,target:ts.ScriptTarget.ES2022,lib:['dom','es2022'],skipLibCheck:true,noEmit:true,baseUrl:'.'});
const sf=program.getSourceFile(p);
console.log('sf',!!sf,sf && sf.text===s);
for(const d of ts.getPreEmitDiagnostics(program,sf)){const pos=sf.getLineAndCharacterOfPosition(d.start);console.log(`${pos.line+1}:${pos.character+1}`,ts.flattenDiagnosticMessageText(d.messageText,' '),JSON.stringify(sf.text.substr(d.start,60)));}
