<?php

namespace Database\Seeders;

use App\Models\ElValleService;
use Illuminate\Database\Seeder;

class ElValleServiceSeeder extends Seeder
{
    public function run(): void
    {
        $services = [
            ['name' => 'Corte', 'duration_minutes' => 30, 'price' => 180.00],
            ['name' => 'Barba', 'duration_minutes' => 30, 'price' => 150.00],
            ['name' => 'Corte y Barba', 'duration_minutes' => 60, 'price' => 300.00],
            ['name' => 'Ceja cera', 'duration_minutes' => 15, 'price' => 100.00],
            ['name' => 'Ceja navaja', 'duration_minutes' => 15, 'price' => 50.00],
            ['name' => 'Diseño de greca', 'duration_minutes' => 15, 'price' => 50.00],
            ['name' => 'Mascarilla', 'duration_minutes' => 30, 'price' => 150.00],
            ['name' => 'Corte y ceja navaja', 'duration_minutes' => 45, 'price' => 230.00],
            ['name' => 'Corte y ceja cera', 'duration_minutes' => 45, 'price' => 280.00],
            ['name' => 'Corte barba y ceja cera', 'duration_minutes' => 75, 'price' => 400.00],
            ['name' => 'VIP', 'duration_minutes' => 90, 'price' => 500.00],
        ];

        foreach ($services as $svc) {
            ElValleService::firstOrCreate(
                ['name' => $svc['name']],
                [
                    'duration_minutes' => $svc['duration_minutes'],
                    'price' => $svc['price'],
                    'is_active' => true,
                ]
            );
        }
    }
}
