<?php

namespace Database\Seeders;

use App\Models\Product;
use Illuminate\Database\Seeder;

class ProductSeeder extends Seeder
{
    public function run(): void
    {
        $products = [
            [
                'name' => 'Gel',
                'description' => 'Gel fijador profesional de larga duración con acabado limpio y sin residuos.',
                'price' => 120.00,
                'stock' => 15,
                'min_stock' => 3,
                'is_active' => true,
            ],
            [
                'name' => 'Aceite para Barba',
                'description' => 'Aceite hidratante que suaviza, nutre y aporta brillo natural a la barba.',
                'price' => 220.00,
                'stock' => 12,
                'min_stock' => 3,
                'is_active' => true,
            ],
            [
                'name' => 'Minoxidil',
                'description' => 'Tratamiento tópico fortalecedor para estimular el crecimiento y densidad de barba y cabello.',
                'price' => 280.00,
                'stock' => 10,
                'min_stock' => 3,
                'is_active' => true,
            ],
        ];

        foreach ($products as $item) {
            Product::firstOrCreate(
                ['name' => $item['name']],
                $item
            );
        }
    }
}
