const ts = require('typescript');
const fs = require('fs');
const path = 'staging/auth-regression/final/ApplicationsManager.tsx';
const source = fs.readFileSync(path, 'utf8');
const sf = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
console.log('parsed', !!sf);
for (const d of sf.parseDiagnostics) {
  const { line, character } = sf.getLineAndCharacterOfPosition(d.start);
  console.log(`${line+1}:${character+1}`, ts.flattenDiagnosticMessageText(d.messageText, ' '), JSON.stringify(source.substr(d.start, 80)));
}
const cg = ts.createCompilerHost({});
const old = cg.getSourceFile;
cg.getSourceFile = (fileName, languageVersion, onError, shouldCreate) => {
  if (fileName === path) return sf;
  return old(fileName, languageVersion, onError, shouldCreate);
};
const p = ts.createProgram([path], { strict: true, jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, target: ts.ScriptTarget.ES2022, lib: ['dom','es2022'], skipLibCheck: true, noEmit: true, baseUrl: '.' }, cg);
const diags = ts.getPreEmitDiagnostics(p, p.getSourceFile(path));
for (const d of diags) { const { line, character } = p.getSourceFile(path).getLineAndCharacterOfPosition(d.start); console.log(`${line+1}:${character+1}`, ts.flattenDiagnosticMessageText(d.messageText,' '), JSON.stringify(p.getSourceFile(path).text.substr(d.start,100))); }
