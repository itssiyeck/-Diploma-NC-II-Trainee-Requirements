<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Str;

class Requirement extends Model
{
    use HasFactory;

    protected $table = 'requirements';
    public $incrementing = false;
    protected $keyType = 'string';

    protected $fillable = [
        'id',
        'intern_id',
        'requirement_type_id',
        'requirement_name',
        'status',
        'remarks',
        'document_url',
        'scanned_at',
    ];

    protected $casts = [
        'scanned_at' => 'datetime',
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

    public function requirementType(): BelongsTo
    {
        return $this->belongsTo(RequirementType::class, 'requirement_type_id', 'id');
    }
}
