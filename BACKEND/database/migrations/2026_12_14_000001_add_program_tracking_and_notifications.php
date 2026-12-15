<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Additive migration that makes the portal's diploma/NC II tracking and the
 * Admin notification inbox real MySQL data instead of browser-side state.
 *
 * Nothing here drops, truncates or rewrites an existing row: every column is
 * nullable, and the two new tables are only created when missing. The seeded
 * catalog rows use insert-if-empty so an existing ojt_db is never overwritten.
 */
return new class extends Migration
{
    public function up(): void
    {
        // 1. Program family + diploma track on batches and trainees. Existing
        //    rows stay NULL and are treated as NC II by the API/portal.
        foreach (['batches', 'interns'] as $tableName) {
            foreach ([
                'program_type' => 20,
                'program_code' => 20,
                'program_name' => 255,
                'program_department' => 255,
            ] as $column => $length) {
                if (!Schema::hasColumn($tableName, $column)) {
                    Schema::table($tableName, function (Blueprint $table) use ($column, $length) {
                        $table->string($column, $length)->nullable();
                    });
                }
            }

            if (!Schema::hasColumn($tableName, 'year_level')) {
                Schema::table($tableName, function (Blueprint $table) {
                    $table->string('year_level', 20)->nullable();
                });
            }
        }

        // 2. The seven institutional 3-Years Diploma tracks. This is reference
        //    data the portals read from MySQL instead of a hardcoded JS array.
        if (!Schema::hasTable('diploma_tracks')) {
            Schema::create('diploma_tracks', function (Blueprint $table) {
                $table->id();
                $table->string('code', 20)->unique();
                $table->string('name');
                $table->string('department');
                $table->unsignedInteger('sort_order')->default(0);
                $table->timestamps();
            });
        }

        if (DB::table('diploma_tracks')->count() === 0) {
            $now = now();
            $tracks = [
                ['DROT', 'Diploma in Restaurant Operations Technology', 'Hospitality, Culinary & Tourism'],
                ['DCAT', 'Diploma in Culinary Arts Technology', 'Hospitality, Culinary & Tourism'],
                ['DHT', 'Diploma in Hospitality Technology', 'Hospitality, Culinary & Tourism'],
                ['DTT', 'Diploma in Tourism Technology', 'Hospitality, Culinary & Tourism'],
                ['DEET', 'Diploma in Electrical Engineering Technology', 'Engineering Technology'],
                ['DECET', 'Diploma in Electronics Engineering Technology', 'Engineering Technology'],
                ['DCET', 'Diploma in Computer Engineering Technology', 'Engineering Technology'],
            ];
            DB::table('diploma_tracks')->insert(array_map(
                fn (array $track, int $index) => [
                    'code' => $track[0],
                    'name' => $track[1],
                    'department' => $track[2],
                    'sort_order' => $index + 1,
                    'created_at' => $now,
                    'updated_at' => $now,
                ],
                $tracks,
                array_keys($tracks)
            ));
        }

        // 3. Which catalog documents belong to each program family, and which
        //    ones a NEW batch starts with. NC II keeps all seven ticked; a
        //    diploma batch starts with an empty checklist (is_default = false).
        if (!Schema::hasTable('program_requirement_defaults')) {
            Schema::create('program_requirement_defaults', function (Blueprint $table) {
                $table->id();
                $table->string('program_type', 20)->index();
                $table->unsignedBigInteger('requirement_type_id');
                $table->boolean('is_default')->default(false);
                $table->unsignedInteger('sort_order')->default(0);
                $table->timestamps();

                $table->unique(['program_type', 'requirement_type_id'], 'program_requirement_defaults_unique');
                $table->foreign('requirement_type_id')
                    ->references('id')->on('requirement_types')
                    ->cascadeOnDelete();
            });
        }

        if (DB::table('program_requirement_defaults')->count() === 0) {
            $now = now();
            $types = DB::table('requirement_types')->orderBy('sort_order')->get();
            $diplomaSlugs = ['birth', 'tor', 'picture', 'valid-id', 'medical'];
            $rows = [];
            foreach ($types as $type) {
                $rows[] = [
                    'program_type' => 'ncii',
                    'requirement_type_id' => $type->id,
                    'is_default' => true,
                    'sort_order' => $type->sort_order,
                    'created_at' => $now,
                    'updated_at' => $now,
                ];
                if (in_array($type->slug, $diplomaSlugs, true)) {
                    $rows[] = [
                        'program_type' => 'diploma',
                        'requirement_type_id' => $type->id,
                        'is_default' => false,
                        'sort_order' => $type->sort_order,
                        'created_at' => $now,
                        'updated_at' => $now,
                    ];
                }
            }
            if ($rows) {
                DB::table('program_requirement_defaults')->insert($rows);
            }
        }

        // 4. Admin / trainee notification records that used to live only in
        //    the browser snapshot. No foreign keys so deleting a trainee or
        //    requirement never cascades a notification away unexpectedly.
        if (!Schema::hasTable('notifications')) {
            Schema::create('notifications', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('profile_id')->nullable()->index();
                $table->uuid('intern_id')->nullable()->index();
                $table->string('type', 40)->default('system')->index();
                $table->string('title')->nullable();
                $table->text('message')->nullable();
                $table->uuid('requirement_id')->nullable()->index();
                $table->string('requirement_name')->nullable();
                $table->text('document_url')->nullable();
                $table->string('requirement_status', 20)->nullable();
                $table->string('decision', 20)->nullable();
                $table->string('reviewed_by')->nullable();
                $table->timestamp('reviewed_at')->nullable();
                $table->timestamp('read_at')->nullable();
                $table->json('meta')->nullable();
                $table->timestamps();
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('notifications');
        Schema::dropIfExists('program_requirement_defaults');
        Schema::dropIfExists('diploma_tracks');

        foreach (['batches', 'interns'] as $tableName) {
            foreach (['program_type', 'program_code', 'program_name', 'program_department', 'year_level'] as $column) {
                if (Schema::hasColumn($tableName, $column)) {
                    Schema::table($tableName, function (Blueprint $table) use ($column) {
                        $table->dropColumn($column);
                    });
                }
            }
        }
    }
};
