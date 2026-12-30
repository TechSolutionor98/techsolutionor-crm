const fs = require('fs');
const lines = fs.readFileSync('frontend/components/ApplicationsManager.tsx', 'utf8').split(/\r?\n/);
let d = 0;
for (let i = 0; i < lines.length; i++) {
  const l = lines[i];
  for (let j = 0; j < l.length; j++) {
    if (l[j] === '{' && l[j+1] === '{') d++;
    else if (l[j] === '}' && l[j+1] === '}') d--;
    if (i >= 45 && i <= 50) console.log('line', i+1, 'col', j+1, 'depth', d, JSON.stringify(l[j] + (l[j+1]||'')));
  }
}
