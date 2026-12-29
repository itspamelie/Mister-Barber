<?php

namespace Database\Factories;

use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

/**
 * @extends Factory<User>
 */
class UserFactory extends Factory
{
    protected static ?string $password;

    public function definition(): array
    {
        return [
            'name' => fake()->name(),
            'phone' => fake()->unique()->numerify('55########'),
            'email' => fake()->unique()->safeEmail(),
            'email_verified_at' => now(),
            'password' => static::$password ??= Hash::make('password'),
            'role' => User::ROLE_CLIENTE,
            'remember_token' => Str::random(10),
        ];
    }

    public function admin(): static
    {
        return $this->state(fn () => ['role' => User::ROLE_ADMIN]);
    }

    public function recepcionista(): static
    {
        return $this->state(fn () => ['role' => User::ROLE_RECEPCIONISTA]);
    }

    public function barbero(): static
    {
        return $this->state(fn () => ['role' => User::ROLE_BARBERO]);
    }

    public function cliente(): static
    {
        return $this->state(fn () => [
            'role' => User::ROLE_CLIENTE,
            'email' => null,
            'password' => null,
        ]);
    }
}
