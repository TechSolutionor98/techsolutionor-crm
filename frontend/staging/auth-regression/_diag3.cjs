const fs = require('fs');
const lines = fs.readFileSync('frontend/components/ApplicationsManager.tsx', 'utf8').split(/\r?\n/);
let d = 0;
for (let i = 40; i < 56; i++) {
  const l = lines[i];
  const before = d;
  for (let j = 0; j < l.length; j++) {
    if (l[j] === '{' && l[j+1] === '{') d++;
    else if (l[j] === '}' && l[j+1] === '}') d--;
  }
  console.log('line', i+1, 'depth', before, '->', d, JSON.stringify(l.slice(0, 100)));
}
