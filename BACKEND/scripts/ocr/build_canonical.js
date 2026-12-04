'use strict';
/**
 * Build the canonical, OCR-verified requirement dataset.
 *
 * Input : FRONTEND/data/students_by_batch.json (roster + metadata)
 *         BACKEND/storage/app/ocr/pages.json      (OCR cache)
 * Output: BACKEND/storage/app/ocr/canonical.json  (394 students x 7 requirements)
 *
 * Every student is normalised to the same seven prescribed requirements.
 * A requirement is SUBMITTED only when at least one scanned page was
 * positively classified for it; everything else stays LACKING.
 */
const fs = require('fs');
const path = require('path');
const { CATEGORY_NAMES, assignPages, normalize } = require('./classify');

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
  const key = `${parts[0]}/${parts[1]}`;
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
for (const list of pagesByFolder.values()) {
  list.sort((a, b) => a.fileName.localeCompare(b.fileName, undefined, { numeric: true }) || a.page - b.page);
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
  return normalize(s).split(' ').filter(Boolean).filter(t => !['ma', 'jr', 'sr', 'ii', 'iii'].includes(t));
}

function findFolder(batch, student) {
  const docBatch = folderBatch(batch);
  const direct = (student.requirements || []).map(r => folderFromUrl(r.document_url)).find(Boolean);
  if (direct && pagesByFolder.has(`${docBatch}/${direct}`)) return { folder: direct, method: 'document_url' };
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
  if (best && bestScore >= 0.6) return { folder: best, method: 'name_match', score: bestScore };
  return { folder: null, method: 'none' };
}

const LABELS = {
  1: 'TESDA Learners Profile Form (MIS 03-01)',
  2: 'NSO/PSA Birth Certificate',
  3: 'Transcript of Records / Form 137 / Diploma',
  4: 'Passport-size picture',
  5: 'Valid ID / Barangay Clearance / Cedula',
  6: 'Barangay Indigency / Certificate of Residency',
  7: 'Medical Certificate / Health Clearance',
};

function pad(n) { return String(n).padStart(2, '0'); }
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function fmtDate(ms) {
  const d = new Date(ms);
  return `${MONTHS[d.getMonth()]} ${pad(d.getDate())}, ${d.getFullYear()}`;
}

function statMtime(rel) {
  try { return fs.statSync(path.join(DOCS, rel)).mtimeMs; } catch (_) { return null; }
}

function buildRequirements(batchNumber, folder, assigned, studentId) {
  const requirements = [];
  for (let cat = 1; cat <= 7; cat++) {
    const refs = assigned.buckets[cat] || [];
    const docs = [];
    let newest = null;
    for (const ref of refs) {
      let url = `documents/${batchNumber}/${encodeURIComponent(folder)}/${encodeURIComponent(ref.fileName)}`;
      const hasMultiPage = [...(assigned.buckets[cat] || [])].filter(r => r.fileName === ref.fileName).length > 1;
      if (hasMultiPage || (ref.page > 1 && /\.pdf$/i.test(ref.fileName))) url += `#page=${ref.page}`;
      if (!docs.includes(url)) docs.push(url);
      const mt = statMtime(ref.file);
      if (mt && (!newest || mt > newest)) newest = mt;
    }
    const submitted = docs.length > 0;
    const names = [...new Set(refs.map(r => r.fileName))];
    requirements.push({
      id: `req-${studentId}-${pad(cat)}`,
      name: CATEGORY_NAMES[cat],
      status: submitted ? 'submitted' : 'lacking',
      remarks: submitted
        ? `OCR-verified ${LABELS[cat]} (${names.join(', ')}${refs.length > names.length ? `, ${refs.length} pages` : ''}).`
        : (cat === 4
          ? 'No passport-size picture scan detected. Submit the physical photo to the registrar.'
          : `No ${LABELS[cat]} scan detected in this student's document folder.`),
      document_url: docs.length === 0 ? null : (docs.length === 1 ? docs[0] : JSON.stringify(docs)),
      scanned_at: submitted && newest ? fmtDate(newest) : null,
    });
  }
  return requirements;
}

const out = { generated_at: new Date().toISOString(), batches: [] };
const audit = {
  students: 0, mapped_folders: 0, unmatched_students: [], unclaimed_folders: [],
  category_counts: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0 },
  unmapped_pages: 0, total_pages: 0,
};
const used = new Set();

for (const batch of roster.batches) {
  const students = [];
  for (const student of batch.students) {
    const docBatch = folderBatch(batch.batch_number);
    const { folder, method } = findFolder(batch.batch_number, student);
    const pages = folder ? (pagesByFolder.get(`${docBatch}/${folder}`) || []) : [];
    if (folder) { used.add(`${docBatch}/${folder}`); audit.mapped_folders++; }
    else audit.unmatched_students.push({ batch: batch.batch_number, name: student.full_name });

    const assigned = assignPages(pages);
    for (const [cat, list] of Object.entries(assigned.buckets)) audit.category_counts[cat] += list.length;
    audit.unmapped_pages += assigned.unmapped.length;
    audit.total_pages += pages.length;

    const requirements = buildRequirements(docBatch, folder, assigned, student.student_id);
    const submitted = requirements.filter(r => r.status === 'submitted').length;
    students.push({
      ...student,
      folder_name: folder || null,
      match_method: method,
      overall_status: submitted === requirements.length ? 'complete' : 'incomplete',
      lacking_count: requirements.length - submitted,
      submitted_count: submitted,
      pending_count: 0,
      requirements,
    });
    audit.students++;
  }
  out.batches.push({ ...batch, total_students: students.length, students });
}

for (const key of pagesByFolder.keys()) {
  const [, folder] = key.split('/');
  if (!NON_STUDENT.test(folder) && !used.has(key)) audit.unclaimed_folders.push(key);
}

out.audit = audit;
fs.writeFileSync(path.join(STORE, 'canonical.json'), JSON.stringify(out));
console.log('students:', audit.students, '| batches:', out.batches.length);
console.log('mapped folders:', audit.mapped_folders, '| unclaimed folders:', audit.unclaimed_folders.length);
console.log('pages:', audit.total_pages, '| mapped category pages:', Object.values(audit.category_counts).reduce((a, b) => a + b, 0), '| unmapped:', audit.unmapped_pages);
console.log('category counts:', audit.category_counts);
if (audit.unmatched_students.length) console.log('unmatched students:', audit.unmatched_students);
if (audit.unclaimed_folders.length) console.log('unclaimed folders:', audit.unclaimed_folders);

const reqs = out.batches.flatMap(b => b.students.flatMap(s => s.requirements));
console.log('requirements:', reqs.length, '| submitted:', reqs.filter(r => r.status === 'submitted').length, '| lacking:', reqs.filter(r => r.status === 'lacking').length);
