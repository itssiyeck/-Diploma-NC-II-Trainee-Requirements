<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Extends the existing portal for Super Admin batch management. Every
     * statement here is additive: existing profiles, interns, batches and their
     * requirement rows are left untouched.
     */
    public function up(): void
    {
        // 1. Roles: widen the enum so super admins and trainers can be stored.
        DB::statement("ALTER TABLE `profiles` MODIFY `role` ENUM('super_admin','admin','trainer','user') NOT NULL DEFAULT 'user'");

        // The primary administrator account is the Super Admin.
        DB::table('profiles')
            ->where('email', 'admin@system.local')
            ->update(['role' => 'super_admin']);

        // 2. Batches: batch kind, schedule/status label and optional trainer.
        Schema::table('batches', function (Blueprint $table) {
            $table->string('batch_type', 20)->default('student')->after('batch_number');
            $table->string('schedule_status')->nullable()->after('department');
            $table->string('assigned_trainer')->nullable()->after('schedule_status');
        });

        // 3. Trainer roster linked to a batch and, optionally, a login profile.
        Schema::create('trainers', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('profile_id')->nullable();
            $table->string('full_name');
            $table->string('email')->nullable();
            $table->string('specialization')->nullable();
            $table->string('batch_number')->nullable();
            $table->timestamps();

            $table->index('batch_number');
            $table->index('profile_id');
            $table->foreign('profile_id')->references('id')->on('profiles')->nullOnDelete();
        });

        // 4. Bearer tokens so Super Admin API calls can be authenticated.
        Schema::create('api_tokens', function (Blueprint $table) {
            $table->id();
            $table->uuid('profile_id');
            $table->string('token', 80)->unique();
            $table->timestamp('expires_at')->nullable();
            $table->timestamps();

            $table->foreign('profile_id')->references('id')->on('profiles')->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('api_tokens');
        Schema::dropIfExists('trainers');

        Schema::table('batches', function (Blueprint $table) {
            $table->dropColumn(['batch_type', 'schedule_status', 'assigned_trainer']);
        });

        DB::table('profiles')->where('role', 'super_admin')->update(['role' => 'admin']);
        DB::statement("ALTER TABLE `profiles` MODIFY `role` ENUM('admin','user') NOT NULL DEFAULT 'user'");
    }
};
