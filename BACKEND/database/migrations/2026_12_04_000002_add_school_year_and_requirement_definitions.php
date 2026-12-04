<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Additive migration for the Super Admin "Create Batch" enhancements.
     *
     * Every statement is safe to run against the live ojt_db: existing batches,
     * interns and requirements are never modified. The new columns are nullable
     * and the new tables only hold definitions/status rows for newly created
     * batches and trainers.
     */
    public function up(): void
    {
        // 1. School year / enrollment year. Nullable so the 16 existing batches
        //    and 395 existing interns keep their current values (NULL).
        if (!Schema::hasColumn('batches', 'school_year')) {
            Schema::table('batches', function (Blueprint $table) {
                $table->string('school_year', 20)->nullable()->after('batch_number');
            });
        }

        if (!Schema::hasColumn('interns', 'school_year')) {
            Schema::table('interns', function (Blueprint $table) {
                $table->string('school_year', 20)->nullable()->after('batch_number');
            });
        }

        // 2. Requirement definitions selected for a student/trainee batch.
        //    requirement_type_id is nullable so custom requirements can be
        //    stored alongside the seven prescribed catalog entries.
        if (!Schema::hasTable('batch_requirements')) {
            Schema::create('batch_requirements', function (Blueprint $table) {
                $table->id();
                $table->string('batch_number')->index();
                $table->unsignedBigInteger('requirement_type_id')->nullable();
                $table->string('name');
                $table->boolean('is_custom')->default(false);
                $table->unsignedInteger('sort_order')->default(0);
                $table->timestamps();

                $table->unique(['batch_number', 'name'], 'batch_requirements_batch_name_unique');
                $table->foreign('requirement_type_id')
                    ->references('id')->on('requirement_types')
                    ->nullOnDelete();
            });
        }

        // 3. Catalog of suggested trainer document types. The catalog is data,
        //    so the portal never hardcodes these names in HTML/JS/PHP.
        if (!Schema::hasTable('trainer_requirement_types')) {
            Schema::create('trainer_requirement_types', function (Blueprint $table) {
                $table->id();
                $table->string('slug')->unique();
                $table->string('name')->unique();
                $table->unsignedInteger('sort_order')->unique();
                $table->text('default_remarks')->nullable();
                $table->timestamps();
            });
        }

        if (DB::table('trainer_requirement_types')->count() === 0) {
            $now = now();
            DB::table('trainer_requirement_types')->insert([
                [
                    'slug' => 'nttc',
                    'name' => 'NTTC Certificate',
                    'sort_order' => 1,
                    'default_remarks' => 'National TVET Trainer Certificate (NTTC) required.',
                    'created_at' => $now,
                    'updated_at' => $now,
                ],
                [
                    'slug' => 'tm-certificate',
                    'name' => 'TM I / TM II Certificate',
                    'sort_order' => 2,
                    'default_remarks' => 'Trainers Methodology (TM I / TM II) Certificate required.',
                    'created_at' => $now,
                    'updated_at' => $now,
                ],
                [
                    'slug' => 'nc-certificate',
                    'name' => 'NC II / NC III Certificate',
                    'sort_order' => 3,
                    'default_remarks' => 'National Certificate (NC II / NC III) relevant to the qualification.',
                    'created_at' => $now,
                    'updated_at' => $now,
                ],
                [
                    'slug' => 'government-id',
                    'name' => 'Valid Government ID',
                    'sort_order' => 4,
                    'default_remarks' => 'Government-issued identification document.',
                    'created_at' => $now,
                    'updated_at' => $now,
                ],
            ]);
        }

        // 4. Requirement definitions selected for a trainer roster/batch.
        if (!Schema::hasTable('trainer_batch_requirements')) {
            Schema::create('trainer_batch_requirements', function (Blueprint $table) {
                $table->id();
                $table->string('batch_number')->index();
                $table->unsignedBigInteger('trainer_requirement_type_id')->nullable();
                $table->string('name');
                $table->boolean('is_custom')->default(false);
                $table->unsignedInteger('sort_order')->default(0);
                $table->timestamps();

                $table->unique(['batch_number', 'name'], 'trainer_batch_requirements_batch_name_unique');
                $table->foreign('trainer_requirement_type_id')
                    ->references('id')->on('trainer_requirement_types')
                    ->nullOnDelete();
            });
        }

        // 5. Per-trainer compliance rows, mirroring the trainee requirements
        //    table so admins can track trainer documents the same way.
        if (!Schema::hasTable('trainer_requirements')) {
            Schema::create('trainer_requirements', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('trainer_id');
                $table->string('batch_number')->nullable()->index();
                $table->unsignedBigInteger('trainer_requirement_type_id')->nullable();
                $table->string('requirement_name');
                $table->enum('status', ['submitted', 'pending', 'lacking'])->default('lacking');
                $table->text('remarks')->nullable();
                $table->text('document_url')->nullable();
                $table->timestamp('scanned_at')->nullable();
                $table->timestamps();

                $table->unique(['trainer_id', 'requirement_name'], 'trainer_requirements_trainer_name_unique');
                $table->foreign('trainer_id')
                    ->references('id')->on('trainers')
                    ->cascadeOnDelete();
                $table->foreign('trainer_requirement_type_id')
                    ->references('id')->on('trainer_requirement_types')
                    ->nullOnDelete();
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('trainer_requirements');
        Schema::dropIfExists('trainer_batch_requirements');
        Schema::dropIfExists('trainer_requirement_types');
        Schema::dropIfExists('batch_requirements');

        if (Schema::hasColumn('interns', 'school_year')) {
            Schema::table('interns', function (Blueprint $table) {
                $table->dropColumn('school_year');
            });
        }

        if (Schema::hasColumn('batches', 'school_year')) {
            Schema::table('batches', function (Blueprint $table) {
                $table->dropColumn('school_year');
            });
        }
    }
};
