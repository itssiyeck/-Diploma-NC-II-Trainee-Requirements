<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class TrainerBatchRequirement extends Model
{
    protected $table = 'trainer_batch_requirements';

    protected $fillable = [
        'batch_number',
        'trainer_requirement_type_id',
        'name',
        'is_custom',
        'sort_order',
    ];

    protected $casts = [
        'is_custom' => 'boolean',
    ];

    public function requirementType(): BelongsTo
    {
        return $this->belongsTo(TrainerRequirementType::class, 'trainer_requirement_type_id', 'id');
    }
}
