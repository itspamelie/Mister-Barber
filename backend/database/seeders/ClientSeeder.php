<?php

namespace Database\Seeders;

use App\Models\User;
use Illuminate\Database\Seeder;

class ClientSeeder extends Seeder
{
    public function run(): void
    {
        $clients = [
            [
                'name' => 'Cliente Demo',
                'phone' => '5500000100',
                'email' => 'cliente.demo@misterbarber.com',
            ],
        ];

        foreach ($clients as $client) {
            User::updateOrCreate(
                ['phone' => $client['phone']],
                [
                    'name' => $client['name'],
                    'email' => $client['email'],
                    'password' => null,
                    'role' => User::ROLE_CLIENTE,
                ]
            );
        }
    }
}
