const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const files = ['AccountsManager.tsx', 'ApplicationsManager.tsx'];
const dir = 'frontend/staging/auth-regression/final';
const args = ['--noEmit', '--strict', '--target', 'ES2017', '--lib', 'dom,dom.iterable,esnext', '--jsx', 'preserve', '--module', 'esnext', '--moduleResolution', 'bundler', '--esModuleInterop', '--skipLibCheck', '--resolveJsonModule', '--isolatedModules'];
for (const f of files) args.push(path.join(dir, f));
try { execSync('npx tsc ' + args.join(' '), { cwd: 'frontend', stdio: 'inherit' }); console.log('TSC OK'); }
catch (e) { console.error('TSC FAILED'); process.exit(1); }
