<?php

namespace Tests\Feature;

use App\Models\Appointment;
use App\Models\Barber;
use App\Models\Service;
use App\Models\User;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class AppointmentBusinessRulesTest extends TestCase
{
    use RefreshDatabase;

    private User $recepcionista;
    private Barber $angelica;
    private Barber $chino;
    private Barber $coby;
    private Service $corte;
    private Service $barba;
    private Service $vip;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(DatabaseSeeder::class);

        $this->recepcionista = User::where('role', User::ROLE_RECEPCIONISTA)->firstOrFail();
        $this->angelica = Barber::where('name', 'Angélica')->firstOrFail();
        $this->chino = Barber::where('name', 'Chino')->firstOrFail();
        $this->coby = Barber::where('name', 'Coby')->firstOrFail();
        $this->corte = Service::where('name', 'Corte')->firstOrFail(); // 30 min, $180
        $this->barba = Service::where('name', 'Barba')->firstOrFail(); // 30 min, $150
        $this->vip = Service::where('name', 'VIP')->firstOrFail(); // 90 min, $500
    }

    public function test_quick_create_client_and_auto_calculate_end_time(): void
    {
        Sanctum::actingAs($this->recepcionista);

        // 2027-01-04 es Lunes (Angélica labora 10:00 - 20:00)
        $response = $this->postJson('/api/appointments', [
            'client' => [
                'name' => 'Juan Pérez',
                'phone' => '5512345678',
            ],
            'barber_id' => $this->angelica->id,
            'service_id' => $this->corte->id, // 30 min
            'date' => '2027-01-04',
            'start_time' => '10:00',
        ]);

        $response->assertCreated()
            ->assertJsonPath('data.start_time', '10:00:00')
            ->assertJsonPath('data.end_time', '10:30:00')
            ->assertJsonPath('data.status', 'confirmada')
            ->assertJsonPath('data.client.name', 'Juan Pérez')
            ->assertJsonPath('data.client.phone', '5512345678')
            ->assertJsonPath('data.created_by', $this->recepcionista->id);

        $this->assertDatabaseHas('users', [
            'name' => 'Juan Pérez',
            'phone' => '5512345678',
            'role' => User::ROLE_CLIENTE,
        ]);

        // Reutiliza el mismo cliente si vuelve a agendar con el mismo teléfono
        $second = $this->postJson('/api/appointments', [
            'client' => [
                'name' => 'Juan Pérez',
                'phone' => '5512345678',
            ],
            'barber_id' => $this->angelica->id,
            'service_id' => $this->barba->id, // 30 min
            'date' => '2027-01-04',
            'start_time' => '10:30', // Contigua exacta
        ]);

        $second->assertCreated()
            ->assertJsonPath('data.client_id', $response->json('data.client_id'))
            ->assertJsonPath('data.start_time', '10:30:00')
            ->assertJsonPath('data.end_time', '11:00:00');
    }

    public function test_rejects_appointment_when_client_data_is_incomplete(): void
    {
        Sanctum::actingAs($this->recepcionista);

        $this->postJson('/api/appointments', [
            'client' => [
                'name' => 'Sin Teléfono',
            ],
            'barber_id' => $this->angelica->id,
            'service_id' => $this->corte->id,
            'date' => '2027-01-04',
            'start_time' => '10:00',
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['client.phone']);

        $this->postJson('/api/appointments', [
            'client' => [
                'phone' => '5598765432',
            ],
            'barber_id' => $this->angelica->id,
            'service_id' => $this->corte->id,
            'date' => '2027-01-04',
            'start_time' => '10:00',
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['client.name']);
    }

    public function test_rejects_appointment_on_recurring_holiday_in_any_year(): void
    {
        Sanctum::actingAs($this->recepcionista);

        // 1 de enero (Año Nuevo) aplica para cualquier año
        $this->postJson('/api/appointments', [
            'client' => ['name' => 'Pedro López', 'phone' => '5522223333'],
            'barber_id' => $this->angelica->id,
            'service_id' => $this->corte->id,
            'date' => '2027-01-01',
            'start_time' => '10:00',
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['date']);

        // 25 de diciembre (Navidad) también bloqueado en 2031 sin volverlo a capturar
        $this->postJson('/api/appointments', [
            'client' => ['name' => 'Pedro López', 'phone' => '5522223333'],
            'barber_id' => $this->angelica->id,
            'service_id' => $this->corte->id,
            'date' => '2031-12-25',
            'start_time' => '11:00',
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['date']);
    }

    public function test_rejects_appointment_on_non_working_day_or_outside_working_hours(): void
    {
        Sanctum::actingAs($this->recepcionista);

        // 2027-01-03 es Domingo (Coby descansa domingo)
        $this->postJson('/api/appointments', [
            'client' => ['name' => 'Luis Gómez', 'phone' => '5533334444'],
            'barber_id' => $this->coby->id,
            'service_id' => $this->corte->id,
            'date' => '2027-01-03',
            'start_time' => '11:00',
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['date']);

        // Antes de hora de entrada (10:00)
        $this->postJson('/api/appointments', [
            'client' => ['name' => 'Luis Gómez', 'phone' => '5533334444'],
            'barber_id' => $this->angelica->id,
            'service_id' => $this->corte->id,
            'date' => '2027-01-04',
            'start_time' => '09:30',
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['start_time']);

        // VIP (90 min) empezando a las 19:00 excede la salida de las 20:00
        $this->postJson('/api/appointments', [
            'client' => ['name' => 'Luis Gómez', 'phone' => '5533334444'],
            'barber_id' => $this->angelica->id,
            'service_id' => $this->vip->id,
            'date' => '2027-01-04',
            'start_time' => '19:00',
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['start_time']);
    }

    public function test_prevents_overlapping_appointments_and_allows_after_cancellation(): void
    {
        Sanctum::actingAs($this->recepcionista);

        $client = User::factory()->cliente()->create([
            'name' => 'Mario Ruiz',
            'phone' => '5544445555',
        ]);

        // Cita base: 11:00 - 12:00 (Corte y Barba 60 min) el Martes 2027-01-05
        $corteYBarba = Service::where('name', 'Corte y Barba')->firstOrFail();

        $created = $this->postJson('/api/appointments', [
            'client_id' => $client->id,
            'barber_id' => $this->angelica->id,
            'service_id' => $corteYBarba->id,
            'date' => '2027-01-05',
            'start_time' => '11:00',
        ])->assertCreated();

        $appointmentId = $created->json('data.id');

        // Empalme parcial iniciando dentro (11:30 - 12:00)
        $this->postJson('/api/appointments', [
            'client_id' => $client->id,
            'barber_id' => $this->angelica->id,
            'service_id' => $this->barba->id,
            'date' => '2027-01-05',
            'start_time' => '11:30',
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['start_time']);

        // Empalme parcial terminando dentro (10:45 - 11:15)
        $this->postJson('/api/appointments', [
            'client_id' => $client->id,
            'barber_id' => $this->angelica->id,
            'service_id' => $this->corte->id,
            'date' => '2027-01-05',
            'start_time' => '10:45',
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['start_time']);

        // Empalme envolvente (10:45 - 12:15 VIP 90 min)
        $this->postJson('/api/appointments', [
            'client_id' => $client->id,
            'barber_id' => $this->angelica->id,
            'service_id' => $this->vip->id,
            'date' => '2027-01-05',
            'start_time' => '10:45',
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['start_time']);

        // Mismo horario con OTRO barbero sí está permitido
        $this->postJson('/api/appointments', [
            'client_id' => $client->id,
            'barber_id' => $this->chino->id,
            'service_id' => $corteYBarba->id,
            'date' => '2027-01-05',
            'start_time' => '11:00',
        ])->assertCreated();

        // Actualizar la misma cita a las 11:15 (no debe colisionar consigo misma)
        $this->patchJson("/api/appointments/{$appointmentId}", [
            'start_time' => '11:15',
        ])->assertOk()
            ->assertJsonPath('data.start_time', '11:15:00')
            ->assertJsonPath('data.end_time', '12:15:00');

        // Cancelar libera el espacio
        $this->patchJson("/api/appointments/{$appointmentId}/cancel")
            ->assertOk()
            ->assertJsonPath('data.status', Appointment::STATUS_CANCELADA);

        // Ahora el horario 11:15 vuelve a estar disponible
        $this->postJson('/api/appointments', [
            'client_id' => $client->id,
            'barber_id' => $this->angelica->id,
            'service_id' => $corteYBarba->id,
            'date' => '2027-01-05',
            'start_time' => '11:15',
        ])->assertCreated();
    }

    public function test_barber_can_only_manage_own_appointments(): void
    {
        $chinoUser = $this->chino->user;
        $client = User::factory()->cliente()->create();

        // 2027-01-04 (Lunes) tanto Chino como Coby trabajan
        Sanctum::actingAs($this->recepcionista);
        $otherAppointment = $this->postJson('/api/appointments', [
            'client_id' => $client->id,
            'barber_id' => $this->coby->id,
            'service_id' => $this->corte->id,
            'date' => '2027-01-04',
            'start_time' => '12:00',
        ])->assertCreated()->json('data.id');

        // Ahora inicia sesión Chino (rol barbero)
        Sanctum::actingAs($chinoUser);

        // Puede agendar para sí mismo incluso sin mandar barber_id
        $own = $this->postJson('/api/appointments', [
            'client_id' => $client->id,
            'service_id' => $this->corte->id,
            'date' => '2027-01-04',
            'start_time' => '12:00',
        ])->assertCreated()
            ->assertJsonPath('data.barber_id', $this->chino->id);

        // Ahora puede agendar para otro barbero (Coby), pero SIN poder ver las citas de Coby
        $bookedForCoby = $this->postJson('/api/appointments', [
            'client_id' => $client->id,
            'barber_id' => $this->coby->id,
            'service_id' => $this->corte->id,
            'date' => '2027-01-04',
            'start_time' => '14:00',
        ])->assertCreated()
            ->assertJsonPath('data.barber_id', $this->coby->id);

        // Al consultar disponibilidad de Coby solo recibe horarios libres (occupied_slots ocultos)
        $cobyAvail = $this->getJson("/api/availability?barber_id={$this->coby->id}&date=2027-01-04&service_id={$this->corte->id}")
            ->assertOk()
            ->assertJsonCount(0, 'data.occupied_slots');
        $this->assertNotContains('12:00', collect($cobyAvail->json('data.slots'))->pluck('start_time')->all());
        $this->assertNotContains('14:00', collect($cobyAvail->json('data.slots'))->pluck('start_time')->all());

        // Listado solo incluye su propia cita (NO la de Coby ni la que agendó para Coby)
        $list = $this->getJson('/api/appointments?date=2027-01-04')->assertOk();
        $this->assertCount(1, $list->json('data'));
        $this->assertSame($own->json('data.id'), $list->json('data.0.id'));

        // No puede ver ni cancelar las citas de Coby
        $this->getJson("/api/appointments/{$otherAppointment}")->assertForbidden();
        $this->getJson('/api/appointments/'.$bookedForCoby->json('data.id'))->assertForbidden();
        $this->patchJson("/api/appointments/{$otherAppointment}/cancel")->assertForbidden();
    }

    public function test_multiple_services_per_appointment_sum_duration_and_price(): void
    {
        Sanctum::actingAs($this->recepcionista);

        $cejaCera = Service::where('name', 'Ceja cera')->firstOrFail(); // 15 min, $100

        // Corte (30 min, $180) + Ceja cera (15 min, $100) = 45 min, $280
        $created = $this->postJson('/api/appointments', [
            'client' => ['name' => 'Diego Combinado', 'phone' => '6367778899'],
            'barber_id' => $this->chino->id,
            'service_ids' => [$this->corte->id, $cejaCera->id],
            'date' => '2027-01-04',
            'start_time' => '10:00',
        ]);

        $created->assertCreated()
            ->assertJsonPath('data.start_time', '10:00:00')
            ->assertJsonPath('data.end_time', '10:45:00')
            ->assertJsonPath('data.total_duration_minutes', 45)
            ->assertJsonPath('data.total_price', '280.00')
            ->assertJsonPath('data.services_summary', 'Corte + Ceja cera')
            ->assertJsonCount(2, 'data.services');

        // Disponibilidad combinada debe bloquear 10:00..10:45 y permitir desde 10:45
        $avail = $this->getJson(
            "/api/availability?barber_id={$this->chino->id}&date=2027-01-04&service_ids={$this->corte->id},{$cejaCera->id}&step_minutes=15"
        )->assertOk()
            ->assertJsonPath('data.total_duration_minutes', 45);

        $starts = collect($avail->json('data.slots'))->pluck('start_time')->all();
        $this->assertNotContains('10:00', $starts);
        $this->assertNotContains('10:15', $starts);
        $this->assertNotContains('10:30', $starts);
        $this->assertContains('10:45', $starts);

        // Rentas del día toma el precio sumado ($280 -> 30% = $84.00)
        $admin = User::where('role', User::ROLE_ADMIN)->firstOrFail();
        Sanctum::actingAs($admin);

        $daily = $this->getJson('/api/rent-payments/daily?date=2027-01-04')->assertOk();
        $chinoRow = collect($daily->json('data.records'))->firstWhere('barber_id', $this->chino->id);
        $this->assertSame('280.00', $chinoRow['daily_revenue']);
        $this->assertSame('84.00', $chinoRow['calculated_rent']);
    }

    public function test_past_appointments_are_automatically_marked_as_completed(): void
    {
        $client = User::factory()->cliente()->create(['name' => 'Cliente Pasado', 'phone' => '6363334455']);

        $pastConfirmed = Appointment::create([
            'client_id' => $client->id,
            'barber_id' => $this->chino->id,
            'service_id' => $this->corte->id,
            'date' => now()->subDays(2)->toDateString(),
            'start_time' => '11:00:00',
            'end_time' => '11:30:00',
            'status' => Appointment::STATUS_CONFIRMADA,
        ]);

        $pastCancelled = Appointment::create([
            'client_id' => $client->id,
            'barber_id' => $this->chino->id,
            'service_id' => $this->corte->id,
            'date' => now()->subDays(2)->toDateString(),
            'start_time' => '12:00:00',
            'end_time' => '12:30:00',
            'status' => Appointment::STATUS_CANCELADA,
        ]);

        $futureConfirmed = Appointment::create([
            'client_id' => $client->id,
            'barber_id' => $this->chino->id,
            'service_id' => $this->corte->id,
            'date' => now()->addDays(2)->toDateString(),
            'start_time' => '11:00:00',
            'end_time' => '11:30:00',
            'status' => Appointment::STATUS_CONFIRMADA,
        ]);

        Sanctum::actingAs($this->recepcionista);
        $this->getJson('/api/appointments')->assertOk();

        $this->assertSame(Appointment::STATUS_COMPLETADA, $pastConfirmed->fresh()->status);
        $this->assertSame(Appointment::STATUS_CANCELADA, $pastCancelled->fresh()->status);
        $this->assertSame(Appointment::STATUS_CONFIRMADA, $futureConfirmed->fresh()->status);
    }
}
