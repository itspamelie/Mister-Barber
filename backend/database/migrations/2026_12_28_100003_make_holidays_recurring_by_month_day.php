<?php

use Carbon\Carbon;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('holidays', function (Blueprint $table) {
            $table->unsignedTinyInteger('month')->nullable()->after('id');
            $table->unsignedTinyInteger('day')->nullable()->after('month');
        });

        $seen = [];
        $rows = DB::table('holidays')->orderBy('id')->get();
        foreach ($rows as $row) {
            if (! $row->date) {
                continue;
            }
            $parsed = Carbon::parse($row->date);
            $key = sprintf('%02d-%02d', $parsed->month, $parsed->day);

            if (isset($seen[$key])) {
                DB::table('holidays')->where('id', $row->id)->delete();
                continue;
            }

            $seen[$key] = true;
            DB::table('holidays')
                ->where('id', $row->id)
                ->update([
                    'month' => $parsed->month,
                    'day' => $parsed->day,
                ]);
        }

        Schema::table('holidays', function (Blueprint $table) {
            $table->dropUnique(['date']);
            $table->date('date')->nullable()->change();
            $table->unsignedTinyInteger('month')->nullable(false)->change();
            $table->unsignedTinyInteger('day')->nullable(false)->change();
            $table->unique(['month', 'day'], 'holidays_month_day_unique');
        });
    }

    public function down(): void
    {
        Schema::table('holidays', function (Blueprint $table) {
            $table->dropUnique('holidays_month_day_unique');
            $table->dropColumn(['month', 'day']);
            $table->date('date')->nullable(false)->change();
            $table->unique('date');
        });
    }
};
