<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('document_files', function (Blueprint $table) {
            $table->id();
            // Relative path without the leading "documents/", e.g.
            // "Batch-RQM49-0019/ANDO ALYSSA FAITH/Image_00001.jpg"
            // (decoded form: no %20; matches what DocumentController uses).
            $table->string('path', 512)->unique();
            // Path under the backend, e.g. "documents/Batch-.../Image_00001.jpg".
            $table->string('disk_path', 1024);
            $table->unsignedBigInteger('size')->nullable();
            $table->string('mime', 100)->nullable();
            $table->char('sha256', 64)->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('document_files');
    }
};
