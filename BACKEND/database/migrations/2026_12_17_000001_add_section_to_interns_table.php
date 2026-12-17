<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (!Schema::hasColumn('interns', 'section')) {
            Schema::table('interns', function (Blueprint $table) {
                $table->string('section', 10)->nullable()->after('student_id');
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasColumn('interns', 'section')) {
            Schema::table('interns', function (Blueprint $table) {
                $table->dropColumn('section');
            });
        }
    }
};
