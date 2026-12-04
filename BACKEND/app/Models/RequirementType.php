<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class RequirementType extends Model
{
    protected $table = 'requirement_types';

    protected $fillable = [
        'slug',
        'name',
        'sort_order',
        'default_remarks',
    ];

    public function requirements(): HasMany
    {
        return $this->hasMany(Requirement::class, 'requirement_type_id', 'id');
    }
}
