const fs = require('fs');
const s = fs.readFileSync('frontend/components/ApplicationsManager.tsx', 'utf8');
const lines = s.split(/\r?\n/);
const l = lines[55];
let d = 0;
for (let j = 0; j < l.length; j++) {
  const prev = d;
  if (l[j] === '{' && l[j+1] === '{') d++;
  else if (l[j] === '}' && l[j+1] === '}') d--;
  if (d < 0 && prev >= 0) { console.log('first negative at col', j+1, JSON.stringify(l.slice(Math.max(0, j-80), j+8))); break; }
}
console.log('line 56 total chars:', l.length);
