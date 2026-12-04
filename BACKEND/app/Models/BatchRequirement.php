<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class BatchRequirement extends Model
{
    protected $table = 'batch_requirements';

    protected $fillable = [
        'batch_number',
        'requirement_type_id',
        'name',
        'is_custom',
        'sort_order',
    ];

    protected $casts = [
        'is_custom' => 'boolean',
    ];

    public function requirementType(): BelongsTo
    {
        return $this->belongsTo(RequirementType::class, 'requirement_type_id', 'id');
    }

    public function batch(): BelongsTo
    {
        return $this->belongsTo(Batch::class, 'batch_number', 'batch_number');
    }
}
