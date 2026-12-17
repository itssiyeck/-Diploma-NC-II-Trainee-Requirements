<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Str;

class Intern extends Model
{
    use HasFactory;

    protected $table = 'interns';
    public $incrementing = false;
    protected $keyType = 'string';

    protected $fillable = [
        'id',
        'full_name',
        'batch_number',
        'school_year',
        'student_id',
        'section',
        'email',
        'department',
        'program_type',
        'program_code',
        'program_name',
        'program_department',
        'year_level',
        'overall_status',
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

    public function requirements(): HasMany
    {
        return $this->hasMany(Requirement::class, 'intern_id', 'id');
    }

    public function documents(): HasMany
    {
        return $this->hasMany(Document::class, 'intern_id', 'id');
    }
}
