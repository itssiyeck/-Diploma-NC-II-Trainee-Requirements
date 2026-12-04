'use strict';
const fs = require('fs');
const { classify } = require('./classify');
const pages = JSON.parse(fs.readFileSync('BACKEND/storage/app/ocr/pages.json', 'utf8')).files;
const rows = [];
for (const [f, v] of Object.entries(pages)) for (const p of v.pages || []) rows.push({ file: f, page: p.page, text: p.text || '', v: classify(p.text || '') });
const byCat = {};
for (const r of rows) for (const c of r.v.cats) (byCat[c] = byCat[c] || []).push(r);
for (const c of [1, 2, 3, 4, 5, 6, 7]) console.log('CAT', c, 'pages', (byCat[c] || []).length);

function norm(t) { return String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, ' '); }
const cat = process.argv[2] ? Number(process.argv[2]) : 2;
const keyword = process.argv[3] || '';
const list = (byCat[cat] || []).filter(r => !keyword || norm(r.text).includes(keyword));
console.log('--- listing CAT', cat, 'filter:', keyword, 'count', list.length, '---');
for (const r of list.slice(0, 200)) {
  const s = r.v.scores;
  const top = Object.entries(s).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => k + ':' + v).join(' ');
  console.log(r.file + ' p' + r.page + ' | ' + top + ' | ' + r.text.replace(/\s+/g, ' ').slice(0, 160));
}
