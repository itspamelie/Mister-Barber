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
            $table->boolean('is_walkin')->default(false)->index()->after('role');
        });

        Schema::table('appointments', function (Blueprint $table) {
            $table->string('guest_name')->nullable()->after('client_id');
        });

        // Limpiar clientes temporales (ST-XXXX / SIN-DATOS-*) si ya se habían importado antes
        $ghostClients = DB::table('users')
            ->where('role', 'cliente')
            ->where(function ($q) {
                $q->where('phone', 'like', 'ST-%')
                    ->orWhere('phone', 'like', 'SIN-DATOS-%');
            })
            ->get(['id', 'name', 'phone']);

        if ($ghostClients->isNotEmpty()) {
            $walkinUser = DB::table('users')->where('phone', 'WALKIN-HISTORICO')->first();

            if (! $walkinUser) {
                $walkinId = DB::table('users')->insertGetId([
                    'name' => 'Cliente de paso',
                    'phone' => 'WALKIN-HISTORICO',
                    'email' => null,
                    'password' => null,
                    'role' => 'cliente',
                    'is_walkin' => true,
                    'created_at' => now(),
                    'updated_at' => now(),
                ]);
            } else {
                $walkinId = $walkinUser->id;
                DB::table('users')->where('id', $walkinId)->update(['is_walkin' => true]);
            }

            foreach ($ghostClients as $ghost) {
                $displayName = str_starts_with((string) $ghost->phone, 'SIN-DATOS-')
                    ? 'Cliente de paso'
                    : $ghost->name;

                DB::table('appointments')
                    ->where('client_id', $ghost->id)
                    ->update([
                        'client_id' => $walkinId,
                        'guest_name' => $displayName,
                        'updated_at' => now(),
                    ]);
            }

            DB::table('users')
                ->whereIn('id', $ghostClients->pluck('id')->all())
                ->delete();
        }
    }

    public function down(): void
    {
        Schema::table('appointments', function (Blueprint $table) {
            $table->dropColumn('guest_name');
        });

        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn('is_walkin');
        });
    }
};
