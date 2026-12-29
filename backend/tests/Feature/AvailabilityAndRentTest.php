<?php

namespace Tests\Feature;

use App\Models\Barber;
use App\Models\Service;
use App\Models\User;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class AvailabilityAndRentTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(DatabaseSeeder::class);
    }

    public function test_availability_handles_recurring_holidays_off_days_and_occupied_slots(): void
    {
        $admin = User::where('role', User::ROLE_ADMIN)->firstOrFail();
        Sanctum::actingAs($admin);

        $coby = Barber::where('name', 'Coby')->firstOrFail(); // Descansa domingo, trabaja Lun-Sáb 10-20
        $barba = Service::where('name', 'Barba')->firstOrFail(); // 30 min
        $corteYBarba = Service::where('name', 'Corte y Barba')->firstOrFail(); // 60 min

        // Día inhábil recurrente (1 de enero en cualquier año)
        $this->getJson("/api/availability?barber_id={$coby->id}&date=2030-01-01&service_id={$barba->id}")
            ->assertOk()
            ->assertJsonPath('data.available', false)
            ->assertJsonCount(0, 'data.slots');

        // Domingo (no laboral para Coby)
        $this->getJson("/api/availability?barber_id={$coby->id}&date=2027-01-03&service_id={$barba->id}")
            ->assertOk()
            ->assertJsonPath('data.available', false)
            ->assertJsonCount(0, 'data.slots');

        // Agendar cita el lunes 2027-01-04 de 11:00 a 12:00
        $appointment = $this->postJson('/api/appointments', [
            'client' => ['name' => 'Carlos Cliente', 'phone' => '5566667777'],
            'barber_id' => $coby->id,
            'service_id' => $corteYBarba->id,
            'date' => '2027-01-04',
            'start_time' => '11:00',
        ])->assertCreated();

        $availability = $this->getJson(
            "/api/availability?barber_id={$coby->id}&date=2027-01-04&service_id={$barba->id}&step_minutes=30"
        )->assertOk();

        $slotStarts = collect($availability->json('data.slots'))->pluck('start_time')->all();

        $this->assertTrue($availability->json('data.available'));
        $this->assertContains('10:00', $slotStarts);
        $this->assertContains('10:30', $slotStarts);
        $this->assertNotContains('11:00', $slotStarts);
        $this->assertNotContains('11:30', $slotStarts);
        $this->assertContains('12:00', $slotStarts);
        $this->assertCount(1, $availability->json('data.occupied_slots'));

        // Con ignore_appointment_id el espacio 11:00 vuelve a aparecer para reprogramar
        $rescheduleAvailability = $this->getJson(
            "/api/availability?barber_id={$coby->id}&date=2027-01-04&service_id={$barba->id}&step_minutes=30&ignore_appointment_id={$appointment->json('data.id')}"
        )->assertOk();

        $rescheduleStarts = collect($rescheduleAvailability->json('data.slots'))->pluck('start_time')->all();
        $this->assertContains('11:00', $rescheduleStarts);
    }

    public function test_admin_tracks_dynamic_daily_rent_30_percent_cap_and_excludes_exempt_barbers(): void
    {
        $admin = User::where('role', User::ROLE_ADMIN)->firstOrFail();
        Sanctum::actingAs($admin);

        $angelica = Barber::where('name', 'Angélica')->firstOrFail();
        $chino = Barber::where('name', 'Chino')->firstOrFail();
        $coby = Barber::where('name', 'Coby')->firstOrFail();
        $corte = Service::where('name', 'Corte')->firstOrFail(); // $180
        $vip = Service::where('name', 'VIP')->firstOrFail(); // $500

        $date = '2027-01-04'; // Lunes

        // Angélica hace 1 corte ($180) — exenta de renta, debe salir en barber_income pero NO en records
        $this->postJson('/api/appointments', [
            'client' => ['name' => 'Cliente A', 'phone' => '6361110001'],
            'barber_id' => $angelica->id,
            'service_id' => $corte->id,
            'date' => $date,
            'start_time' => '10:00',
        ])->assertCreated();

        // Chino hace 2 cortes ($360) -> 30% = $108.00
        $this->postJson('/api/appointments', [
            'client' => ['name' => 'Cliente B', 'phone' => '6361110002'],
            'barber_id' => $chino->id,
            'service_id' => $corte->id,
            'date' => $date,
            'start_time' => '10:00',
        ])->assertCreated();

        $this->postJson('/api/appointments', [
            'client' => ['name' => 'Cliente C', 'phone' => '6361110003'],
            'barber_id' => $chino->id,
            'service_id' => $corte->id,
            'date' => $date,
            'start_time' => '11:00',
        ])->assertCreated();

        // Coby hace 3 VIP ($1,500) -> 30% = $450, pero tope máximo es $350.00
        foreach (['10:00', '12:00', '14:00'] as $idx => $time) {
            $this->postJson('/api/appointments', [
                'client' => ['name' => "Cliente VIP {$idx}", 'phone' => "636111001{$idx}"],
                'barber_id' => $coby->id,
                'service_id' => $vip->id,
                'date' => $date,
                'start_time' => $time,
            ])->assertCreated();
        }

        // Resumen diario: 5 barberos sujetos a renta (excluye a Angélica), pero 6 en barber_income
        $initial = $this->getJson("/api/rent-payments/daily?date={$date}")
            ->assertOk()
            ->assertJsonPath('data.summary.total_barbers', 5)
            ->assertJsonPath('data.summary.paid_count', 0)
            ->assertJsonPath('data.summary.pending_count', 5)
            ->assertJsonPath('data.summary.expected_total', '458.00')
            ->assertJsonPath('data.summary.total_shop_revenue', '2040.00')
            ->assertJsonPath('data.summary.total_appointments', 6)
            ->assertJsonCount(6, 'data.barber_income');

        $recordIds = collect($initial->json('data.records'))->pluck('barber_id')->all();
        $this->assertNotContains($angelica->id, $recordIds);

        // Registrar pago de Chino sin enviar monto usa su renta calculada ($108.00)
        $paymentResponse = $this->postJson('/api/rent-payments', [
            'barber_id' => $chino->id,
            'date' => $date,
            'status' => 'pagado',
            'notes' => 'Pago en efectivo',
        ])->assertCreated()
            ->assertJsonPath('data.status', 'pagado')
            ->assertJsonPath('data.amount', '108.00');

        $this->assertNotNull($paymentResponse->json('data.paid_at'));

        // Verificar resumen actualizado
        $this->getJson("/api/rent-payments/daily?date={$date}")
            ->assertOk()
            ->assertJsonPath('data.summary.paid_count', 1)
            ->assertJsonPath('data.summary.pending_count', 4)
            ->assertJsonPath('data.summary.collected_total', '108.00')
            ->assertJsonPath('data.summary.pending_total', '350.00');

        // Actualizar a pendiente limpia paid_at
        $paymentId = $paymentResponse->json('data.id');
        $this->patchJson("/api/rent-payments/{$paymentId}", [
            'status' => 'pendiente',
        ])->assertOk()
            ->assertJsonPath('data.status', 'pendiente')
            ->assertJsonPath('data.paid_at', null);
    }

    public function test_public_showcase_endpoint_returns_active_services_and_barbers(): void
    {
        $response = $this->getJson('/api/public/showcase')->assertOk();

        $response->assertJsonCount(11, 'data.services')
            ->assertJsonCount(6, 'data.barbers')
            ->assertJsonStructure([
                'data' => [
                    'services' => [['id', 'name', 'duration_minutes', 'price']],
                    'barbers' => [['id', 'name', 'phone', 'photo_url', 'schedules']],
                    'upcoming_holidays' => [['id', 'month', 'day', 'date', 'reason']],
                ],
            ]);
    }
}
