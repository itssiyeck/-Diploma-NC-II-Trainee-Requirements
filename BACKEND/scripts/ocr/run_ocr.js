#!/usr/bin/env node
/**
 * OCR pipeline for the KM100 OJT document archive.
 *
 * - Enumerates documents/<Batch>/<STUDENT FOLDER>/*.{pdf,jpg,jpeg}
 * - Runs Windows.Media.Ocr + Windows.Data.Pdf (via ocr_worker.ps1) with a
 *   resumable per-file cache in BACKEND/storage/app/ocr/cache
 * - Emits BACKEND/storage/app/ocr/pages.json:
 *     { generated_at, files: { "<relative path>": { pages: [{page, width, height, text}], error } } }
 *
 * Usage:
 *   node BACKEND/scripts/ocr/run_ocr.js [--workers=4] [--batch=Batch-RQM49-0019] [--limit=50] [--force]
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');

const REPO = path.resolve(__dirname, '../../..');
const DOCS = path.join(REPO, 'FRONTEND', 'documents');
const STORE = path.join(REPO, 'BACKEND', 'storage', 'app', 'ocr');
const CACHE = path.join(STORE, 'cache');
const WORKER = path.join(__dirname, 'ocr_worker.ps1');
const TMP = path.join(STORE, 'tmp');

const args = process.argv.slice(2);
const arg = (name, def) => {
  const hit = args.find(a => a === `--${name}` || a.startsWith(`--${name}=`));
  if (!hit) return def;
  if (hit.includes('=')) return hit.split('=').slice(1).join('=');
  return true;
};
const WORKERS = Math.max(1, parseInt(arg('workers', '4'), 10) || 4);
const ONLY_BATCH = arg('batch', null);
const LIMIT = arg('limit', null) ? parseInt(arg('limit', null), 10) : null;
const FORCE = !!arg('force', false);
const RETRY_SHORT = !!arg('retry-short', false);
const RETRY_GIBBERISH = !!arg('retry-gibberish', false);

const COMMON_WORDS = new Set(('republic philippines barangay certificate name date school this the of to and city province office birth medical record diploma student tesda technical education skills development authority region division district learner trainee qualification address contact whom may concern certify issued request form registration').split(' '));
function textQuality(text) {
  const t = String(text || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!t) return 0;
  const words = t.split(' ');
  const hits = words.filter(w => COMMON_WORDS.has(w)).length;
  return hits * 3 + Math.min(words.length, 120) / 60;
}

// Batches that exist in the registry. Duplicate/vendor trees are excluded.
const BATCHES = [
  'Batch-RQM49-0019', 'Batch-RQM49-0021', 'Batch-RQM49-0024', 'Batch-RQM49-0025',
  'Batch-RQM49-0026', 'Batch-RQM49-0027', 'Batch-RQM49-0028', 'Batch-RQM49-0029',
  'Batch-RQM49-0030', 'Batch-RQM49-0139', 'Batch-RQM49-0140', 'Batch-RQM49-0141',
  'Batch-RQM49-0142', 'Batch-RQM49-0212', 'Batch-RQM49-0213',
  'Batch-Sir-Bonifacio-CSS-BOGO-SO',
];
const NON_STUDENT = /^(certificate|so files)$/i;

function ensure(dir) { fs.mkdirSync(dir, { recursive: true }); }
ensure(CACHE); ensure(TMP);

function cacheKey(rel) {
  return crypto.createHash('sha1').update(rel).digest('hex');
}
function cachePath(rel) {
  return path.join(CACHE, cacheKey(rel) + '.json');
}
function readCache(rel) {
  try {
    const raw = JSON.parse(fs.readFileSync(cachePath(rel), 'utf8'));
    const st = fs.statSync(path.join(DOCS, rel));
    if (raw.size === st.size && raw.mtimeMs === Math.floor(st.mtimeMs)) {
      if (RETRY_SHORT) {
        const maxLen = Math.max(0, ...(raw.pages || []).map(p => String(p.text || '').trim().length));
        if (maxLen < 20) return null;
      }
      if (RETRY_GIBBERISH) {
        const maxQuality = Math.max(0, ...(raw.pages || []).map(p => textQuality(p.text)));
        if (maxQuality < 8) return null;
      }
      return raw;
    }
  } catch (_) { /* miss */ }
  return null;
}
function writeCache(rel, value) {
  const st = fs.statSync(path.join(DOCS, rel));
  const record = { relative: rel, size: st.size, mtimeMs: Math.floor(st.mtimeMs), ...value };
  fs.writeFileSync(cachePath(rel), JSON.stringify(record));
}

