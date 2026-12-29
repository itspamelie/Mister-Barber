<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('appointments', function (Blueprint $table) {
            $table->boolean('discount_applied')->default(false)->after('status');
            $table->decimal('discount_amount', 10, 2)->default(0)->after('discount_applied');
            $table->string('discount_reason')->nullable()->after('discount_amount');
        });
    }

    public function down(): void
    {
        Schema::table('appointments', function (Blueprint $table) {
            $table->dropColumn(['discount_applied', 'discount_amount', 'discount_reason']);
        });
    }
};
