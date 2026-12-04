'use strict';
const fs = require('fs');
const { classify } = require('./classify');
const pages = JSON.parse(fs.readFileSync('BACKEND/storage/app/ocr/pages.json', 'utf8')).files;
const rows = [];
for (const [f, v] of Object.entries(pages)) for (const p of v.pages || []) rows.push({ file: f, page: p.page, text: p.text || '', v: classify(p.text || '') });
const norm = t => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ');
const which = process.argv[2] || 'ambig';
let list;
if (which === 'ambig') {
  list = rows.filter(r => r.v.cats.includes(5) && /resident|residency|indigent|indigency/.test(norm(r.text)) && !/clearance|good moral|law abiding|no derogatory|no criminal|first time/.test(norm(r.text)));
} else if (which === 'cat6') {
  list = rows.filter(r => r.v.cats.includes(6));
} else {
  list = rows.filter(r => r.v.cats.includes(Number(which)));
}
console.log('count', list.length);
for (const r of list.slice(0, 120)) {
  const top = Object.entries(r.v.scores).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => k + ':' + v).join(' ');
  console.log(r.file + ' p' + r.page + ' | ' + top + ' | ' + r.text.replace(/\s+/g, ' ').slice(0, 200));
}
