'use strict';
/**
 * Strict alignment audit.
 *
 * Reads the OCR page cache and the current canonical dataset, then:
 *   1. Detects pages whose chosen requirement slot contradicts a hard
 *      document title found in the OCR text (cross-category mismatch).
 *   2. Detects the same physical URL being used for more than one slot.
 *   3. Compares the current statuses against a strict single-slot rebuild.
 *
 * Read-only diagnostic: writes a report file, never mutates data.
 */
const fs = require('fs');
const path = require('path');
const { classify, normalize } = require('./classify');

const REPO = path.resolve(__dirname, '../../..');
const STORE = path.join(REPO, 'BACKEND', 'storage', 'app', 'ocr');
const pages = JSON.parse(fs.readFileSync(path.join(STORE, 'pages.json'), 'utf8')).files;
const canonical = JSON.parse(fs.readFileSync(path.join(STORE, 'canonical.json'), 'utf8'));

const HARD = {
  1: [/learners? profile/, /mis 0?3 0?1/],
  2: [/certificate of live birth/, /live birth/, /birth certificate/, /marriage certificate/, /civil registrar/, /national statistics office/, /\bpsa\b/],
  3: [/transcript of records/, /official transcript/, /form 13[78]/, /diploma/, /als certificate/, /alternative learning system/, /certificate of completion/, /certificate of graduation/, /report card/, /permanent record/],
  4: [/passport size/, /passport picture/],
  5: [/barangay clearance/, /cedula/, /community tax/, /philsys/, /philid/, /philippine identification/, /pambansang pagkakakilanlan/, /driver s? license/, /drivers license/, /driver license/, /umid/, /unified multi purpose/, /national id/, /valid id/, /identification card/],
  6: [/indigency/, /indigent/, /certificate of residency/, /certification of residency/, /bonafide resident/, /bona fide resident/],
  7: [/medical certificate/, /health clearance/, /chest x ?ray/, /medical examination/, /fit to work/, /rural health/],
};

const LABEL = {
  1: 'TESDA', 2: 'Birth', 3: 'TOR', 4: 'Picture', 5: 'ValidID', 6: 'Indigency', 7: 'Medical',
};

function hardCats(text) {
  const t = normalize(text);
  const out = [];
  for (const [cat, res] of Object.entries(HARD)) {
    if (res.some((re) => re.test(t))) out.push(Number(cat));
  }
  return out;
}

const conflicts = [];
const ambiguous = [];
const pagesByFolder = new Map();
for (const [file, value] of Object.entries(pages)) {
  const parts = file.split('/');
  const key = `${parts[0]}/${parts[1]}`;
  if (!pagesByFolder.has(key)) pagesByFolder.set(key, []);
  for (const p of value.pages || []) {
    const text = p.text || '';
    const verdict = classify(text);
    const hc = hardCats(text);
    const ref = { file, fileName: parts[2], page: p.page, text, verdict, hard: hc, key };
    pagesByFolder.get(key).push(ref);
    if (hc.length > 1) ambiguous.push(ref);
    if (verdict.cat > 0 && hc.length && !hc.includes(verdict.cat)) {
      conflicts.push(ref);
    }
  }
}

