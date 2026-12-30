const fs = require('fs');
const s = fs.readFileSync('staging/auth-regression/final/ApplicationsManager.tsx','utf8');
const lines = s.split(/\r?\n/);
for (let i = 64; i < 68; i++) {
  const line = lines[i] || '';
  console.log(`LINE ${i+1} LEN ${line.length}`);
  console.log(JSON.stringify(line));
  console.log(line.replace(/[^\x20-\x7E]/g, '?'));
  if (i === 65) {
    for (let j = 120; j < Math.min(line.length, 150); j++) console.log(j+1, JSON.stringify(line[j]), line.codePointAt(j).toString(16));
  }
}
