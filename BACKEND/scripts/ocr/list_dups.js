'use strict';
const fs = require('fs');
const c = JSON.parse(fs.readFileSync('BACKEND/storage/app/ocr/canonical.json', 'utf8'));
let count = 0;
for (const b of c.batches) for (const s of b.students) {
  const map = new Map();
  for (const r of s.requirements) {
    if (r.status !== 'submitted' || !r.document_url) continue;
    let urls;
    try { urls = JSON.parse(r.document_url); } catch (e) { urls = [r.document_url]; }
    if (!Array.isArray(urls)) urls = [urls];
    for (const u of urls) {
      if (!map.has(u)) map.set(u, []);
      map.get(u).push(r.name.slice(0, 20));
    }
  }
  const dups = [...map.entries()].filter(([, v]) => v.length > 1);
  if (dups.length) {
    count++;
    if (count <= 40) console.log(s.batch_name + ' | ' + s.full_name + ' | ' + dups.map(([u, v]) => v.join('+') + ' :: ' + u.split('/').pop()).join(' ; '));
  }
}
console.log('students with duplicate urls', count);
