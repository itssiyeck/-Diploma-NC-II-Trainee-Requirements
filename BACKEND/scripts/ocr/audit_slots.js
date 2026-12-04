'use strict';
/**
 * Read-only audit: does every filed document match the requirement slot it
 * was filed under?
 *
 *   node scripts/ocr/audit_slots.js
 *
 * For each submitted requirement row, resolve its scanned page in
 * pages.json, re-run the classifier, and report rows whose OCR text does not
 * support the slot. It also reports the same document filed under two slots
 * of one student and the 7-slot invariant.
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { classify } = require('./classify');

const REPO = path.resolve(__dirname, '../../..');
const STORE = path.join(REPO, 'BACKEND', 'storage', 'app', 'ocr');
const PAGES = JSON.parse(fs.readFileSync(path.join(STORE, 'pages.json'), 'utf8')).files;

const MYSQL_CANDIDATES = [
  process.env.MYSQL_BIN,
  'C:/laragon/bin/mysql/mysql-8.4.3-winx64/bin/mysql.exe',
  'mysql',
].filter(Boolean);

function mysql(sql) {
  let lastErr;
  for (const bin of MYSQL_CANDIDATES) {
    const res = spawnSync(bin, ['-u', process.env.DB_USER || 'root', process.env.DB_NAME || 'ojt_db', '-N', '-B'], {
      input: sql, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
    });
    if (res.error) { lastErr = res.error; if (res.error.code === 'ENOENT') continue; throw res.error; }
    if (res.status !== 0) throw new Error(res.stderr);
    return res.stdout;
  }
  throw lastErr;
}

const SLOT_CAT = { tesda: 1, birth: 2, tor: 3, picture: 4, 'valid-id': 5, indigency: 6, medical: 7 };

function urlsOf(raw) {
  if (!raw) return [];
  const s = String(raw).trim();
  if (s.startsWith('[')) {
    try { return JSON.parse(s).map(String); } catch (_) { return [s]; }
  }
  return [s];
}

function pageText(url) {
  const clean = url.split('#page=')[0];
  const rel = decodeURIComponent(clean.replace(/^documents\//, ''));
  const entry = PAGES[rel];
  if (!entry) return null;
  const pageNo = Number((url.split('#page=')[1] || '').replace(/\D/g, '')) || 1;
  const page = entry.pages.find((p) => p.page === pageNo) || entry.pages[0];
  return page ? page.text || '' : null;
}

const rows = mysql(`
  SELECT i.student_id, i.full_name, t.slug, r.document_url
  FROM requirements r
  JOIN interns i ON i.id = r.intern_id
  JOIN requirement_types t ON t.id = r.requirement_type_id
  WHERE r.status = 'submitted'
`).trim().split('\n').map((line) => {
  const [student_id, full_name, slug, ...rest] = line.split('\t');
  return { student_id, full_name, slug, document_url: rest.join('\t'), full_name };
});

const mismatches = [];
const duplicates = [];
const seen = new Map();
let checked = 0;
let notInOcr = 0;

for (const row of rows) {
  const urls = urlsOf(row.document_url);
  for (const url of urls) {
    const key = `${row.student_id}|${url}`;
    if (seen.has(key)) duplicates.push({ url, slots: [seen.get(key), row.slug], name: row.full_name });
    else seen.set(key, row.slug);

    const text = pageText(url);
    if (text === null) { notInOcr++; continue; }
    checked++;
    const cats = classify(text).cats;
    if (!cats.includes(SLOT_CAT[row.slug])) {
      mismatches.push({ name: row.full_name, slug: row.slug, cats, url, text: text.slice(0, 80).replace(/\s+/g, ' ') });
    }
  }
}

const inv = mysql(`
  SELECT
    (SELECT COUNT(*) FROM (SELECT i.id FROM interns i LEFT JOIN requirements r ON r.intern_id = i.id
      GROUP BY i.id HAVING COUNT(DISTINCT r.requirement_type_id) <> 7) a) AS without_seven,
    (SELECT COUNT(*) FROM (SELECT intern_id, requirement_type_id FROM requirements
      GROUP BY intern_id, requirement_type_id HAVING COUNT(*) > 1) b) AS duplicate_rows
`).trim().split('\t');

console.log(`submitted rows: ${rows.length} | documents checked: ${checked} | not found in OCR cache: ${notInOcr}`);
console.log(`interns without exactly 7 slots: ${inv[0]} | duplicate (intern, slot) rows: ${inv[1]}`);
console.log(`slot mismatches: ${mismatches.length} | same document in two slots: ${duplicates.length}`);
for (const m of mismatches.slice(0, 20)) console.log(`  MISMATCH ${m.name} [${m.slug}] cats=${JSON.stringify(m.cats)} ${m.url} :: ${m.text}`);
for (const d of duplicates.slice(0, 20)) console.log(`  DUP ${d.name} ${d.url} -> ${d.slots.join(' & ')}`);
