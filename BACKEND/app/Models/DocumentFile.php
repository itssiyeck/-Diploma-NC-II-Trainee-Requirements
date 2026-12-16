<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class DocumentFile extends Model
{
    protected $table = 'document_files';

    protected $fillable = [
        'path',
        'disk_path',
        'size',
        'mime',
        'sha256',
    ];

    protected $casts = [
        'size' => 'integer',
    ];
}
