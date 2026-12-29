<?php

namespace Database\Seeders;

use App\Models\Barber;
use App\Models\BarberSchedule;
use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;

class UserSeeder extends Seeder
{
    public function run(): void
    {
        $defaultPassword = (string) env('SEED_DEFAULT_PASSWORD', 'password');
        $hashedPassword = Hash::make($defaultPassword);

        // Overrides privados locales (archivo ignorado por Git para no exponer teléfonos reales)
        $privateOverrides = [];
        $privatePath = database_path('seeders/data/users_private.json');
        if (is_file($privatePath)) {
            $decoded = json_decode((string) file_get_contents($privatePath), true);
            if (is_array($decoded)) {
                $privateOverrides = $decoded;
            }
        }

        User::updateOrCreate(
            ['email' => 'recepcion@misterbarber.com'],
            [
                'name' => 'Recepcionista Mister Barber',
                'phone' => $privateOverrides['recepcion@misterbarber.com']['phone'] ?? '5500000002',
                'password' => $hashedPassword,
                'role' => User::ROLE_RECEPCIONISTA,
            ]
        );

        // day_of_week: 0 = Domingo, 1 = Lunes, 2 = Martes, 3 = Miércoles, 4 = Jueves, 5 = Viernes, 6 = Sábado
        $teamBarbers = [
            [
                'name' => 'Angélica',
                'phone' => '5510203041',
                'email' => 'angelica@misterbarber.com',
                'role' => User::ROLE_ADMIN,
                'has_el_valle_access' => true, // Angélica es la administradora y también barbero
                'photo_path' => 'barbers/angelica.jpg',
                'daily_rent_amount' => 0.00,
                'pays_rent' => false,
                'working_days' => [0, 1, 2, 4, 5], // Descansa miércoles y sábado
            ],
            [
                'name' => 'Chino',
                'phone' => '5510203042',
                'email' => 'chino@misterbarber.com',
                'role' => User::ROLE_BARBERO,
                'photo_path' => 'barbers/chino1.jpg',
                'daily_rent_amount' => 350.00,
                'pays_rent' => true,
                'working_days' => [0, 1, 2, 3, 5, 6], // Descansa jueves
            ],
            [
                'name' => 'Coby',
                'phone' => '5510203043',
                'email' => 'coby@misterbarber.com',
                'role' => User::ROLE_BARBERO,
                'photo_path' => 'barbers/coby.jpg',
                'daily_rent_amount' => 350.00,
                'pays_rent' => true,
                'working_days' => [1, 2, 3, 4, 5, 6], // Descansa domingo
            ],
            [
                'name' => 'Raúl de la Rosa',
                'phone' => '5510203044',
                'email' => 'raul@misterbarber.com',
                'role' => User::ROLE_BARBERO,
                'photo_path' => 'barbers/rauldelarosa.jpg',
                'daily_rent_amount' => 350.00,
                'pays_rent' => true,
                'working_days' => [0, 2, 3, 4, 5, 6], // Descansa lunes
            ],
            [
                'name' => 'Omar Arvizu',
                'phone' => '5510203045',
                'email' => 'omar@misterbarber.com',
                'role' => User::ROLE_BARBERO,
                'photo_path' => null,
                'daily_rent_amount' => 350.00,
                'pays_rent' => true,
                'working_days' => [0, 1, 3, 4, 5, 6], // Descansa martes
            ],
            [
                'name' => 'Chino Fresa',
                'phone' => '5510203046',
                'email' => 'chinofresa@misterbarber.com',
                'role' => User::ROLE_BARBERO,
                'photo_path' => null,
                'daily_rent_amount' => 350.00,
                'pays_rent' => true,
                'working_days' => [0, 6], // Solo sábados y domingos
            ],
        ];

        foreach ($teamBarbers as $barberData) {
            $override = $privateOverrides[$barberData['email']] ?? [];
            $effectivePhone = $override['phone'] ?? $barberData['phone'];

            $existingUser = User::where('email', $barberData['email'])->first();
            $effectivePhotoPath = ($existingUser && ! empty($existingUser->photo_path))
                ? $existingUser->photo_path
                : $barberData['photo_path'];

            $user = User::updateOrCreate(
                ['email' => $barberData['email']],
                [
                    'name' => $barberData['name'],
                    'phone' => $effectivePhone,
                    'password' => $hashedPassword,
                    'role' => $barberData['role'],
                    'has_el_valle_access' => $barberData['role'] === User::ROLE_ADMIN,
                    'photo_path' => $effectivePhotoPath,
                ]
            );

            $existingBarber = Barber::where('user_id', $user->id)->first();
            $barberPhotoPath = ($existingBarber && ! empty($existingBarber->photo_path))
                ? $existingBarber->photo_path
                : $effectivePhotoPath;

            $barber = Barber::updateOrCreate(
                ['user_id' => $user->id],
                [
                    'name' => $barberData['name'],
                    'phone' => $effectivePhone,
                    'photo_path' => $barberPhotoPath,
                    'daily_rent_amount' => $barberData['daily_rent_amount'],
                    'pays_rent' => $barberData['pays_rent'],
                    'is_active' => true,
                ]
            );

            for ($day = 0; $day <= 6; $day++) {
                $isWorking = in_array($day, $barberData['working_days'], true);

                BarberSchedule::updateOrCreate(
                    [
                        'barber_id' => $barber->id,
                        'day_of_week' => $day,
                    ],
                    [
                        'start_time' => $isWorking ? '10:00:00' : null,
                        'end_time' => $isWorking ? '20:00:00' : null,
                        'is_working_day' => $isWorking,
                    ]
                );
            }
        }

        // Cuenta administradora técnica (sin perfil de barbero) para pruebas y administración del sistema
        User::updateOrCreate(
            ['email' => 'admin@misterbarber.com'],
            [
                'name' => 'Administrador Mister Barber',
                'phone' => $privateOverrides['admin@misterbarber.com']['phone'] ?? '5500000099',
                'password' => $hashedPassword,
                'role' => User::ROLE_ADMIN,
                'has_el_valle_access' => true,
            ]
        );
    }
}
