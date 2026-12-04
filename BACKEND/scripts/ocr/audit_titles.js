'use strict';
/**
 * Cross-category title validation.
 *
 * For every SUBMITTED requirement in canonical.json, load the OCR text of the
 * referenced scan(s) and flag the row when the page carries a hard title that
 * belongs to a different prescribed requirement. Read-only report.
 */
const fs = require('fs');
const path = require('path');
const { normalize } = require('./classify');

const REPO = path.resolve(__dirname, '../../..');
const STORE = path.join(REPO, 'BACKEND', 'storage', 'app', 'ocr');
const pages = JSON.parse(fs.readFileSync(path.join(STORE, 'pages.json'), 'utf8')).files;
const canonical = JSON.parse(fs.readFileSync(path.join(STORE, 'canonical.json'), 'utf8'));

const TITLES = {
  1: /(learners? profile form|registration form|mis 0?3 0?1|unique learner identifier)/,
  2: /(certificate of live birth|live birth|certificate of birth|marriage certificate|certificate of marriage|delayed registration of birth)/,
  3: /(transcript of records|official transcript|form 13[78]|\bdiplomas?\b|als certificate|alternative learning system|certificate of completion|certificate of graduation|report card|permanent record)/,
  4: /(passport size|passport picture)/,
  5: /(barangay clearance|cedula|community tax certificate|philsys|philid|philippine identification|pambansang pagkakakilanlan|driver s? license|drivers license|umid|unified multi purpose|national id|valid id)/,
  6: /(indigency|indigent|certificate of residency|certification of residency)/,
  7: /(medical certificate|health clearance|chest x ray|fit to work|medical examination)/,
};
const LABEL = { 1: 'TESDA', 2: 'Birth', 3: 'TOR', 4: 'Picture', 5: 'ValidID', 6: 'Indigency', 7: 'Medical' };

const textByFile = new Map();
for (const [file, value] of Object.entries(pages)) {
  textByFile.set(file, (value.pages || []).map(p => p.text || ''));
}

function textFor(rel, url) {
  const pagesText = textByFile.get(rel);
  if (!pagesText) return null;
  const m = /#page=(\d+)/.exec(url);
  if (m) {
    const idx = Number(m[1]) - 1;
    return pagesText[idx] != null ? pagesText[idx] : pagesText.join(' ');
  }
  // A URL without a fragment always points at the first page of the file.
  return pagesText[0] != null ? pagesText[0] : '';
}

function catOf(name) {
  if (name.includes('Passport')) return 4;
  if (name.includes('TESDA')) return 1;
  if (name.includes('Birth')) return 2;
  if (name.includes('Transcript')) return 3;
  if (name.includes('Valid ID')) return 5;
  if (name.includes('Indigency')) return 6;
  return 7;
}

const flags = [];
for (const b of canonical.batches) {
  for (const s of b.students) {
    for (const r of s.requirements) {
      if (r.status !== 'submitted' || !r.document_url) continue;
      const cat = catOf(r.name);
      let urls;
      try { urls = JSON.parse(r.document_url); } catch (_) { urls = [r.document_url]; }
      if (!Array.isArray(urls)) urls = [urls];
      for (const u of urls) {
        const rel = decodeURIComponent(u.split('#')[0].replace(/^documents\//, ''));
        const text = textFor(rel, u);
        if (text == null) { flags.push({ kind: 'MISSING', cat, rel, batch: b.batch_number, name: s.full_name }); continue; }
        const t = normalize(text);
        const hits = [];
        for (const [c, re] of Object.entries(TITLES)) {
          if (Number(c) !== cat && re.test(t)) hits.push(Number(c));
        }
        if (hits.length) flags.push({ kind: 'TITLE', cat, hits, rel, batch: b.batch_number, name: s.full_name, snippet: t.slice(0, 180) });
      }
    }
  }
}

console.log(`submitted rows: ${canonical.batches.flatMap(b => b.students.flatMap(s => s.requirements)).filter(r => r.status === 'submitted').length}`);
console.log(`flagged rows: ${flags.length}`);
const counts = {};
for (const f of flags) {
  const k = f.kind === 'MISSING' ? 'MISSING' : `${LABEL[f.cat]}->${f.hits.map(h => LABEL[h]).join('+')}`;
  counts[k] = (counts[k] || 0) + 1;
}
for (const [k, n] of Object.entries(counts).sort((a, b) => b[1] - a[1])) console.log(`  ${k} x${n}`);

const out = [];
for (const f of flags) {
  out.push(`\n${f.kind} ${LABEL[f.cat]} | ${f.batch} | ${f.name} | ${f.rel}`);
  if (f.snippet) out.push(`  hits=${f.hits.map(h => LABEL[h]).join(',')} :: ${f.snippet}`);
}
fs.writeFileSync(path.join(STORE, 'title_audit.txt'), out.join('\n'));
console.log('wrote title_audit.txt');
