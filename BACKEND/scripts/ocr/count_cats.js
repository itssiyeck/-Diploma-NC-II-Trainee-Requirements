'use strict';
const fs = require('fs');
const { assignPages } = require('./classify');
const pages = JSON.parse(fs.readFileSync('BACKEND/storage/app/ocr/pages.json', 'utf8')).files;
const byFolder = new Map();
for (const [file, v] of Object.entries(pages)) {
  const parts = file.split('/');
  const folder = parts.slice(0, 2).join('/');
  if (!byFolder.has(folder)) byFolder.set(folder, []);
  for (const p of v.pages || []) byFolder.get(folder).push({ file, page: p.page, text: p.text || '', width: p.width, height: p.height });
}
let students = 0, totalSubmitted = 0;
const perCat = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0 };
const lackingAll = [];
for (const [folder, list] of byFolder) {
  students++;
  const a = assignPages(list);
  for (const c of [1, 2, 3, 4, 5, 6, 7]) {
    if (a.buckets[c].length) perCat[c]++;
  }
  const got = Object.values(a.buckets).filter(x => x.length).length;
  totalSubmitted += got;
  if (got === 0) lackingAll.push(folder);
}
console.log('folders', students);
console.log('perCat students', perCat);
console.log('total submitted', totalSubmitted, 'lacking', students * 7 - totalSubmitted);
console.log('all lacking', lackingAll);
