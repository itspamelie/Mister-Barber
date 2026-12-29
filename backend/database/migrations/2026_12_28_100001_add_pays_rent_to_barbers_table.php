<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('barbers', function (Blueprint $table) {
            $table->boolean('pays_rent')->default(true)->after('daily_rent_amount');
        });

        DB::table('barbers')
            ->where('daily_rent_amount', '<=', 0)
            ->update(['pays_rent' => false]);
    }

    public function down(): void
    {
        Schema::table('barbers', function (Blueprint $table) {
            $table->dropColumn('pays_rent');
        });
    }
};
