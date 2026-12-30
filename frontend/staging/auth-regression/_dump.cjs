const { execSync } = require('child_process');
for (const f of ['AccountsManager.tsx', 'ApplicationsManager.tsx']) {
  const buf = execSync('git show HEAD:frontend/components/' + f);
  const lines = buf.toString('utf8').split(/\r?\n/);
  console.log('== ' + f + ' lines=' + lines.length);
  lines.forEach((l, i) => { if (l.includes('fetch(') || l.includes('AdminDataTable')) console.log((i+1) + ': ' + l.trim().slice(0, 400)); });
}