// ---- current canonical URL -> slots ----
const urlSlots = new Map();
const statusChanges = [];
for (const b of canonical.batches) {
  for (const s of b.students) {
    const folder = s.folder_name;
    const docBatch = b.batch_number === 'Batch-Sir Bonifacio CSS BOGO SO'
      ? 'Batch-Sir-Bonifacio-CSS-BOGO-SO' : b.batch_number;
    const key = folder ? `${docBatch}/${folder}` : null;
    for (const r of s.requirements) {
      if (!r.document_url) continue;
      let urls;
      try { urls = JSON.parse(r.document_url); } catch (_) { urls = [r.document_url]; }
      if (!Array.isArray(urls)) urls = [urls];
      for (const u of urls) {
        if (!urlSlots.has(u)) urlSlots.set(u, []);
        urlSlots.get(u).push(`${b.batch_number}|${s.full_name}|${LABEL[r.name.includes('Passport') ? 4 : r.name.includes('TESDA') ? 1 : r.name.includes('Birth') ? 2 : r.name.includes('Transcript') ? 3 : r.name.includes('Valid ID') ? 5 : r.name.includes('Indigency') ? 6 : 7]}`);
      }
    }
    // strict single-best rebuild for this folder
    const list = key ? (pagesByFolder.get(key) || []) : [];
    const best = {}; // cat -> ref
    const seen = new Set();
    for (const ref of list) {
      const fp = normalize(ref.text).slice(0, 160);
      if (ref.text.trim().length >= 30) {
        if (seen.has(fp)) continue;
        seen.add(fp);
      }
      const cat = ref.verdict.cat;
      if (!cat) continue;
      const score = ref.verdict.scores[cat] || 0;
      if (!best[cat] || score > (best[cat].verdict.scores[cat] || 0)) best[cat] = ref;
    }
    const canonicalByCat = {};
    for (const r of s.requirements) {
      const cat = r.name.includes('Passport') ? 4 : r.name.includes('TESDA') ? 1 : r.name.includes('Birth') ? 2 : r.name.includes('Transcript') ? 3 : r.name.includes('Valid ID') ? 5 : r.name.includes('Indigency') ? 6 : 7;
      canonicalByCat[cat] = r.status;
    }
    const diff = [];
    for (let cat = 1; cat <= 7; cat++) {
      const strict = best[cat] ? 'submitted' : 'lacking';
      if (canonicalByCat[cat] !== strict) diff.push(`${LABEL[cat]}:${canonicalByCat[cat]}->${strict}`);
    }
    if (diff.length) statusChanges.push({ batch: b.batch_number, name: s.full_name, diff });
  }
}

const dupUrls = [...urlSlots.entries()].filter(([, v]) => new Set(v.map(x => x.split('|').slice(0, 2).join('|'))).size > 1 || v.length > 1);

const lines = [];
lines.push(`pages: ${[...pagesByFolder.values()].reduce((a, l) => a + l.length, 0)}`);
lines.push(`cross-category conflicts: ${conflicts.length}`);
const conflictPairs = {};
for (const c of conflicts) {
  const p = `${c.verdict.cat}->${c.hard.join('+')}`;
  conflictPairs[p] = (conflictPairs[p] || 0) + 1;
}
for (const [p, n] of Object.entries(conflictPairs).sort((a, b) => b[1] - a[1])) lines.push(`  ${p} x${n}`);
lines.push('');
lines.push(`ambiguous pages (multiple hard titles): ${ambiguous.length}`);
lines.push('');
lines.push(`duplicate URLs across slots: ${dupUrls.length}`);
lines.push('');
lines.push(`students whose strict rebuild status differs: ${statusChanges.length}`);
const changeCounts = {};
for (const sc of statusChanges) for (const d of sc.diff) {
  const k = d.split(':')[0] + ' ' + d.split(':')[1];
  changeCounts[k] = (changeCounts[k] || 0) + 1;
}
for (const [k, n] of Object.entries(changeCounts).sort((a, b) => b[1] - a[1])) lines.push(`  ${k} x${n}`);
lines.push('');
lines.push('--- conflict samples ---');
for (const c of conflicts.slice(0, 60)) {
  lines.push(`\n${c.file} p${c.page} | chosen=${LABEL[c.verdict.cat]} hard=${c.hard.map(x => LABEL[x]).join(',')}`);
  lines.push(normalize(c.text).slice(0, 320));
}
lines.push('');
lines.push('--- duplicate URL samples ---');
for (const [u, v] of dupUrls.slice(0, 60)) lines.push(`${u.split('/').pop()} :: ${v.join(' ; ')}`);

fs.writeFileSync(path.join(STORE, 'strict_audit.txt'), lines.join('\n'));
console.log(lines.slice(0, 40).join('\n'));
console.log('\nwrote strict_audit.txt');
