<?php

namespace App\Console\Commands;

use App\Models\Intern;
use App\Models\Requirement;
use App\Models\RequirementType;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Carbon\Carbon;

class SyncOjtRequirements extends Command
{
    protected $signature = 'ojt:sync-requirements
        {--dry-run : Report changes without writing to MySQL}';

    protected $description = 'Import the OCR-verified canonical requirements into MySQL, keyed by the requirement_types catalog.';

    private array $stats = [];

    public function handle(): int
    {
        $canonicalPath = storage_path('app/ocr/canonical.json');
        if (!is_file($canonicalPath)) {
            $this->error("Missing {$canonicalPath}. Run: node BACKEND/scripts/ocr/build_canonical.js");
            return self::FAILURE;
        }

        $canonical = json_decode(file_get_contents($canonicalPath), true);
        if (!isset($canonical['batches']) || !is_array($canonical['batches'])) {
            $this->error('canonical.json has an invalid shape.');
            return self::FAILURE;
        }

        $types = RequirementType::orderBy('sort_order')->get();
        if ($types->count() !== 7) {
            $this->error('requirement_types must contain exactly 7 rows, found ' . $types->count() . '.');
            return self::FAILURE;
        }
        $typeByName = $types->keyBy('name');

        $dry = (bool) $this->option('dry-run');
        $this->stats = [
            'students' => 0, 'interns_created' => 0, 'interns_updated' => 0,
            'requirements_created' => 0, 'requirements_updated' => 0,
            'requirements_deleted' => 0,
            'submitted' => 0, 'lacking' => 0, 'missing_in_db' => [], 'unknown_names' => [],
        ];

        DB::beginTransaction();
        try {
            foreach ($canonical['batches'] as $batch) {
                foreach ($batch['students'] as $student) {
                    $this->syncStudent($batch, $student, $typeByName);
                }
            }
            if ($dry) {
                DB::rollBack();
            } else {
                DB::commit();
            }
        } catch (\Throwable $e) {
            DB::rollBack();
            $this->error('Sync failed: ' . $e->getMessage());
            return self::FAILURE;
        }

        $this->info(sprintf(
            'Students: %d | interns created: %d | updated: %d | requirements created: %d | updated: %d | deleted: %d',
            $this->stats['students'],
            $this->stats['interns_created'],
            $this->stats['interns_updated'],
            $this->stats['requirements_created'],
            $this->stats['requirements_updated'],
            $this->stats['requirements_deleted']
        ));
        $this->info("Submitted: {$this->stats['submitted']} | Lacking: {$this->stats['lacking']}");

        if ($this->stats['missing_in_db']) {
            $this->warn('Canonical students with no DB intern (skipped): ' . implode(', ', $this->stats['missing_in_db']));
        }
        if ($this->stats['unknown_names']) {
            $this->warn('Canonical requirement names not in requirement_types: ' . implode(', ', array_unique($this->stats['unknown_names'])));
        }
        if ($dry) {
            $this->warn('Dry run: no database changes were written.');
        }

        return self::SUCCESS;
    }

    private function syncStudent(array $batch, array $student, $typeByName): void
    {
        $this->stats['students']++;
        $intern = $this->findIntern($batch['batch_number'], $student);

        if (!$intern) {
            $intern = Intern::create([
                'full_name' => $student['full_name'],
                'batch_number' => $batch['batch_number'],
                'student_id' => $student['student_id'] ?? null,
                'email' => $student['email'] ?? null,
                'department' => $student['department'] ?? $batch['department'] ?? null,
                'overall_status' => $student['overall_status'] ?? 'incomplete',
            ]);
            $this->stats['interns_created']++;
        } else {
            $intern->fill([
                'student_id' => $student['student_id'] ?: $intern->student_id,
                'email' => $student['email'] ?: $intern->email,
                'department' => $student['department'] ?: $intern->department,
                'overall_status' => $student['overall_status'] ?? 'incomplete',
            ]);
            if ($intern->isDirty()) {
                $intern->save();
            }
            $this->stats['interns_updated']++;
        }

        $existing = Requirement::where('intern_id', $intern->id)->get()->keyBy('requirement_type_id');
        $seenTypeIds = [];

        foreach ($student['requirements'] as $req) {
            $type = $typeByName->get($req['name'] ?? '');
            if (!$type) {
                $this->stats['unknown_names'][] = $req['name'] ?? '(missing name)';
                continue;
            }

            $seenTypeIds[$type->id] = true;

            $scannedAt = null;
            if (!empty($req['scanned_at'])) {
                try { $scannedAt = Carbon::parse($req['scanned_at']); } catch (\Throwable $e) { $scannedAt = null; }
            }

            $attributes = [
                'requirement_name' => $type->name,
                'status' => $req['status'],
                'remarks' => $req['remarks'] ?? $type->default_remarks,
                'document_url' => $req['document_url'] ?? null,
                'scanned_at' => $scannedAt,
            ];

            $row = $existing->get($type->id);
            if ($row) {
                $row->fill($attributes);
                if ($row->isDirty()) {
                    $row->save();
                    $this->stats['requirements_updated']++;
                }
            } else {
                Requirement::create(array_merge($attributes, [
                    'intern_id' => $intern->id,
                    'requirement_type_id' => $type->id,
                ]));
                $this->stats['requirements_created']++;
            }

            $this->stats[$req['status'] === 'submitted' ? 'submitted' : 'lacking']++;
        }

        // Remove rows outside the seven prescribed types for this intern.
        foreach ($existing as $typeId => $row) {
            if ($typeId === null || !isset($seenTypeIds[$typeId])) {
                $row->delete();
                $this->stats['requirements_deleted']++;
            }
        }
    }

    private function findIntern(string $batchNumber, array $student): ?Intern
    {
        $query = Intern::where('batch_number', $batchNumber);
        if (!empty($student['student_id'])) {
            $byId = (clone $query)->where('student_id', $student['student_id'])->first();
            if ($byId) return $byId;
        }
        foreach ((clone $query)->get() as $candidate) {
            if ($this->norm($candidate->full_name) === $this->norm($student['full_name'])) {
                return $candidate;
            }
        }
        // Fall back to a unique e-mail match inside the same batch.
        if (!empty($student['email'])) {
            $byEmail = (clone $query)->where('email', $student['email'])->first();
            if ($byEmail) return $byEmail;
        }
        return null;
    }

    private function norm(string $value): string
    {
        $value = Str::ascii(mb_strtolower(trim($value)));
        return preg_replace('/[^a-z0-9]+/', ' ', $value) ?? '';
    }
}
