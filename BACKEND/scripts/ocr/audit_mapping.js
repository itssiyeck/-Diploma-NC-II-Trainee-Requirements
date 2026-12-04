'use strict';
/** Diagnostic: dump every page with its OCR text and current classifier verdict. */
const fs = require('fs');
const path = require('path');
const { classify, assignPages } = require('./classify');

const REPO = path.resolve(__dirname, '../../..');
const pages = JSON.parse(fs.readFileSync(path.join(REPO, 'BACKEND/storage/app/ocr/pages.json'), 'utf8')).files;

const rows = [];
for (const [file, value] of Object.entries(pages)) {
  for (const p of value.pages || []) {
    const text = p.text || '';
    const verdict = classify(text);
    rows.push({ file, page: p.page, text, verdict });
  }
}
rows.sort((a, b) => a.file.localeCompare(b.file, undefined, { numeric: true }) || a.page - b.page);

const out = [];
out.push(`PAGES ${rows.length}`);
for (const r of rows) {
  if (r.verdict.cats.length === 0) {
    out.push(`\nUNMAPPED ${r.file} p${r.page} reason=${r.verdict.reason} len=${r.text.trim().length}`);
    out.push(r.text.replace(/\s+/g, ' ').slice(0, 900));
  }
}
fs.writeFileSync(path.join(REPO, 'BACKEND/storage/app/ocr/mapping_audit.txt'), out.join('\n'));
console.log('wrote mapping_audit.txt', rows.length);

// per-folder summary of assignment
const byFolder = new Map();
for (const r of rows) {
  const key = r.file.split('/').slice(0, 2).join('/');
  if (!byFolder.has(key)) byFolder.set(key, []);
  byFolder.get(key).push(r);
}
const summary = [];
for (const [folder, list] of byFolder) {
  const a = assignPages(list.map(r => ({ file: r.file, fileName: r.file.split('/')[2], page: r.page, text: r.text })));
  const counts = {};
  for (const [cat, refs] of Object.entries(a.buckets)) if (refs.length) counts[cat] = refs.length;
  summary.push({ folder, pages: list.length, counts, unmapped: a.unmapped.length, duplicates: a.duplicates.length });
}
fs.writeFileSync(path.join(REPO, 'BACKEND/storage/app/ocr/folder_summary.json'), JSON.stringify(summary, null, 2));
console.log('folders', summary.length, 'students with any bucket', summary.filter(s => Object.keys(s.counts).length).length);
