<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

class BatchStudentSeeder extends Seeder
{
    /**
     * Student and requirement data lives only in MySQL (ojt_db). This seeder no
     * longer imports a static JSON bundle; it only reports the current state so
     * a fresh environment is never silently repopulated from a fixture.
     */
    public function run(): void
    {
        $interns = DB::table('interns')->count();
        $requirements = DB::table('requirements')->count();
        $types = DB::table('requirement_types')->count();

        if ($interns === 0) {
            $this->command->warn('No interns found. Import the OCR-verified dataset with: php artisan ojt:sync-requirements');
            return;
        }

        $this->command->info("Database already contains {$interns} interns, {$requirements} requirements and {$types} requirement types. Nothing seeded.");
    }
}
