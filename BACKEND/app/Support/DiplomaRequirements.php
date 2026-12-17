<?php

namespace App\Support;

use App\Models\Intern;
use App\Models\Requirement;

/**
 * Fixed five-document checklist for 3-Year Diploma students.
 *
 * These are custom requirement rows (not part of the seven NC II catalog rows),
 * so the NC II requirement catalog and its audit rules remain unchanged.
 */
class DiplomaRequirements
{
    public static function definitions(): array
    {
        return [
            [
                'name' => 'Academic records',
                'remarks' => 'Original or certified true copy of Grade 12 report card / Form 138 / SF9, plus copies/photocopies as requested by the registrar.',
            ],
            [
                'name' => 'PSA/NSO Birth Certificate',
                'remarks' => 'Original or clear copy, depending on whether applying or finalizing enrollment.',
            ],
            [
                'name' => 'Certificate of Good Moral Character',
                'remarks' => 'Issued by high school guidance or discipline office, including school seal or recent issue date if required.',
            ],
            [
                'name' => 'Form 137 / SF10 (Permanent Record)',
                'remarks' => 'Permanent Record — for verification, school-to-school transfer, or post-admission confirmation.',
            ],
            [
                'name' => 'ID photos & application forms',
                'remarks' => 'Completed admission form plus 2x2 or 1x1 ID photos following background and attire rules.',
            ],
        ];
    }

    public static function batchDefinitions(): array
    {
        return array_map(fn (array $definition) => [
            'requirement_type_id' => null,
            'name' => $definition['name'],
            'is_custom' => true,
            'remarks' => $definition['remarks'],
        ], self::definitions());
    }

    public static function ensureForIntern(Intern $intern): void
    {
        foreach (self::definitions() as $definition) {
            Requirement::firstOrCreate(
                [
                    'intern_id' => $intern->id,
                    'requirement_name' => $definition['name'],
                ],
                [
                    'requirement_type_id' => null,
                    'status' => 'lacking',
                    'remarks' => $definition['remarks'],
                ]
            );
        }
    }
}
