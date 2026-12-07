#!/usr/bin/env node
/*
 * ONE-TIME, READ-ONLY export of the local Laragon MySQL database (ojt_db) into
 * FRONTEND/data/portal_seed.json.
 *
 * The portal is deployed as a 100% static site on Vercel, so the browser needs
 * a snapshot of the real records to boot from. This script only runs SELECT
 * statements -- it never inserts, updates or deletes anything in ojt_db.
 *
 * Usage (from the repo root, or any directory):
 *   node FRONTEND/scripts/export-portal-seed.js
 *
 * Optional overrides:
 *   MYSQL_BIN=/path/to/mysql.exe
 *   DB_HOST=127.0.0.1 DB_PORT=3306 DB_DATABASE=ojt_db DB_USERNAME=root DB_PASSWORD=
 *
 * The output is written atomically (temp file + rename) so a failed run never
 * leaves a half-written seed behind.
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const OUTPUT = path.join(__dirname, '..', 'data', 'portal_seed.json');

const DB = {
  host: process.env.DB_HOST || '127.0.0.1',
  port: process.env.DB_PORT || '3306',
  database: process.env.DB_DATABASE || 'ojt_db',
  username: process.env.DB_USERNAME || 'root',
  password: process.env.DB_PASSWORD || '',
};

function findMysqlBinary() {
  if (process.env.MYSQL_BIN) return process.env.MYSQL_BIN;

  const candidates = [
    'C:/laragon/bin/mysql/mysql-8.4.3-winx64/bin/mysql.exe',
    'C:/laragon/bin/mysql/mysql-8.0.30-winx64/bin/mysql.exe',
    '/usr/bin/mysql',
    '/usr/local/bin/mysql',
  ];

  // Any other Laragon MySQL version present on the machine.
  for (const base of ['C:/laragon/bin/mysql']) {
    try {
      for (const dir of fs.readdirSync(base)) {
        candidates.push(path.join(base, dir, 'bin', 'mysql.exe'));
      }
    } catch (_) { /* Laragon not installed here */ }
  }

  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) return candidate;
  }

  // Fall back to PATH (`mysql` resolves via the shell on every OS).
  return 'mysql';
}

function queryJson(mysqlBin, sql) {
  const args = [
    `--host=${DB.host}`,
    `--port=${DB.port}`,
    `--user=${DB.username}`,
    `--database=${DB.database}`,
    '--batch',
    '--raw',
    '--skip-column-names',
    `--execute=${sql}`,
  ];

  const result = spawnSync(mysqlBin, args, {
    env: { ...process.env, MYSQL_PWD: DB.password },
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
  });

  if (result.error) {
    throw new Error(
      `Could not run the MySQL client (${mysqlBin}). Set MYSQL_BIN to its full ` +
      `path. ${result.error.message}`
    );
  }
  if (result.status !== 0) {
    throw new Error(
      `MySQL query failed (exit ${result.status}): ${(result.stderr || '').trim()}`
    );
  }

  const text = (result.stdout || '').trim();
  if (!text) return [];
  return JSON.parse(text);
}

// "2026-11-26T09:00:00" -> "Nov 26, 2026" (matches Laravel's scanned_at format).
function displayDate(value) {
  if (!value) return null;
  const date = new Date(String(value).replace(' ', 'T'));
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' });
}

function sums(requirements) {
  const count = (status) => requirements.filter((req) => req.status === status).length;
  const lacking = count('lacking');
  const pending = count('pending');
  const submitted = count('submitted');
  return {
    lacking_count: lacking,
    pending_count: pending,
    submitted_count: submitted,
    overall_status: lacking === 0 ? 'complete' : 'incomplete',
  };
}

