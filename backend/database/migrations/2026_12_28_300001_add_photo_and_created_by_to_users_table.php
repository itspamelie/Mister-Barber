<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->string('photo_path')->nullable()->after('role');
            $table->foreignId('created_by')->nullable()->after('photo_path')->constrained('users')->nullOnDelete();
        });

        $barbers = DB::table('barbers')
            ->whereNotNull('user_id')
            ->whereNotNull('photo_path')
            ->get(['user_id', 'photo_path']);

        foreach ($barbers as $barber) {
            DB::table('users')
                ->where('id', $barber->user_id)
                ->update(['photo_path' => $barber->photo_path]);
        }
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropConstrainedForeignId('created_by');
            $table->dropColumn('photo_path');
        });
    }
};
