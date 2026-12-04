<?php

namespace App\Console\Commands;

use App\Models\Intern;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

class AuditOjtData extends Command
{
    protected $signature = 'ojt:audit';
    protected $description = 'Audit all interns, the seven-requirement mapping, document URLs, and the MySQL reference tables.';

    private array $failures = [];
    private array $warnings = [];

    public function handle(): int
    {
        $this->section('DATABASE');
        $interns = Intern::with('requirements.requirementType')
            ->orderBy('batch_number')
            ->orderBy('full_name')
            ->get();
        $this->line("Interns: {$interns->count()}");
        $this->line('Requirements: ' . $interns->sum(fn ($i) => $i->requirements->count()));

        $types = DB::table('requirement_types')->orderBy('sort_order')->get();
        $this->line('Requirement types: ' . $types->count());
        if ($types->count() !== 7) {
            $this->recordFailure('requirement_types must contain exactly 7 rows, found ' . $types->count());
        }
        $expected = $types->pluck('name')->all();
        $expectedByOrder = $types->sortBy('sort_order')->pluck('name')->values()->all();

        $dup = DB::table('interns')
            ->select('batch_number', DB::raw('LOWER(full_name) as n'), DB::raw('COUNT(*) as c'))
            ->groupBy('batch_number', DB::raw('LOWER(full_name)'))
            ->having('c', '>', 1)->get();
        if ($dup->count()) {
            foreach ($dup as $d) $this->recordFailure("Duplicate intern {$d->batch_number} / {$d->n} x{$d->c}");
        }

        $missing = []; $wrongCount = []; $legacy = []; $missingDocs = []; $badCounts = []; $unlinked = [];
        $submitted = 0; $lacking = 0; $pending = 0; $complete = 0;
        foreach ($interns as $intern) {
            $reqs = $intern->requirements;
            if ($reqs->count() !== 7) $wrongCount[] = "{$intern->batch_number}/{$intern->full_name} has {$reqs->count()}";

            $names = $reqs->map(fn ($r) => $r->requirementType?->name ?? $r->requirement_name)->all();
            $ordered = $reqs
                ->sortBy(fn ($r) => $r->requirementType?->sort_order ?? 99)
                ->map(fn ($r) => $r->requirementType?->name ?? $r->requirement_name)
                ->values()->all();
            foreach ($expected as $name) {
                if (!in_array($name, $names, true)) $missing[] = "{$intern->batch_number}/{$intern->full_name}: {$name}";
            }
            foreach ($names as $name) {
                if (!in_array($name, $expected, true)) $legacy[] = "{$intern->batch_number}/{$intern->full_name}: {$name}";
            }
            if ($ordered !== $expectedByOrder) {
                $legacy[] = "{$intern->batch_number}/{$intern->full_name}: order " . implode(' | ', $ordered);
            }
            foreach ($reqs as $r) {
                if ($r->requirement_type_id === null) {
                    $unlinked[] = "{$intern->batch_number}/{$intern->full_name}: {$r->requirement_name}";
                }
                if ($r->status === 'submitted') $submitted++;
                elseif ($r->status === 'pending') $pending++;
                else $lacking++;

                $urls = $this->urls($r->document_url);
                if ($r->status === 'submitted' && !$urls) {
                    $badCounts[] = "{$intern->batch_number}/{$intern->full_name}: {$r->requirement_name} is submitted without a document";
                }
                foreach ($urls as $url) {
                    $path = $this->resolve($url);
                    if ($path === null) continue; // data: URL uploaded through the portal
                    if (!$path || !is_file($path)) $missingDocs[] = "{$intern->batch_number}/{$intern->full_name}: {$url}";
                }
            }
            if ($reqs->count() === 7 && $reqs->where('status', 'submitted')->count() === 7) $complete++;
        }

        $this->line("Submitted rows: {$submitted} | Lacking rows: {$lacking} | Pending rows: {$pending} | Fully complete students: {$complete}");
        $this->collect('missing prescribed requirement rows', $missing);
        $this->collect('non-canonical requirement names or order', $legacy);
        $this->collect('students without exactly 7 requirements', $wrongCount);
        $this->collect('requirements not linked to a requirement type', $unlinked);
        $this->collect('submitted rows without a document URL', $badCounts);
        $this->collect('document URLs that do not resolve on disk', $missingDocs);

        $this->section('BATCH COUNTS');
        foreach ($interns->groupBy('batch_number') as $batch => $rows) {
            $this->line(str_pad($batch, 34) . $rows->count() . ' students / ' . $rows->sum(fn ($i) => $i->requirements->count()) . ' requirements');
        }

        $this->section('REFERENCE TABLES');
        $dbBatches = DB::table('batches')->pluck('batch_number')->all();
        $usedBatches = $interns->pluck('batch_number')->unique()->values()->all();
        $this->line('Registered batches: ' . count($dbBatches));
        foreach ($usedBatches as $batch) {
            if (!in_array($batch, $dbBatches, true)) {
                $this->recordFailure("Batch {$batch} is used by interns but missing from the batches table");
            }
        }
        $this->line('Batches in use: ' . count($usedBatches));
        $this->line('Requirement types per intern: ' . ($types->count()));

        $this->section('RESULT');
        if ($this->failures) {
            $this->error(count($this->failures) . ' failure(s):');
            foreach ($this->failures as $f) $this->line('  FAIL ' . $f);
            return self::FAILURE;
        }
        $this->info(sprintf(
            'PASS: %d interns, seven MySQL-linked requirements each, every document URL resolves, reference tables in sync.',
            $interns->count()
        ));
        return self::SUCCESS;
    }

    private function section(string $title): void
    {
        $this->newLine();
        $this->info('=== ' . $title . ' ===');
    }

    private function collect(string $label, array $items): void
    {
        if (!$items) return;
        $this->recordFailure($label . ': ' . count($items));
        foreach (array_slice($items, 0, 15) as $item) $this->line('   - ' . $item);
        if (count($items) > 15) $this->line('   ... and ' . (count($items) - 15) . ' more');
    }

    private function recordFailure(string $message): void
    {
        $this->failures[] = $message;
    }

    private function urls(?string $raw): array
    {
        if (!$raw) return [];
        $raw = trim($raw);
        if (str_starts_with($raw, '[')) {
            $decoded = json_decode($raw, true);
            return is_array($decoded) ? $decoded : [$raw];
        }
        return [$raw];
    }

    private function resolve(string $url): ?string
    {
        if (str_starts_with($url, 'data:')) return null;
        $clean = preg_split('/[?#]/', $url)[0];
        $clean = ltrim(str_replace('\\', '/', $clean), '/');
        return base_path('../FRONTEND/' . rawurldecode($clean));
    }
}
