<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use App\Models\Intern;
use App\Models\Requirement;
use App\Models\Profile;

class BatchStudentSeeder extends Seeder
{
    /**
     * Run the database seeds using database/data/students_by_batch.json
     */
    public function run(): void
    {
        $jsonPath = base_path('database/data/students_by_batch.json');

        if (!file_exists($jsonPath)) {
            $this->command->error("Data file not found at: {$jsonPath}");
            return;
        }

        $data = json_decode(file_get_contents($jsonPath), true);

        if (!isset($data['batches']) || !is_array($data['batches'])) {
            $this->command->error("Invalid batch data format.");
            return;
        }

        DB::transaction(function () use ($data) {
            foreach ($data['batches'] as $batch) {
                $batchNumber = $batch['batch_number'] ?? 'Batch 1';

                foreach ($batch['students'] as $student) {
                    // Create or update Profile (login account)
                    if (!empty($student['email'])) {
                        Profile::firstOrCreate(
                            ['email' => strtolower(trim($student['email']))],
                            [
                                'id' => (string) Str::uuid(),
                                'full_name' => $student['full_name'],
                                'password' => 'user123',
                                'role' => 'user'
                            ]
                        );
                    }

                    // Create or update Intern
                    $intern = Intern::updateOrCreate(
                        [
                            'full_name' => $student['full_name'],
                            'batch_number' => $batchNumber
                        ],
                        [
                            'student_id' => $student['student_id'] ?? null,
                            'email' => $student['email'] ?? null,
                            'department' => $student['department'] ?? null,
                            'overall_status' => $student['overall_status'] ?? 'incomplete'
                        ]
                    );

                    // Create requirements if present
                    if (!empty($student['requirements'])) {
                        foreach ($student['requirements'] as $req) {
                            Requirement::updateOrCreate(
                                [
                                    'intern_id' => $intern->id,
                                    'requirement_name' => $req['name']
                                ],
                                [
                                    'status' => $req['status'] ?? 'lacking',
                                    'remarks' => $req['remarks'] ?? null,
                                    'document_url' => $req['document_url'] ?? null,
                                    'scanned_at' => ($req['status'] ?? '') === 'submitted' ? now() : null,
                                ]
                            );
                        }
                    }
                }
            }
        });

        $this->command->info("Successfully seeded batches and students from students_by_batch.json!");
    }
}
