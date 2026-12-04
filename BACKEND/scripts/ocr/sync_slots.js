'use strict';
/**
 * Reconcile the `requirements` table with the OCR-classified canonical dataset.
 *
 *   node scripts/ocr/sync_slots.js            # dry run, prints the diff
 *   node scripts/ocr/sync_slots.js --apply    # writes the changes
 *
 * Why this exists: a document must live in exactly one requirement slot, the
 * slot its OCR text actually belongs to. Whenever the classifier in
 * classify.js changes, rebuild the canonical dataset and run this so scanned
 * documents are re-filed instead of staying in the wrong row.
 *
 * Safety rules:
 *   - only rows whose document_url is a scanned file under `documents/` (or
 *     empty) are touched; documents uploaded through the UI (data: URIs,
 *     external links) are never modified;
 *   - students the canonical builder could not map to a folder are skipped;
 *   - files on disk are never deleted.
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const REPO = path.resolve(__dirname, '../../..');
const STORE = path.join(REPO, 'BACKEND', 'storage', 'app', 'ocr');
const CANONICAL = path.join(STORE, 'canonical.json');
const APPLY = process.argv.includes('--apply');

const MYSQL_CANDIDATES = [
  process.env.MYSQL_BIN,
  'C:/laragon/bin/mysql/mysql-8.4.3-winx64/bin/mysql.exe',
  'mysql',
].filter(Boolean);

function mysql(sql) {
  let lastErr;
  for (const bin of MYSQL_CANDIDATES) {
    try {
      const res = spawnSync(bin, ['-u', process.env.DB_USER || 'root', process.env.DB_NAME || 'ojt_db', '-N', '-B'], {
        input: sql,
        encoding: 'utf8',
        maxBuffer: 64 * 1024 * 1024,
      });
      if (res.error) { lastErr = res.error; if (res.error.code === 'ENOENT') continue; throw res.error; }
      if (res.status !== 0) throw new Error(`mysql failed: ${res.stderr}`);
      return res.stdout;
    } catch (err) {
      lastErr = err;
      if (err.code !== 'ENOENT') throw err;
    }
  }
  throw lastErr;
}

const q = (v) => (v === null || v === undefined ? 'NULL' : `'${String(v).replace(/'/g, "''")}'`);

// canonical.json stores "Nov 25, 2026"; the column is a DATETIME.
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function toSqlDate(value) {
  if (!value) return null;
  const m = String(value).match(/^([A-Za-z]{3})[a-z]*\s+(\d{1,2}),?\s+(\d{4})$/);
  if (!m) return value;
  const month = MONTHS.indexOf(m[1].slice(0, 3).replace(/^./, (c) => c.toUpperCase())) + 1;
  if (!month) return value;
  return `${m[3]}-${String(month).padStart(2, '0')}-${String(m[2]).padStart(2, '0')} 00:00:00`;
}
const normUrl = (raw) => {
  if (!raw) return null;
  const s = String(raw).trim();
  if (s.startsWith('[')) {
    try { return JSON.stringify(JSON.parse(s).map(String)); } catch (_) { return s; }
  }
  return s;
};

const canonical = JSON.parse(fs.readFileSync(CANONICAL, 'utf8'));
const want = new Map(); // `${student_id}|${slug}` -> requirement
const studentIds = new Set();
for (const batch of canonical.batches) {
  for (const student of batch.students) {
    if (!student.folder_name) continue;
    const slugs = ['tesda', 'birth', 'tor', 'picture', 'valid-id', 'indigency', 'medical'];
    student.requirements.forEach((req, i) => {
      want.set(`${student.student_id}|${slugs[i]}`, { ...req, name: student.full_name, batch: batch.batch_number });
    });
    studentIds.add(student.student_id);
  }
}

const rows = mysql(`
  SELECT i.student_id, t.slug, r.status, r.document_url, r.scanned_at, r.remarks
  FROM requirements r
  JOIN interns i ON i.id = r.intern_id
  JOIN requirement_types t ON t.id = r.requirement_type_id
`).trim().split('\n').map((line) => {
  const [student_id, slug, status, document_url, scanned_at, ...remarks] = line.split('\t');
  return {
    student_id,
    slug,
    status,
    document_url: document_url === 'NULL' ? null : document_url,
    scanned_at: scanned_at === 'NULL' ? null : scanned_at,
    remarks: remarks.join('\t'),
  };
});

const updates = [];
const skipped = [];
const perSlot = {};
for (const row of rows) {
  const target = want.get(`${row.student_id}|${row.slug}`);
  if (!target) { skipped.push(row); continue; }
  if (!studentIds.has(row.student_id)) continue;
  const currentRaw = row.document_url || '';
  const currentUrl = normUrl(row.document_url);
  // `documents/uploads/` files were submitted through the portal, not produced
  // by the scan archive. They are the trainee's own submission and must never
  // be overwritten by a canonical re-file. When the row also carries scanned
  // pages (a JSON array), only the scans are reconciled: the uploads stay and
  // the scans are merged from the canonical target.
  let parsed = null;
  if (currentRaw.trim().startsWith('[')) {
    try { parsed = JSON.parse(currentRaw).map(String); } catch (_) { parsed = null; }
  }
  const isUpload = (u) => /documents\/uploads\//.test(String(u));
  const uploads = parsed ? parsed.filter(isUpload) : [];
  if (!parsed && currentRaw && (isUpload(currentRaw) || !currentRaw.startsWith('documents/'))) {
    skipped.push(row);
    continue;
  }

  let targetUrls = [];
  if (target.document_url) {
    const raw = String(target.document_url);
    try { targetUrls = raw.startsWith('[') ? JSON.parse(raw).map(String) : [raw]; } catch (_) { targetUrls = [raw]; }
  }
  const merged = [...new Set([...uploads, ...targetUrls])];
  const nextUrl = merged.length === 0 ? null : (merged.length === 1 ? merged[0] : JSON.stringify(merged));
  const nextStatus = merged.length ? 'submitted' : 'lacking';
  const nextScannedAt = target.scanned_at ? toSqlDate(target.scanned_at) : (uploads.length ? row.scanned_at : null);
  // With upload-only rows the previous upload note is kept, minus any stale
  // "OCR-verified ..." clause describing a scan that has been re-filed.
  const nextRemarks = (!targetUrls.length && uploads.length)
    ? (String(row.remarks || '').replace(/\s*OCR-verified[^.]*\.\s*$/, '').trim() || row.remarks)
    : target.remarks;
  // Only re-file rows whose document or status actually changes. Remark and
  // timestamp wording is refreshed along with them.
  if (currentUrl === nextUrl && row.status === nextStatus) continue;
  const key = row.slug;
  perSlot[key] = perSlot[key] || { submitted: 0, lacking: 0, moved: 0 };
  if (currentUrl !== nextUrl) perSlot[key].moved++;
  if (nextStatus === 'submitted') perSlot[key].submitted++; else perSlot[key].lacking++;
  updates.push({ ...row, next: { ...target, status: nextStatus, document_url: nextUrl, scanned_at: nextScannedAt, remarks: nextRemarks } });
}

console.log(`students in canonical: ${studentIds.size} | rows: ${rows.length} | changes: ${updates.length} | skipped: ${skipped.length}`);
console.log('per slot:', JSON.stringify(perSlot, null, 2));
for (const u of updates.slice(0, 15)) {
  console.log(`  ${u.student_id} ${u.slug}: ${u.status} ${u.document_url || '-'} -> ${u.next.status} ${u.next.document_url || '-'}`);
}
if (updates.length > 15) console.log(`  ... ${updates.length - 15} more`);
if (skipped.length) console.log('skipped (non-scan URL):', skipped.map((s) => `${s.student_id}:${s.slug}`).join(', '));

if (!APPLY) {
  console.log('\nDry run. Re-run with --apply to write these changes.');
  process.exit(0);
}

if (updates.length) {
  const sql = updates.map((u) => `
    UPDATE requirements r
    JOIN interns i ON i.id = r.intern_id
    JOIN requirement_types t ON t.id = r.requirement_type_id
    SET r.status = ${q(u.next.status)},
        r.document_url = ${q(normUrl(u.next.document_url))},
        r.scanned_at = ${u.next.scanned_at ? q(toSqlDate(u.next.scanned_at)) : 'NULL'},
        r.remarks = ${q(u.next.remarks)},
        r.updated_at = NOW()
    WHERE i.student_id = ${q(u.student_id)} AND t.slug = ${q(u.slug)};`).join('\n');
  mysql(`START TRANSACTION;\n${sql}\nCOMMIT;`);
}
console.log(`\nApplied ${updates.length} row updates.`);
