<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Reference data for the seven prescribed OJT requirements and the
     * training batches. All student/requirement rows live in `interns` and
     * `requirements`; this migration only adds the lookup tables and the
     * one-row-per-category constraint.
     */
    public function up(): void
    {
        Schema::create('requirement_types', function (Blueprint $table) {
            $table->id();
            $table->string('slug')->unique();
            $table->string('name')->unique();
            $table->unsignedInteger('sort_order')->unique();
            $table->text('default_remarks')->nullable();
            $table->timestamps();
        });

        $now = now();
        DB::table('requirement_types')->insert([
            [
                'slug' => 'tesda',
                'name' => 'TESDA Registration Form / Learners Profile Form (MIS 03-01)',
                'sort_order' => 1,
                'default_remarks' => 'Official TESDA MIS 03-01 Learners Profile Form required.',
                'created_at' => $now,
                'updated_at' => $now,
            ],
            [
                'slug' => 'birth',
                'name' => 'Birth Certificate NSO/PSA (For Married women bring Marriage Certificate)',
                'sort_order' => 2,
                'default_remarks' => 'Official NSO/PSA copy required. (For married women, submit Marriage Certificate)',
                'created_at' => $now,
                'updated_at' => $now,
            ],
            [
                'slug' => 'tor',
                'name' => 'Transcript of Records / Form 137 / Diploma / ALS Certificate (High School or College)',
                'sort_order' => 3,
                'default_remarks' => 'Submit either Transcript of Records (TOR), Diploma, ALS Certificate, Form 138, or Form 137.',
                'created_at' => $now,
                'updated_at' => $now,
            ],
            [
                'slug' => 'picture',
                'name' => '1pc. Passport Size Picture (White Background, with collar, no eyeglasses)',
                'sort_order' => 4,
                'default_remarks' => 'Submit 1 pc passport-sized picture with white background, collar, and no eyeglasses.',
                'created_at' => $now,
                'updated_at' => $now,
            ],
            [
                'slug' => 'valid-id',
                'name' => 'Valid ID (Government Issued) / Barangay Clearance / Cedula',
                'sort_order' => 5,
                'default_remarks' => 'Submit a government-issued ID, Barangay Clearance, or Cedula.',
                'created_at' => $now,
                'updated_at' => $now,
            ],
            [
                'slug' => 'indigency',
                'name' => 'Barangay Indigency / Certificate of Residency',
                'sort_order' => 6,
                'default_remarks' => 'Submit a Barangay Indigency Certificate or Certificate of Residency.',
                'created_at' => $now,
                'updated_at' => $now,
            ],
            [
                'slug' => 'medical',
                'name' => 'Medical Certificate / Health Clearance',
                'sort_order' => 7,
                'default_remarks' => 'Submit a Medical Certificate or Health Clearance from an authorized clinic.',
                'created_at' => $now,
                'updated_at' => $now,
            ],
        ]);

        Schema::create('batches', function (Blueprint $table) {
            $table->id();
            $table->string('batch_number')->unique();
            $table->string('batch_name');
            $table->string('department')->nullable();
            $table->timestamps();
        });

        $bpp = 'TWSP - Bread and Pastry Production NC II';
        $driving = 'TWSP - Driving NC II';
        $smaw = 'TWSP - Shielded Metal Arc Welding (SMAW) NC II';
        $batches = [
            ['Batch-RQM49-0019', 'TWSP 2025-0722-0019 (BPP NC II)', $bpp],
            ['Batch-RQM49-0021', 'TWSP 2025-0722-0021 (BPP NC II)', $bpp],
            ['Batch-RQM49-0024', 'TWSP 2025-0722-0024 (BPP NC II)', $bpp],
            ['Batch-RQM49-0025', 'TWSP 2025-0722-0025 (BPP NC II)', $bpp],
            ['Batch-RQM49-0026', 'TWSP 2025-0722-0026 (BPP NC II)', $bpp],
            ['Batch-RQM49-0027', 'FIRST BATCH - TWSP 2025-0722-0027', $bpp],
            ['Batch-RQM49-0028', 'TWSP 2025-0722-0028 (BPP NC II)', $bpp],
            ['Batch-RQM49-0029', 'TWSP 2025-0722-0029 (BPP NC II)', $bpp],
            ['Batch-RQM49-0030', 'TWSP 2025-0722-0030 (BPP NC II)', $bpp],
            ['Batch-RQM49-0139', 'TWSP 2025-0722-0139 (Driving NC II)', $driving],
            ['Batch-RQM49-0140', 'THIRD BATCH - TWSP 2025-0722-0140', $driving],
            ['Batch-RQM49-0141', 'SECOND BATCH - TWSP 2025-0722-0141', $driving],
            ['Batch-RQM49-0142', 'FOURTH BATCH - TWSP 2025-0722-0142', $driving],
            ['Batch-RQM49-0212', 'Batch-RQM49-0212 - TWSP 2025-0722-0212 (SMAW NC II)', $smaw],
            ['Batch-RQM49-0213', 'Batch-RQM49-0213 - TWSP 2025-07022-0213 (SMAW NC II)', $smaw],
            ['Batch-Sir Bonifacio CSS BOGO SO', 'Sir Bonifacio CSS BOGO SO', 'CSS NC II (Bogo SO)'],
        ];
        DB::table('batches')->insert(array_map(fn ($row) => [
            'batch_number' => $row[0],
            'batch_name' => $row[1],
            'department' => $row[2],
            'created_at' => $now,
            'updated_at' => $now,
        ], $batches));

        Schema::table('requirements', function (Blueprint $table) {
            $table->unsignedBigInteger('requirement_type_id')->nullable()->after('intern_id');
            $table->index('requirement_type_id');
            $table->foreign('requirement_type_id')->references('id')->on('requirement_types');
        });

        DB::statement('
            UPDATE requirements r
            JOIN requirement_types t ON t.name = r.requirement_name
            SET r.requirement_type_id = t.id
        ');

        Schema::table('requirements', function (Blueprint $table) {
            $table->unique(['intern_id', 'requirement_type_id'], 'requirements_intern_type_unique');
        });
    }

    public function down(): void
    {
        Schema::table('requirements', function (Blueprint $table) {
            $table->dropUnique('requirements_intern_type_unique');
            $table->dropForeign(['requirement_type_id']);
            $table->dropIndex(['requirement_type_id']);
            $table->dropColumn('requirement_type_id');
        });

        Schema::dropIfExists('batches');
        Schema::dropIfExists('requirement_types');
    }
};
