<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

/**
 * Institutional catalog read from ojt_db: the seven 3-Years Diploma tracks,
 * their departments/year levels and the requirement presets per program
 * family. The portal hydrates its batch modal and course cards from here, so
 * adding a track or changing a preset is a data change, not a code change.
 */
class ProgramController extends Controller
{
    public function index(): JsonResponse
    {
        $tracks = DB::table('diploma_tracks')
            ->orderBy('sort_order')
            ->orderBy('code')
            ->get(['code', 'name', 'department'])
            ->map(fn ($track) => [
                'code' => $track->code,
                'name' => $track->name,
                'department' => $track->department,
            ])
            ->values();

        $presets = DB::table('program_requirement_defaults as d')
            ->join('requirement_types as t', 't.id', '=', 'd.requirement_type_id')
            ->orderBy('d.sort_order')
            ->get(['d.program_type', 'd.is_default', 't.id', 't.slug', 't.name']);

        $templateSlugs = ['ncii' => [], 'diploma' => []];
        $defaultSlugs = ['ncii' => [], 'diploma' => []];
        foreach ($presets as $row) {
            $family = $row->program_type === 'diploma' ? 'diploma' : 'ncii';
            $templateSlugs[$family][] = $row->slug;
            if ((bool) $row->is_default) {
                $defaultSlugs[$family][] = $row->slug;
            }
        }

        $departments = $tracks->pluck('department')->unique()->values()->all();

        return response()->json([
            'programs' => [
                'nciiDepartment' => 'Technical Vocational / TVET',
                'nciiTrainerCategories' => [
                    'TSWP - BPP NC II',
                    'TSWP - Driving NC II',
                    'TSWP - SMAW NC II',
                    'TSWP - CSS NC II',
                ],
                'diplomaDepartments' => $departments,
                'diplomaTracks' => $tracks->all(),
                'diplomaYearLevels' => ['1st Year', '2nd Year', '3rd Year'],
            ],
            'requirements' => [
                'templateSlugs' => $templateSlugs,
                'defaultSlugs' => $defaultSlugs,
            ],
            'requirementTypes' => $presets->map(fn ($row) => [
                'id' => $row->id,
                'slug' => $row->slug,
                'name' => $row->name,
            ])->unique('id')->values()->all(),
        ]);
    }
}
