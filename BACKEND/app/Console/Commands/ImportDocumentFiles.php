<?php

namespace App\Console\Commands;

use App\Models\DocumentFile;
use Illuminate\Console\Command;
use RecursiveDirectoryIterator;
use RecursiveIteratorIterator;
use SplFileInfo;

class ImportDocumentFiles extends Command
{
    protected $signature = 'documents:import-files
        {--source= : Folder to scan (default: public/documents)}
        {--dry-run : Show counts without writing to the database}';

    protected $description = 'Index stored scan files into the document_files table (reads files only).';

    public function handle(): int
    {
        $source = $this->option('source') ?: public_path('documents');
        $source = rtrim(str_replace('\\', '/', $source), '/');
        $dryRun = (bool) $this->option('dry-run');

        if (!is_dir($source)) {
            $this->error("Source folder not found: {$source}");
            return self::FAILURE;
        }

        $iterator = new RecursiveIteratorIterator(
            new RecursiveDirectoryIterator($source, RecursiveDirectoryIterator::SKIP_DOTS)
        );

        $rows = [];
        $total = 0;

        foreach ($iterator as $file) {
            /** @var SplFileInfo $file */
            if (!$file->isFile()) {
                continue;
            }

            $full = str_replace('\\', '/', $file->getPathname());
            if ($full !== $source && !str_starts_with($full, $source . '/')) {
                continue;
            }

            $relative = ltrim(substr($full, strlen($source)), '/');
            if ($relative === '' || str_starts_with(basename($relative), '.')) {
                continue;
            }

            $total++;
            if ($dryRun) {
                continue;
            }

            $mime = function_exists('mime_content_type')
                ? (@mime_content_type($full) ?: null)
                : null;

            $rows[] = [
                'path' => $relative,
                'disk_path' => 'documents/' . $relative,
                'size' => $file->getSize(),
                'mime' => $mime,
                'sha256' => @hash_file('sha256', $full) ?: null,
                'created_at' => now(),
                'updated_at' => now(),
            ];

            if (count($rows) >= 200) {
                DocumentFile::upsert($rows, ['path'], ['disk_path', 'size', 'mime', 'sha256', 'updated_at']);
                $rows = [];
            }
        }

        if ($dryRun) {
            $this->info("Dry run: {$total} files found in {$source}. Nothing written.");
            return self::SUCCESS;
        }

        if ($rows) {
            DocumentFile::upsert($rows, ['path'], ['disk_path', 'size', 'mime', 'sha256', 'updated_at']);
        }

        $this->info("Indexed {$total} files into document_files.");
        return self::SUCCESS;
    }
}
