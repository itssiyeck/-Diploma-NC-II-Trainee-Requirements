const fs = require('fs');
const path = require('path');
const REPO = path.resolve(__dirname, '../../..');
const pages = JSON.parse(fs.readFileSync(path.join(REPO, 'BACKEND/storage/app/ocr/pages.json'), 'utf8')).files;
const rows = [];
for (const [rel, v] of Object.entries(pages)) {
  for (const p of v.pages) rows.push({ rel, page: p.page, text: (p.text || '').replace(/\s+/g, ' ').trim(), w: p.width, h: p.height });
}
const norm = s => s.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ');
const RULES = [
  ['tesda', /(learners profile form|learner s profile form|registration form|mis 03 01|unique learner identifier|uli number|entry date|employment status)/],
  ['birth', /(certificate of live birth|live birth|local civil registry|national statistics office|psa office|registry no|date of birth|place of birth)/],
  ['education', /(transcript of records|form 137|form 138|diploma|als certificate|alternative learning system|certificate of completion|general average)/],
  ['picture', /(passport size|2x2|1x1|picture|photo)/],
  ['validid', /(barangay clearance|cedula|community tax certificate|valid id|philsys|philid|driver s license|umid|voter|school id|national id)/],
  ['indigency', /(indigency|indigent|certificate of residency|residency|bonafide resident|resident of)/],
  ['medical', /(medical certificate|health clearance|chest x ray|x ray|medical examination|physician|rural health|fit to work|laboratory|medical)/],
];
const counts = {};
for (const r of rows) {
  const t = norm(r.text);
  r.hits = RULES.filter(([k, re]) => re.test(t)).map(([k]) => k);
  r.key = r.hits.join('+') || (r.text.length < 15 ? 'empty' : 'unknown');
  counts[r.key] = (counts[r.key] || 0) + 1;
}
console.log('rows', rows.length);
console.log(Object.entries(counts).sort((a, b) => b[1] - a[1]));
for (const r of rows) {
  console.log(`${r.key.padEnd(28)} | ${r.rel} p${r.page} | ${r.text.slice(0, 150)}`);
}
