'use strict';
/**
 * Cross-check the OCR cache against the student roster and print a
 * classification report. This is the audit tool used before writing data.
 */
const fs = require('fs');
const path = require('path');
const { assignPages, normalize } = require('./classify');

const REPO = path.resolve(__dirname, '../../..');
const STORE = path.join(REPO, 'BACKEND', 'storage', 'app', 'ocr');
const DOCS = path.join(REPO, 'FRONTEND', 'documents');
const NON_STUDENT = /^(certificate|so files)$/i;
const FOLDER_BATCH = { 'Batch-Sir Bonifacio CSS BOGO SO': 'Batch-Sir-Bonifacio-CSS-BOGO-SO' };
const folderBatch = b => FOLDER_BATCH[b] || b;

const roster = JSON.parse(fs.readFileSync(path.join(REPO, 'FRONTEND/data/students_by_batch.json'), 'utf8'));
const ocr = JSON.parse(fs.readFileSync(path.join(STORE, 'pages.json'), 'utf8')).files;

const pagesByFolder = new Map();
for (const [rel, value] of Object.entries(ocr)) {
  const parts = rel.split('/');
  const folder = parts[1];
  const batch = parts[0];
  const key = `${batch}/${folder}`;
  if (!pagesByFolder.has(key)) pagesByFolder.set(key, []);
  for (const p of value.pages || []) {
    pagesByFolder.get(key).push({
      file: rel,
      fileName: parts[2],
      page: p.page,
      text: p.text || '',
      width: p.width,
      height: p.height,
    });
  }
}

function folderFromUrl(raw) {
  if (!raw) return null;
  let urls = raw;
  if (typeof raw === 'string' && raw.trim().startsWith('[')) {
    try { urls = JSON.parse(raw); } catch (_) { urls = [raw]; }
  }
  const u = Array.isArray(urls) ? urls[0] : urls;
  if (!u || u.startsWith('data:')) return null;
  const parts = decodeURIComponent(String(u).replace(/^\/+/, '')).split('/');
  return parts.length >= 3 ? parts[1] : null;
}

function tokens(s) {
  return normalize(s).split(' ').filter(Boolean).filter(t => t !== 'ma' && t !== 'jr' && t !== 'sr');
}

function findFolder(batch, student) {
  const docBatch = folderBatch(batch);
  const direct = (student.requirements || []).map(r => folderFromUrl(r.document_url)).find(Boolean);
  if (direct && pagesByFolder.has(`${docBatch}/${direct}`)) return direct;
  const nameTokens = tokens(student.full_name);
  const candidates = [...pagesByFolder.keys()]
    .filter(k => k.startsWith(docBatch + '/'))
    .map(k => k.slice(docBatch.length + 1))
    .filter(f => !NON_STUDENT.test(f));
  let best = null; let bestScore = 0;
  for (const folder of candidates) {
    const ft = tokens(folder);
    if (!ft.length) continue;
    const overlap = ft.filter(t => nameTokens.includes(t)).length;
    const score = overlap / Math.max(ft.length, nameTokens.length);
    if (overlap >= Math.min(2, ft.length) && score > bestScore) { best = folder; bestScore = score; }
  }
  return bestScore >= 0.6 ? best : null;
}

const rows = [];
const unmatchedStudents = [];
const usedFolders = new Set();
const categoryTotals = {};
let totalPages = 0;

for (const batch of roster.batches) {
  for (const student of batch.students) {
    let folder = findFolder(batch.batch_number, student);
    if (folder) usedFolders.add(`${folderBatch(batch.batch_number)}/${folder}`);
    const pages = folder ? (pagesByFolder.get(`${folderBatch(batch.batch_number)}/${folder}`) || []) : [];
    const { buckets, unmapped } = assignPages(pages);
    const counts = {};
    for (const [cat, list] of Object.entries(buckets)) {
      if (list.length) counts[cat] = list.length;
      categoryTotals[cat] = (categoryTotals[cat] || 0) + list.length;
    }
    totalPages += pages.length;
    const covered = Object.keys(buckets).filter(k => buckets[k].length).length;
    rows.push({
      batch: batch.batch_number, name: student.full_name, folder, pages: pages.length,
      covered, counts, unmapped: unmapped.length,
      unmappedSamples: unmapped.slice(0, 3).map(u => `${u.fileName} p${u.page}: ${u.text.replace(/\s+/g, ' ').slice(0, 90)}`),
    });
    if (!folder || pages.length === 0) unmatchedStudents.push(`${batch.batch_number} / ${student.full_name}`);
    if (student.full_name !== 'Certificate' && !/files so/i.test(student.full_name) && folder && covered < 7) {
      // printed in the detail section only
    }
  }
}

// Folders with OCR data that were not claimed by a roster student.
const unclaimed = [...pagesByFolder.keys()].filter(k => {
  const [batch, folder] = k.split('/');
  return !NON_STUDENT.test(folder) && !usedFolders.has(k);
});

console.log('=== SUMMARY ===');
console.log('students:', rows.length, '| with folder:', rows.filter(r => r.folder).length, '| without folder:', rows.filter(r => !r.folder).length);
console.log('pages OCR:', totalPages, '| mapped pages:', Object.values(categoryTotals).reduce((a, b) => a + b, 0));
console.log('pages by category:', categoryTotals);
console.log('unclaimed folders:', unclaimed.length);
for (const u of unclaimed) console.log('  UNCLAIMED', u);
console.log('\n=== STUDENTS WITHOUT DOCUMENTS ===');
for (const s of unmatchedStudents) console.log('  ' + s);
console.log('\n=== COVERAGE HISTOGRAM ===');
const hist = {};
for (const r of rows) hist[r.covered] = (hist[r.covered] || 0) + 1;
console.log(hist);
console.log('\n=== LOW COVERAGE DETAIL (<=4 requirement buckets) ===');
for (const r of rows.filter(r => r.covered <= 4)) {
  console.log(`${r.covered}/7  ${r.batch} | ${r.name} | folder=${r.folder} | pages=${r.pages} | counts=${JSON.stringify(r.counts)} | unmapped=${r.unmapped}`);
  for (const s of r.unmappedSamples) console.log('      ? ' + s);
}
fs.writeFileSync(path.join(STORE, 'report.json'), JSON.stringify({ rows, unclaimed, categoryTotals }, null, 2));
console.log('\nwrote report.json');
