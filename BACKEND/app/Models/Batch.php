<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Batch extends Model
{
    protected $table = 'batches';

    protected $fillable = [
        'batch_number',
        'school_year',
        'batch_type',
        'batch_name',
        'department',
        'program_type',
        'program_code',
        'program_name',
        'program_department',
        'year_level',
        'schedule_status',
        'assigned_trainer',
    ];

    public function interns(): HasMany
    {
        return $this->hasMany(Intern::class, 'batch_number', 'batch_number');
    }

    public function trainers(): HasMany
    {
        return $this->hasMany(Trainer::class, 'batch_number', 'batch_number');
    }

    public function requirements(): HasMany
    {
        return $this->hasMany(BatchRequirement::class, 'batch_number', 'batch_number');
    }

    public function trainerRequirements(): HasMany
    {
        return $this->hasMany(TrainerBatchRequirement::class, 'batch_number', 'batch_number');
    }
}
