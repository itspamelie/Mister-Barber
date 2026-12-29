<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;

class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        $this->call([
            UserSeeder::class,
            ClientSeeder::class,
            ServiceSeeder::class,
            HolidaySeeder::class,
            ProductSeeder::class,
            ElValleServiceSeeder::class,
        ]);

        if (! app()->runningUnitTests()) {
            $this->call([
                DecemberAppointmentsSeeder::class,
            ]);
        }
    }
}
