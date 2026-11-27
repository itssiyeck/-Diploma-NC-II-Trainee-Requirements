<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('profiles', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('email')->unique();
            $table->string('full_name');
            $table->string('password')->default('user123');
            $table->enum('role', ['admin', 'user'])->default('user');
            $table->timestamps();
        });

        Schema::create('interns', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('full_name');
            $table->string('batch_number');
            $table->string('student_id')->nullable();
            $table->string('email')->nullable();
            $table->string('department')->nullable();
            $table->enum('overall_status', ['complete', 'incomplete', 'pending'])->default('incomplete');
            $table->timestamps();

            $table->index(['batch_number', 'full_name']);
        });

        Schema::create('requirements', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('intern_id');
            $table->string('requirement_name');
            $table->enum('status', ['submitted', 'pending', 'lacking'])->default('lacking');
            $table->text('remarks')->nullable();
            $table->text('document_url')->nullable();
            $table->timestamp('scanned_at')->nullable();
            $table->timestamps();

            $table->foreign('intern_id')->references('id')->on('interns')->onDelete('cascade');
            $table->index('intern_id');
        });

        Schema::create('documents', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('intern_id')->nullable();
            $table->string('title');
            $table->string('form_type');
            $table->text('file_url')->nullable();
            $table->enum('status', ['scanned', 'saved', 'edited'])->default('saved');
            $table->integer('scan_quality')->default(100);
            $table->jsonb('metadata')->nullable();
            $table->timestamps();

            $table->foreign('intern_id')->references('id')->on('interns')->onDelete('cascade');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('documents');
        Schema::dropIfExists('requirements');
        Schema::dropIfExists('interns');
        Schema::dropIfExists('profiles');
    }
};
