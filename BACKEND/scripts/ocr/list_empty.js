'use strict';
const fs = require('fs');
const pages = JSON.parse(fs.readFileSync('BACKEND/storage/app/ocr/pages.json', 'utf8')).files;
for (const [f, v] of Object.entries(pages)) {
  for (const p of v.pages || []) {
    const t = (p.text || '').trim();
    if (t.length < 4) console.log(f + ' p' + p.page + ' w' + p.width + ' h' + p.height + ' len' + t.length + ' err=' + (v.error || ''));
  }
}
