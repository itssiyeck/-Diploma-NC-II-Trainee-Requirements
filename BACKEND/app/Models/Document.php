<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Str;

class Document extends Model
{
    use HasFactory;

    protected $table = 'documents';
    public $incrementing = false;
    protected $keyType = 'string';

    protected $fillable = [
        'id',
        'intern_id',
        'title',
        'form_type',
        'file_url',
        'status',
        'scan_quality',
        'metadata',
    ];

    protected $casts = [
        'metadata' => 'array',
        'scan_quality' => 'integer',
    ];

    protected static function boot()
    {
        parent::boot();
        static::creating(function ($model) {
            if (empty($model->{$model->getKeyName()})) {
                $model->{$model->getKeyName()} = (string) Str::uuid();
            }
        });
    }

    public function intern(): BelongsTo
    {
        return $this->belongsTo(Intern::class, 'intern_id', 'id');
    }
}
