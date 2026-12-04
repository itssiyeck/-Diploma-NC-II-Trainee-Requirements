<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Str;

class TrainerRequirement extends Model
{
    protected $table = 'trainer_requirements';

    public $incrementing = false;
    protected $keyType = 'string';

    protected $fillable = [
        'id',
        'trainer_id',
        'batch_number',
        'trainer_requirement_type_id',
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

    public function trainer(): BelongsTo
    {
        return $this->belongsTo(Trainer::class, 'trainer_id', 'id');
    }

    public function requirementType(): BelongsTo
    {
        return $this->belongsTo(TrainerRequirementType::class, 'trainer_requirement_type_id', 'id');
    }
}