function main() {
  const mysqlBin = findMysqlBinary();
  console.log(`[seed] Reading ${DB.database} from ${DB.host}:${DB.port} (SELECT only)`);
  console.log(`[seed] MySQL client: ${mysqlBin}`);

  // ---- Catalogs -----------------------------------------------------------
  const requirementTypes = queryJson(mysqlBin, `
    SELECT COALESCE(JSON_ARRAYAGG(JSON_OBJECT(
      'id', id,
      'slug', slug,
      'name', name,
      'sort_order', sort_order,
      'default_remarks', default_remarks
    )), JSON_ARRAY()) 
    FROM requirement_types;
  `);

  const trainerRequirementTypes = queryJson(mysqlBin, `
    SELECT COALESCE(JSON_ARRAYAGG(JSON_OBJECT(
      'id', id,
      'slug', slug,
      'name', name,
      'sort_order', sort_order,
      'default_remarks', default_remarks
    )), JSON_ARRAY()) 
    FROM trainer_requirement_types;
  `);

  // ---- Accounts (admin + super admin + trainees) --------------------------
  const profiles = queryJson(mysqlBin, `
    SELECT COALESCE(JSON_ARRAYAGG(JSON_OBJECT(
      'id', id,
      'email', email,
      'full_name', full_name,
      'role', role,
      'password', password,
      'created_at', DATE_FORMAT(created_at, '%Y-%m-%dT%H:%i:%s')
    )), JSON_ARRAY()) 
    FROM profiles;
  `);

  // ---- Batches ------------------------------------------------------------
  const batchRows = queryJson(mysqlBin, `
    SELECT COALESCE(JSON_ARRAYAGG(JSON_OBJECT(
      'batch_number', batch_number,
      'school_year', school_year,
      'batch_type', batch_type,
      'batch_name', batch_name,
      'department', department,
      'schedule_status', schedule_status,
      'assigned_trainer', assigned_trainer,
      'created_at', DATE_FORMAT(created_at, '%Y-%m-%dT%H:%i:%s')
    )), JSON_ARRAY()) 
    FROM batches;
  `);

  const batchRequirements = queryJson(mysqlBin, `
    SELECT COALESCE(JSON_ARRAYAGG(JSON_OBJECT(
      'id', id,
      'batch_number', batch_number,
      'requirement_type_id', requirement_type_id,
      'name', name,
      'is_custom', is_custom,
      'sort_order', sort_order
    )), JSON_ARRAY()) 
    FROM batch_requirements;
  `);

  const trainerBatchRequirements = queryJson(mysqlBin, `
    SELECT COALESCE(JSON_ARRAYAGG(JSON_OBJECT(
      'id', id,
      'batch_number', batch_number,
      'trainer_requirement_type_id', trainer_requirement_type_id,
      'name', name,
      'is_custom', is_custom,
      'sort_order', sort_order
    )), JSON_ARRAY()) 
    FROM trainer_batch_requirements;
  `);

  // ---- Trainees and their prescribed requirements -------------------------
  const internRows = queryJson(mysqlBin, `
    SELECT COALESCE(JSON_ARRAYAGG(JSON_OBJECT(
      'id', id,
      'full_name', full_name,
      'batch_number', batch_number,
      'school_year', school_year,
      'student_id', student_id,
      'email', email,
      'department', department,
      'overall_status', overall_status
    )), JSON_ARRAY()) 
    FROM interns;
  `);

  const requirementRows = queryJson(mysqlBin, `
    SELECT COALESCE(JSON_ARRAYAGG(JSON_OBJECT(
      'id', r.id,
      'intern_id', r.intern_id,
      'requirement_type_id', r.requirement_type_id,
      'requirement_name', r.requirement_name,
      'name', COALESCE(rt.name, r.requirement_name),
      'status', r.status,
      'remarks', r.remarks,
      'document_url', r.document_url,
      'scanned_at', DATE_FORMAT(r.scanned_at, '%Y-%m-%dT%H:%i:%s'),
      'sort_order', COALESCE(rt.sort_order, 99)
    )), JSON_ARRAY())
    FROM requirements r
    LEFT JOIN requirement_types rt ON rt.id = r.requirement_type_id;
  `);

  // ---- Trainers and their requirements ------------------------------------
  const trainerRows = queryJson(mysqlBin, `
    SELECT COALESCE(JSON_ARRAYAGG(JSON_OBJECT(
      'id', id,
      'profile_id', profile_id,
      'full_name', full_name,
      'email', email,
      'specialization', specialization,
      'batch_number', batch_number
    )), JSON_ARRAY()) 
    FROM trainers;
  `);

  const trainerRequirementRows = queryJson(mysqlBin, `
    SELECT COALESCE(JSON_ARRAYAGG(JSON_OBJECT(
      'id', id,
      'trainer_id', trainer_id,
      'batch_number', batch_number,
      'trainer_requirement_type_id', trainer_requirement_type_id,
      'requirement_name', requirement_name,
      'status', status,
      'remarks', remarks,
      'document_url', document_url,
      'scanned_at', DATE_FORMAT(scanned_at, '%Y-%m-%dT%H:%i:%s')
    )), JSON_ARRAY()) 
    FROM trainer_requirements;
  `);

  // MySQL's JSON_ARRAYAGG has no ORDER BY, so every collection is ordered here
  // to keep the published snapshot stable between runs.
  const byNumber = (a, b) => a - b;
  const byText = (a, b) => String(a || '').localeCompare(String(b || ''));
  requirementTypes.sort((a, b) => byNumber(a.sort_order, b.sort_order));
  trainerRequirementTypes.sort((a, b) => byNumber(a.sort_order, b.sort_order));
  profiles.sort((a, b) => byText(a.role, b.role) || byText(a.email, b.email));
  batchRows.sort((a, b) => byText(a.batch_number, b.batch_number));
  batchRequirements.sort((a, b) => byText(a.batch_number, b.batch_number) || byNumber(a.sort_order, b.sort_order));
  trainerBatchRequirements.sort((a, b) => byText(a.batch_number, b.batch_number) || byNumber(a.sort_order, b.sort_order));
  internRows.sort((a, b) => byText(a.batch_number, b.batch_number) || byText(a.full_name, b.full_name));
  requirementRows.sort((a, b) => byText(a.intern_id, b.intern_id)
    || byNumber(a.sort_order, b.sort_order)
    || byText(a.id, b.id));
  trainerRows.sort((a, b) => byText(a.batch_number, b.batch_number) || byText(a.full_name, b.full_name));
  trainerRequirementRows.sort((a, b) => byText(a.trainer_id, b.trainer_id) || byText(a.requirement_name, b.requirement_name));

  // ---- Assemble the portal shape the frontend already understands ---------
  const requirementsByIntern = new Map();
  for (const row of requirementRows) {
    if (!requirementsByIntern.has(row.intern_id)) requirementsByIntern.set(row.intern_id, []);
    requirementsByIntern.get(row.intern_id).push(row);
  }

  const interns = internRows.map((intern) => {
    const rows = requirementsByIntern.get(intern.id) || [];
    const requirements = rows.map((row) => ({
      id: row.id,
      requirement_type_id: row.requirement_type_id,
      name: row.name,
      status: row.status,
      remarks: row.remarks,
      document_url: row.document_url,
      scanned_at: displayDate(row.scanned_at),
    }));
    return {
      ...intern,
      ...sums(requirements),
      requirements,
    };
  });

  const trainers = trainerRows.map((trainer) => ({
    ...trainer,
    requirements: trainerRequirementRows
      .filter((row) => row.trainer_id === trainer.id)
      .map((row) => ({
        id: row.id,
        trainer_requirement_type_id: row.trainer_requirement_type_id,
        name: row.requirement_name,
        status: row.status,
        remarks: row.remarks,
        document_url: row.document_url,
        scanned_at: displayDate(row.scanned_at),
      })),
  }));

  const batches = batchRows.map((batch) => {
    const students = interns.filter((intern) => intern.batch_number === batch.batch_number);
    return {
      ...batch,
      total_students: students.length,
      total_trainers: trainers.filter((trainer) => trainer.batch_number === batch.batch_number).length,
      requirements: batchRequirements
        .filter((row) => row.batch_number === batch.batch_number)
        .map((row) => ({
          id: row.id,
          requirement_type_id: row.requirement_type_id,
          name: row.name,
          is_custom: Boolean(row.is_custom),
          sort_order: row.sort_order,
        })),
      trainer_requirements: trainerBatchRequirements
        .filter((row) => row.batch_number === batch.batch_number)
        .map((row) => ({
          id: row.id,
          trainer_requirement_type_id: row.trainer_requirement_type_id,
          name: row.name,
          is_custom: Boolean(row.is_custom),
          sort_order: row.sort_order,
        })),
    };
  });

  const seed = {
    meta: {
      version: 1,
      source: 'ojt_db (read-only snapshot)',
      generated_at: new Date().toISOString(),
      // The adapter bumps data_version on every write so imported backups can
      // be detected without re-reading everything.
      data_version: 1,
      counts: {
        batches: batches.length,
        interns: interns.length,
        requirements: requirementRows.length,
        profiles: profiles.length,
        requirement_types: requirementTypes.length,
        trainer_requirement_types: trainerRequirementTypes.length,
        trainers: trainers.length,
      },
    },
    requirement_types: requirementTypes,
    trainer_requirement_types: trainerRequirementTypes,
    batches,
    interns,
    profiles,
    trainers,
    trainer_requirements: trainerRequirementRows,
    batch_requirements: batchRequirements,
    trainer_batch_requirements: trainerBatchRequirements,
  };

  if (!interns.length || !batches.length) {
    throw new Error('Refusing to write an empty seed (no batches or no interns found).');
  }

  fs.mkdirSync(path.dirname(OUTPUT), { recursive: true });
  const temp = `${OUTPUT}.tmp`;
  fs.writeFileSync(temp, `${JSON.stringify(seed, null, 2)}\n`, 'utf8');
  fs.renameSync(temp, OUTPUT);

  const admins = profiles.filter((profile) => profile.role !== 'user');
  console.log('[seed] Wrote ' + path.relative(ROOT, OUTPUT));
  console.log(
    `[seed] ${seed.meta.counts.batches} batches, ${seed.meta.counts.interns} interns, ` +
    `${seed.meta.counts.requirements} requirements, ${seed.meta.counts.profiles} accounts ` +
    `(${admins.length} admin/super admin)`
  );
  for (const admin of admins) {
    console.log(`[seed]   ${admin.role.padEnd(11)} ${admin.email}`);
  }
}

try {
  main();
} catch (error) {
  console.error(`[seed] FAILED: ${error.message}`);
  process.exit(1);
}
