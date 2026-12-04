<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class TrainerRequirementType extends Model
{
    protected $table = 'trainer_requirement_types';

    protected $fillable = [
        'slug',
        'name',
        'sort_order',
        'default_remarks',
    ];
}
