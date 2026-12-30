const fs = require('fs');
const path = require('path');
// Copy final files into a scratch dir under app/ so Next TS config picks them up? No: use a temp .ts only check via tsc directly.
const { execSync } = require('child_process');
const files = ['AccountsManager.tsx', 'ApplicationsManager.tsx'];
const dir = 'frontend/staging/auth-regression/final';
// quick syntax sanity: ensure no mangled patterns
for (const f of files) {
  const s = fs.readFileSync(path.join(dir, f), 'utf8');
  if (/adminFetch\(\s*\//.test(s)) { console.error(f, 'STILL MANGLED'); process.exit(1); }
  if (/setNotice\([A-Za-z]+ \.\)/.test(s)) { console.error(f, 'STILL MANGLED'); process.exit(1); }
  console.log(f, 'OK', s.length);
}
