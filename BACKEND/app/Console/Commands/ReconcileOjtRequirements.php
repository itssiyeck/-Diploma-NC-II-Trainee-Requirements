<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class ReconcileOjtRequirements extends Command
{
    protected $signature = 'ojt:reconcile-requirements
        {--dry-run : Report the exact changes without writing to MySQL}';

    protected $description = 'Reconcile ojt_db so every intern has exactly one row per prescribed requirement, with status derived from document_url.';

    public function handle(): int
    {
        $types = DB::table('requirement_types')->orderBy('sort_order')->get();

        if ($types->count() !== 7) {
            $this->error('Expected 7 rows in requirement_types, found ' . $types->count() . '.');
            return self::FAILURE;
        }

        $dry = (bool) $this->option('dry-run');

        $stats = [
            'interns' => 0,
            'inserted' => 0,
            'updated' => 0,
            'deleted' => 0,
            'unchanged' => 0,
            'submitted' => 0,
            'lacking' => 0,
            'pending' => 0,
            'overall_updated' => 0,
            'orphans_with_document' => [],
        ];

        DB::beginTransaction();

        try {
            $interns = DB::table('interns')->orderBy('id')->get();

            foreach ($interns as $intern) {
                $stats['interns']++;

                $rows = DB::table('requirements')->where('intern_id', $intern->id)->get();
                $byType = [];
                $unmatched = [];

                foreach ($rows as $row) {
                    $typeId = $row->requirement_type_id;

                    if (!$typeId) {
                        $type = $types->firstWhere('name', $row->requirement_name);
                        $typeId = $type?->id;
                    }

                    if ($typeId) {
                        $byType[$typeId][] = $row;
                    } else {
                        $unmatched[] = $row;
                    }
                }

                foreach ($types as $type) {
                    $bucket = $byType[$type->id] ?? [];

                    if (count($bucket) === 0) {
                        $now = now();
                        DB::table('requirements')->insert([
                            'id' => (string) Str::uuid(),
                            'intern_id' => $intern->id,
                            'requirement_type_id' => $type->id,
                            'requirement_name' => $type->name,
                            'status' => 'lacking',
                            'remarks' => $type->default_remarks,
                            'document_url' => null,
                            'scanned_at' => null,
                            'created_at' => $now,
                            'updated_at' => $now,
                        ]);
                        $stats['inserted']++;
                        $stats['lacking']++;
                        continue;
                    }

                    // Keep the strongest row: a real document wins, then submitted,
                    // then the most recently updated row.
                    usort($bucket, function ($a, $b) {
                        $aDoc = trim((string) $a->document_url) !== '' ? 1 : 0;
                        $bDoc = trim((string) $b->document_url) !== '' ? 1 : 0;
                        if ($aDoc !== $bDoc) return $bDoc <=> $aDoc;

                        $aSub = $a->status === 'submitted' ? 1 : 0;
                        $bSub = $b->status === 'submitted' ? 1 : 0;
                        if ($aSub !== $bSub) return $bSub <=> $aSub;

                        $aTime = (string) ($a->updated_at ?? $a->created_at ?? '');
                        $bTime = (string) ($b->updated_at ?? $b->created_at ?? '');
                        if ($aTime !== $bTime) return strcmp($bTime, $aTime);

                        return strcmp((string) $a->id, (string) $b->id);
                    });

                    $keeper = array_shift($bucket);

                    foreach ($bucket as $duplicate) {
                        DB::table('requirements')->where('id', $duplicate->id)->delete();
                        $stats['deleted']++;
                    }

                    $hasDocument = trim((string) $keeper->document_url) !== '';
                    $status = $hasDocument ? 'submitted' : 'lacking';
                    $remarks = $keeper->remarks;
                    if ($remarks === null || trim((string) $remarks) === '') {
                        $remarks = $type->default_remarks;
                    }

                    $scannedAt = $keeper->scanned_at;
                    if ($hasDocument && empty($scannedAt)) {
                        $scannedAt = $keeper->updated_at ?? $keeper->created_at ?? now();
                    }
                    if (!$hasDocument) {
                        $scannedAt = null;
                    }

                    $desired = [
                        'requirement_type_id' => $type->id,
                        'requirement_name' => $type->name,
                        'status' => $status,
                        'remarks' => $remarks,
                        'scanned_at' => $scannedAt,
                    ];

                    $changed = false;
                    foreach ($desired as $field => $value) {
                        $current = $keeper->{$field};
                        if ($field === 'scanned_at') {
                            $current = $current ? (string) $current : null;
                            $value = $value ? (string) $value : null;
                        }
                        if ((string) $current !== (string) $value) {
                            $changed = true;
                            break;
                        }
                    }

                    if ($changed) {
                        $desired['updated_at'] = now();
                        DB::table('requirements')->where('id', $keeper->id)->update($desired);
                        $stats['updated']++;
                    } else {
                        $stats['unchanged']++;
                    }

                    $stats[$status]++;
                }

                // Any row that maps to none of the seven prescribed types breaks
                // the invariant. Delete document-less stubs; refuse to silently
                // drop real files.
                foreach ($unmatched as $orphan) {
                    if (trim((string) $orphan->document_url) === '') {
                        DB::table('requirements')->where('id', $orphan->id)->delete();
                        $stats['deleted']++;
                    } else {
                        $stats['orphans_with_document'][] = sprintf(
                            '%s (%s) intern=%s id=%s',
                            $intern->full_name,
                            $intern->batch_number,
                            $intern->id,
                            $orphan->id
                        );
                    }
                }

                $submitted = DB::table('requirements')
                    ->where('intern_id', $intern->id)
                    ->where('status', 'submitted')
                    ->count();
                $pending = DB::table('requirements')
                    ->where('intern_id', $intern->id)
                    ->where('status', 'pending')
                    ->count();

                $overall = $submitted === 7 ? 'complete' : ($pending > 0 ? 'pending' : 'incomplete');

                if ($intern->overall_status !== $overall) {
                    DB::table('interns')->where('id', $intern->id)->update([
                        'overall_status' => $overall,
                        'updated_at' => now(),
                    ]);
                    $stats['overall_updated']++;
                }
            }

            if ($dry) {
                DB::rollBack();
            } else {
                DB::commit();
            }
        } catch (\Throwable $e) {
            DB::rollBack();
            $this->error('Reconciliation failed: ' . $e->getMessage());
            return self::FAILURE;
        }

        $this->newLine();
        $this->info('OJT REQUIREMENT RECONCILIATION');
        $this->table(['Metric', 'Count'], [
            ['Interns scanned', $stats['interns']],
            ['Prescribed types', $types->count()],
            ['Rows inserted', $stats['inserted']],
            ['Rows updated', $stats['updated']],
            ['Duplicate/orphan rows deleted', $stats['deleted']],
            ['Rows already correct', $stats['unchanged']],
            ['Status set to submitted', $stats['submitted']],
            ['Status set to lacking', $stats['lacking']],
            ['Status set to pending', $stats['pending']],
            ['Intern overall_status updated', $stats['overall_updated']],
        ]);

        if ($stats['orphans_with_document']) {
            $this->warn('Rows with a document but no prescribed type (left untouched):');
            foreach ($stats['orphans_with_document'] as $line) {
                $this->line(' - ' . $line);
            }
        }

        $this->newLine();
        $this->info('POST-RECONCILIATION AUDIT (ojt_db)');

        $total = DB::table('requirements')->count();
        $submitted = DB::table('requirements')->where('status', 'submitted')->count();
        $lacking = DB::table('requirements')->where('status', 'lacking')->count();
        $pending = DB::table('requirements')->where('status', 'pending')->count();

        $notSeven = DB::table('interns')
            ->leftJoin('requirements', 'requirements.intern_id', '=', 'interns.id')
            ->select('interns.id')
            ->groupBy('interns.id')
            ->havingRaw('COUNT(requirements.id) <> 7')
            ->get()
            ->count();

        $duplicates = DB::table('requirements')
            ->select('intern_id', 'requirement_type_id', DB::raw('COUNT(*) as c'))
            ->whereNotNull('requirement_type_id')
            ->groupBy('intern_id', 'requirement_type_id')
            ->havingRaw('COUNT(*) > 1')
            ->get()
            ->count();

        $unlinked = DB::table('requirements')->whereNull('requirement_type_id')->count();

        $statusMismatch = DB::table('requirements')
            ->where(function ($q) {
                $q->whereRaw("(TRIM(COALESCE(document_url, '')) <> '' AND status <> 'submitted')")
                  ->orWhereRaw("(TRIM(COALESCE(document_url, '')) = '' AND status <> 'lacking')");
            })
            ->count();

        $this->table(['Check', 'Result'], [
            ['Interns', DB::table('interns')->count()],
            ['Requirement rows', $total],
            ['Submitted', $submitted],
            ['Lacking', $lacking],
            ['Pending', $pending],
            ['Interns without exactly 7 rows', $notSeven],
            ['Duplicate (intern, type) rows', $duplicates],
            ['Rows without requirement_type_id', $unlinked],
            ['Status/document_url mismatches', $statusMismatch],
        ]);

        $pass = $notSeven === 0
            && $duplicates === 0
            && $unlinked === 0
            && $statusMismatch === 0
            && $total === DB::table('interns')->count() * 7;

        if ($dry) {
            $this->warn('Dry run: no database changes were written.');
        }

        if ($stats['orphans_with_document']) {
            $this->error('Reconciliation incomplete: document-bearing orphan rows remain.');
            return self::FAILURE;
        }

        if (!$pass) {
            $this->error('Reconciliation audit FAILED.');
            return self::FAILURE;
        }

        $this->info('Reconciliation audit PASS.');
        return self::SUCCESS;
    }
}
