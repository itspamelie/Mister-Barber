<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        $legacyAdmin = DB::table('users')->where('email', 'admin@misterbarber.com')->first();
        $angelicaUser = DB::table('users')->where('email', 'angelica@misterbarber.com')->first();

        if ($legacyAdmin && $angelicaUser && $legacyAdmin->id !== $angelicaUser->id) {
            $angelicaBarber = DB::table('barbers')->where('user_id', $angelicaUser->id)->first();

            if ($angelicaBarber) {
                DB::table('barbers')->where('id', $angelicaBarber->id)->update(['user_id' => null]);
            }

            DB::table('appointments')
                ->where('created_by', $angelicaUser->id)
                ->update(['created_by' => $legacyAdmin->id]);

            DB::table('users')
                ->where('created_by', $angelicaUser->id)
                ->update(['created_by' => $legacyAdmin->id]);

            DB::table('personal_access_tokens')
                ->where('tokenable_id', $angelicaUser->id)
                ->delete();

            DB::table('user_notifications')
                ->where('user_id', $angelicaUser->id)
                ->delete();

            $targetName = $angelicaUser->name ?: 'Angélica';
            $targetPhone = $angelicaUser->phone ?: '5510203041';
            $targetPhoto = $angelicaUser->photo_path ?: ($angelicaBarber->photo_path ?? 'barbers/angelica.jpg');

            DB::table('users')->where('id', $angelicaUser->id)->delete();

            DB::table('users')->where('id', $legacyAdmin->id)->update([
                'name' => $targetName,
                'phone' => $targetPhone,
                'email' => 'angelica@misterbarber.com',
                'role' => 'admin',
                'photo_path' => $targetPhoto,
                'updated_at' => now(),
            ]);

            if ($angelicaBarber) {
                DB::table('barbers')->where('id', $angelicaBarber->id)->update([
                    'user_id' => $legacyAdmin->id,
                    'pays_rent' => false,
                    'daily_rent_amount' => 0,
                    'updated_at' => now(),
                ]);
            }
        } elseif ($angelicaUser && $angelicaUser->role !== 'admin') {
            DB::table('users')->where('id', $angelicaUser->id)->update([
                'role' => 'admin',
                'updated_at' => now(),
            ]);
        }
    }

    public function down(): void
    {
        // Fusión irreversible de cuentas duplicadas
    }
};