function listFiles() {
  const out = [];
  for (const batch of BATCHES) {
    if (ONLY_BATCH && ONLY_BATCH !== batch) continue;
    const batchDir = path.join(DOCS, batch);
    if (!fs.existsSync(batchDir)) continue;
    for (const student of fs.readdirSync(batchDir)) {
      if (NON_STUDENT.test(student) || student.startsWith('~$')) continue;
      const studentDir = path.join(batchDir, student);
      if (!fs.statSync(studentDir).isDirectory()) continue;
      for (const file of fs.readdirSync(studentDir)) {
        if (!/\.(pdf|jpe?g)$/i.test(file)) continue;
        out.push(path.join(batch, student, file).replace(/\\/g, '/'));
      }
    }
  }
  return out.sort();
}

function runWorker(list) {
  return new Promise((resolve, reject) => {
    const tag = crypto.createHash('sha1').update(list.join('|')).digest('hex').slice(0, 10);
    const inFile = path.join(TMP, `in-${process.pid}-${tag}.json`);
    const outFile = path.join(TMP, `out-${process.pid}-${tag}.json`);
    fs.writeFileSync(inFile, JSON.stringify(list.map(rel => path.join(DOCS, rel))));
    execFile('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', WORKER,
      '-InputFile', inFile, '-OutputFile', outFile], { maxBuffer: 10 * 1024 * 1024, windowsHide: true },
      (err, stdout, stderr) => {
        if (err) return reject(new Error(`${err.message}\n${stderr || ''}`));
        try {
          const parsed = JSON.parse(fs.readFileSync(outFile, 'utf8'));
          const byPath = new Map(parsed.map(r => [r.path, r]));
          resolve(list.map(rel => {
            const r = byPath.get(path.join(DOCS, rel));
            return { rel, pages: (r && r.pages) || [], error: (r && r.error) || null };
          }));
        } catch (e) {
          reject(e);
        } finally {
          try { fs.unlinkSync(inFile); fs.unlinkSync(outFile); } catch (_) {}
        }
      });
  });
}

async function main() {
  const all = listFiles();
  const todo = [];
  const results = new Map();
  let cached = 0;
  for (const rel of all) {
    const hit = FORCE ? null : readCache(rel);
    if (hit) { results.set(rel, hit); cached++; } else todo.push(rel);
  }
  const queue = LIMIT ? todo.slice(0, LIMIT) : todo;
  console.log(`files=${all.length} cached=${cached} to_ocr=${queue.length} workers=${WORKERS}`);

  const chunkSize = 25;
  const chunks = [];
  for (let i = 0; i < queue.length; i += chunkSize) chunks.push(queue.slice(i, i + chunkSize));
  let done = 0;
  const started = Date.now();

  async function lane() {
    while (chunks.length) {
      const chunk = chunks.shift();
      let attempt = 0;
      for (;;) {
        try {
          const rows = await runWorker(chunk);
          for (const row of rows) {
            writeCache(row.rel, { pages: row.pages, error: row.error });
            results.set(row.rel, row);
          }
          done += chunk.length;
          const rate = done / Math.max(1, (Date.now() - started) / 1000);
          console.log(`[${done}/${queue.length}] ${rate.toFixed(2)} files/s`);
          break;
        } catch (e) {
          attempt++;
          if (attempt >= 3) {
            console.error(`chunk failed (${chunk.length} files): ${e.message}`);
            for (const rel of chunk) {
              const miss = [{ rel, pages: [], error: 'worker failed: ' + e.message }];
              results.set(rel, miss[0]);
            }
            break;
          }
        }
      }
    }
  }

  await Promise.all(Array.from({ length: WORKERS }, lane));

  const files = {};
  for (const rel of all) {
    const r = results.get(rel);
    if (!r) continue;
    files[rel] = { pages: r.pages, error: r.error || null };
  }
  ensure(STORE);
  const output = { generated_at: new Date().toISOString(), file_count: Object.keys(files).length, files };
  fs.writeFileSync(path.join(STORE, 'pages.json'), JSON.stringify(output));
  const bad = Object.values(files).filter(f => f.error || !f.pages.length).length;
  console.log(`wrote ${path.join(STORE, 'pages.json')} files=${output.file_count} empty_or_error=${bad}`);
}

main().catch(err => { console.error(err); process.exit(1); });
