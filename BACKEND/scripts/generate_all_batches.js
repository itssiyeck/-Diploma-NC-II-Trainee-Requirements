#!/usr/bin/env node
/**
 * DEPRECATED — this legacy generator wrote hardcoded student records and the
 * old requirement taxonomy into static JSON/JS bundles. The portal no longer
 * reads those bundles; MySQL (ojt_db) is the single source of truth.
 *
 * Use the Laravel commands instead:
 *   php artisan ojt:sync-requirements       Import the OCR-verified canonical data
 *   php artisan ojt:reconcile-requirements  Enforce one row per requirement type
 *   php artisan ojt:audit                   Audit interns, requirements and URLs
 */

console.error('generate_all_batches.js is retired: student data is managed in MySQL (ojt_db).');
console.error('Run: php artisan ojt:sync-requirements && php artisan ojt:reconcile-requirements && php artisan ojt:audit');
process.exit(1);
