<?php

namespace Database\Seeders;

use App\Models\Service;
use Illuminate\Database\Seeder;

class ServiceSeeder extends Seeder
{
    public function run(): void
    {
        $services = [
            [
                'name' => 'Corte',
                'duration_minutes' => 30,
                'price' => 180.00,
                'is_active' => true,
            ],
            [
                'name' => 'Barba',
                'duration_minutes' => 30,
                'price' => 150.00,
                'is_active' => true,
            ],
            [
                'name' => 'Corte y Barba',
                'duration_minutes' => 60,
                'price' => 300.00,
                'is_active' => true,
            ],
            [
                'name' => 'VIP',
                'duration_minutes' => 90,
                'price' => 500.00,
                'is_active' => true,
            ],
            [
                'name' => 'Pintura barba',
                'duration_minutes' => 15,
                'price' => 50.00,
                'is_active' => true,
            ],
            [
                'name' => 'Mascarilla',
                'duration_minutes' => 15,
                'price' => 60.00,
                'is_active' => true,
            ],
            [
                'name' => 'Exfoliacion',
                'duration_minutes' => 15,
                'price' => 80.00,
                'is_active' => true,
            ],
            [
                'name' => 'Diseño',
                'duration_minutes' => 15,
                'price' => 50.00,
                'is_active' => true,
            ],
            [
                'name' => 'Ceja navaja',
                'duration_minutes' => 15,
                'price' => 50.00,
                'is_active' => true,
            ],
            [
                'name' => 'Ceja cera',
                'duration_minutes' => 15,
                'price' => 100.00,
                'is_active' => true,
            ],
            [
                'name' => 'Cera española',
                'duration_minutes' => 15,
                'price' => 80.00,
                'is_active' => true,
            ],
        ];

        foreach ($services as $service) {
            Service::updateOrCreate(
                ['name' => $service['name']],
                $service
            );
        }
    }
}
