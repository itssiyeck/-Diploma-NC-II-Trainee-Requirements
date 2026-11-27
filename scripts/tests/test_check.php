<?php
require 'vendor/autoload.php';
(require_once 'bootstrap/app.php')->make('Illuminate\Contracts\Console\Kernel')->bootstrap();

$interns = App\Models\Intern::with('requirements')->get();
echo "Total interns in DB: " . $interns->count() . "\n";
foreach ($interns as $i) {
    $submittedWithDoc = $i->requirements->filter(function($r) { return !empty($r->document_url); })->count();
    $total = $i->requirements->count();
    $lacking = $i->requirements->where('status', 'lacking')->count();
    $submitted = $i->requirements->where('status', 'submitted')->count();
    echo "{$i->student_id} | {$i->full_name} | Total: {$total} | Submitted: {$submitted} | Lacking: {$lacking} | With Doc URL: {$submittedWithDoc}\n";
    foreach ($i->requirements as $r) {
        if (!empty($r->document_url) && str_contains($r->requirement_name, 'Picture')) {
            echo "   --> Picture has doc URL: {$r->requirement_name} -> {$r->document_url}\n";
        }
    }
}
