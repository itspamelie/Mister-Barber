<?php

namespace Database\Seeders;

use App\Models\Holiday;
use Illuminate\Database\Seeder;

class HolidaySeeder extends Seeder
{
    public function run(): void
    {
        $holidays = [
            ['month' => 1, 'day' => 1, 'reason' => 'Año Nuevo'],
            ['month' => 12, 'day' => 25, 'reason' => 'Navidad'],
        ];

        foreach ($holidays as $holiday) {
            Holiday::updateOrCreate(
                [
                    'month' => $holiday['month'],
                    'day' => $holiday['day'],
                ],
                [
                    'reason' => $holiday['reason'],
                    'date' => sprintf('2000-%02d-%02d', $holiday['month'], $holiday['day']),
                ]
            );
        }
    }
}
