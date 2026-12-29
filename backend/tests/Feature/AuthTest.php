<?php

namespace Tests\Feature;

use App\Models\User;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class AuthTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(DatabaseSeeder::class);
    }

    public function test_admin_can_login_with_email_and_access_me_and_logout(): void
    {
        $response = $this->postJson('/api/auth/login', [
            'email' => 'angelica@misterbarber.com',
            'password' => 'password',
        ]);

        $response->assertOk()
            ->assertJsonStructure(['token', 'token_type', 'user' => ['id', 'name', 'email', 'role']])
            ->assertJsonPath('user.role', 'admin')
            ->assertJsonPath('user.name', 'Angélica')
            ->assertJsonPath('user.barber.name', 'Angélica');

        $token = $response->json('token');

        $this->withToken($token)
            ->getJson('/api/auth/me')
            ->assertOk()
            ->assertJsonPath('user.email', 'angelica@misterbarber.com');

        $this->withToken($token)
            ->postJson('/api/auth/logout')
            ->assertOk();
    }

    public function test_staff_can_login_with_phone_number(): void
    {
        $this->postJson('/api/auth/login', [
            'login' => '5500000002',
            'password' => 'password',
        ])->assertOk()
            ->assertJsonPath('user.role', 'recepcionista');
    }

    public function test_invalid_credentials_return_401(): void
    {
        $this->postJson('/api/auth/login', [
            'email' => 'angelica@misterbarber.com',
            'password' => 'wrong-password',
        ])->assertUnauthorized();
    }

    public function test_client_role_cannot_login_yet(): void
    {
        User::create([
            'name' => 'Cliente Prueba',
            'phone' => '5511112222',
            'email' => 'cliente@example.com',
            'password' => Hash::make('password'),
            'role' => User::ROLE_CLIENTE,
        ]);

        $this->postJson('/api/auth/login', [
            'email' => 'cliente@example.com',
            'password' => 'password',
        ])->assertForbidden();
    }

    public function test_recepcionista_and_barbero_cannot_access_admin_only_endpoints(): void
    {
        $recepcionista = User::where('role', User::ROLE_RECEPCIONISTA)->firstOrFail();
        Sanctum::actingAs($recepcionista);

        $this->postJson('/api/services', [
            'name' => 'Tinte',
            'duration_minutes' => 45,
        ])->assertForbidden();

        $this->postJson('/api/holidays', [
            'date' => '2027-05-01',
            'reason' => 'Día del Trabajo',
        ])->assertForbidden();

        $this->getJson('/api/rent-payments/daily')->assertForbidden();

        $barbero = User::where('role', User::ROLE_BARBERO)->firstOrFail();
        Sanctum::actingAs($barbero);

        $this->postJson('/api/barbers', [
            'name' => 'Nuevo Barbero',
            'phone' => '5599998888',
        ])->assertForbidden();

        $this->getJson('/api/rent-payments/daily')->assertForbidden();
    }

    public function test_cors_headers_allow_vite_frontend_origin(): void
    {
        $response = $this->options('/api/auth/login', [], [
            'Origin' => 'http://localhost:5173',
            'Access-Control-Request-Method' => 'POST',
        ]);

        $response->assertHeader('Access-Control-Allow-Origin', 'http://localhost:5173');
    }
}
