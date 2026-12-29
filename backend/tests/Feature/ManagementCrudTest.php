<?php

namespace Tests\Feature;

use App\Models\Appointment;
use App\Models\Barber;
use App\Models\Holiday;
use App\Models\Service;
use App\Models\User;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ManagementCrudTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(DatabaseSeeder::class);
    }

    public function test_admin_can_crud_services_and_recurring_holidays(): void
    {
        $admin = User::where('role', User::ROLE_ADMIN)->firstOrFail();
        Sanctum::actingAs($admin);

        // Services CRUD + subida y reemplazo de imagen
        Storage::fake('public');
        $service = $this->postJson('/api/services', [
            'name' => 'Afeitado Clásico',
            'duration_minutes' => 35,
            'price' => 180.50,
            'photo' => UploadedFile::fake()->image('afeitado.jpg'),
        ])->assertCreated()
            ->assertJsonPath('data.name', 'Afeitado Clásico')
            ->assertJsonPath('data.duration_minutes', 35);

        $this->assertNotNull($service->json('data.photo_path'));
        $this->assertNotNull($service->json('data.photo_url'));

        $serviceId = $service->json('data.id');

        $updatedService = $this->patchJson("/api/services/{$serviceId}", [
            'duration_minutes' => 45,
            'price' => 210.00,
            'photo' => UploadedFile::fake()->image('afeitado2.jpg'),
        ])->assertOk()
            ->assertJsonPath('data.duration_minutes', 45);

        $this->assertNotSame($service->json('data.photo_path'), $updatedService->json('data.photo_path'));

        $this->deleteJson("/api/services/{$serviceId}")->assertOk();

        // Recurring Holidays CRUD (día y mes)
        $holiday = $this->postJson('/api/holidays', [
            'month' => 9,
            'day' => 16,
            'reason' => 'Día de la Independencia',
        ])->assertCreated()
            ->assertJsonPath('data.month', 9)
            ->assertJsonPath('data.day', 16)
            ->assertJsonPath('data.month_day', '09-16');

        // Rechaza duplicado mismo día/mes
        $this->postJson('/api/holidays', [
            'month' => 9,
            'day' => 16,
            'reason' => 'Duplicado',
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['day']);

        $holidayId = $holiday->json('data.id');

        $this->patchJson("/api/holidays/{$holidayId}", [
            'reason' => 'Independencia de México',
        ])->assertOk()
            ->assertJsonPath('data.reason', 'Independencia de México');

        $this->deleteJson("/api/holidays/{$holidayId}")->assertOk();
    }

    public function test_admin_can_create_barber_with_default_10_to_20_schedule_and_update(): void
    {
        $admin = User::where('role', User::ROLE_ADMIN)->firstOrFail();
        Sanctum::actingAs($admin);

        $barberResponse = $this->postJson('/api/barbers', [
            'name' => 'Andrés Torres',
            'phone' => '5577778888',
            'daily_rent_amount' => 350,
            'pays_rent' => true,
            'create_account' => true,
            'email' => 'andres@misterbarber.com',
            'password' => 'secret123',
        ])->assertCreated()
            ->assertJsonPath('data.name', 'Andrés Torres')
            ->assertJsonPath('data.pays_rent', true)
            ->assertJsonPath('data.user.role', User::ROLE_BARBERO)
            ->assertJsonCount(7, 'data.schedules');

        $barberId = $barberResponse->json('data.id');

        // Horario default de lunes debe ser 10:00 a 20:00
        $this->assertDatabaseHas('barber_schedules', [
            'barber_id' => $barberId,
            'day_of_week' => 1,
            'start_time' => '10:00:00',
            'end_time' => '20:00:00',
            'is_working_day' => true,
        ]);

        // Actualizar horario del lunes a 10:00 - 18:00 y marcar sábado como descanso
        $this->putJson("/api/barbers/{$barberId}/schedules", [
            'schedules' => [
                [
                    'day_of_week' => 1,
                    'is_working_day' => true,
                    'start_time' => '10:00',
                    'end_time' => '18:00',
                ],
                [
                    'day_of_week' => 6,
                    'is_working_day' => false,
                ],
            ],
        ])->assertOk();

        $this->assertDatabaseHas('barber_schedules', [
            'barber_id' => $barberId,
            'day_of_week' => 1,
            'start_time' => '10:00:00',
            'end_time' => '18:00:00',
            'is_working_day' => true,
        ]);

        $this->assertDatabaseHas('barber_schedules', [
            'barber_id' => $barberId,
            'day_of_week' => 6,
            'is_working_day' => false,
        ]);
    }

    public function test_clients_loyalty_coupon_filters_and_pagination(): void
    {
        $admin = User::where('role', User::ROLE_ADMIN)->firstOrFail();
        Sanctum::actingAs($admin);

        $barber = Barber::where('name', 'Chino')->firstOrFail();
        $corte = Service::where('name', 'Corte')->firstOrFail();

        // Crear 12 clientes adicionales para probar paginación de 10
        $loyalClient = User::factory()->cliente()->create(['name' => 'Cliente Fiel', 'phone' => '6369990001']);
        $inactiveClient = User::factory()->cliente()->create(['name' => 'Cliente Inactivo', 'phone' => '6369990002']);
        for ($i = 3; $i <= 12; $i++) {
            User::factory()->cliente()->create([
                'name' => sprintf('Cliente Extra %02d', $i),
                'phone' => sprintf('636999%04d', $i),
            ]);
        }

        // 5 citas completadas en los últimos 20 días -> desbloquea cupón (> 4 citas)
        for ($d = 1; $d <= 5; $d++) {
            Appointment::create([
                'client_id' => $loyalClient->id,
                'barber_id' => $barber->id,
                'service_id' => $corte->id,
                'date' => now()->subDays($d * 2)->toDateString(),
                'start_time' => '11:00:00',
                'end_time' => '11:30:00',
                'status' => Appointment::STATUS_COMPLETADA,
            ]);
        }

        // 1 cita completada hace 45 días -> inactivo (+1 mes sin corte)
        Appointment::create([
            'client_id' => $inactiveClient->id,
            'barber_id' => $barber->id,
            'service_id' => $corte->id,
            'date' => now()->subDays(45)->toDateString(),
            'start_time' => '12:00:00',
            'end_time' => '12:30:00',
            'status' => Appointment::STATUS_COMPLETADA,
        ]);

        // Paginación de 6
        $this->getJson('/api/clients?per_page=6&page=1')
            ->assertOk()
            ->assertJsonCount(6, 'data')
            ->assertJsonPath('meta.per_page', 6)
            ->assertJsonPath('meta.total', 13)
            ->assertJsonPath('meta.last_page', 3)
            ->assertJsonPath('counts.loyalty', 1)
            ->assertJsonPath('counts.inactive', 1);

        // Filtro cupón de fidelidad
        $this->getJson('/api/clients?filter=loyalty')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $loyalClient->id)
            ->assertJsonPath('data.0.has_loyalty_coupon', true);

        // Filtro +1 mes sin corte
        $this->getJson('/api/clients?filter=inactive')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $inactiveClient->id)
            ->assertJsonPath('data.0.is_inactive', true);

        // Aplicar descuento de fidelidad en su siguiente cita canjea el cupón
        $nextWorkingDay = now()->addDay();
        while ($nextWorkingDay->isThursday() || Holiday::findForDate($nextWorkingDay) !== null) {
            $nextWorkingDay->addDay();
        }

        $this->postJson('/api/appointments', [
            'client_id' => $loyalClient->id,
            'barber_id' => $barber->id,
            'service_id' => $corte->id,
            'date' => $nextWorkingDay->toDateString(),
            'start_time' => '13:00',
            'discount_applied' => true,
            'discount_amount' => 50,
            'discount_reason' => 'Descuento fidelidad',
        ])->assertCreated()
            ->assertJsonPath('data.discount_applied', true)
            ->assertJsonPath('data.discount_amount', '50.00');

        // Ya no tiene el cupón disponible hasta acumular otro ciclo
        $this->getJson('/api/clients?filter=loyalty')
            ->assertOk()
            ->assertJsonCount(0, 'data');
    }

    public function test_prevents_deleting_barber_service_or_client_with_appointments(): void
    {
        $admin = User::where('role', User::ROLE_ADMIN)->firstOrFail();
        Sanctum::actingAs($admin);

        $client = $this->postJson('/api/clients', [
            'name' => 'Cliente Protegido',
            'phone' => '5588889999',
        ])->assertCreated()->json('data.id');

        $barber = Barber::where('name', 'Angélica')->firstOrFail();
        $service = Service::where('name', 'Corte')->firstOrFail();

        $this->postJson('/api/appointments', [
            'client_id' => $client,
            'barber_id' => $barber->id,
            'service_id' => $service->id,
            'date' => '2027-01-04',
            'start_time' => '11:00',
        ])->assertCreated();

        $this->deleteJson("/api/clients/{$client}")->assertStatus(409);
        $this->deleteJson("/api/barbers/{$barber->id}")->assertStatus(409);
        $this->deleteJson("/api/services/{$service->id}")->assertStatus(409);
    }

    public function test_daily_morning_notifications_dispatch_and_barber_inbox(): void
    {
        $admin = User::where('role', User::ROLE_ADMIN)->firstOrFail();
        $chino = Barber::where('name', 'Chino')->firstOrFail();
        $corte = Service::where('name', 'Corte')->firstOrFail();

        $todayClient = User::factory()->cliente()->create(['name' => 'Cliente Hoy', 'phone' => '6365550001']);
        $inactiveClient = User::factory()->cliente()->create(['name' => 'Cliente Ausente', 'phone' => '6365550002']);

        // Cita hoy para Chino
        $today = now()->toDateString();
        Appointment::create([
            'client_id' => $todayClient->id,
            'barber_id' => $chino->id,
            'service_id' => $corte->id,
            'date' => $today,
            'start_time' => '11:00:00',
            'end_time' => '11:30:00',
            'status' => Appointment::STATUS_CONFIRMADA,
        ]);

        // Última cita completada hace 45 días con Chino -> debe generar invitación para reconectar
        Appointment::create([
            'client_id' => $inactiveClient->id,
            'barber_id' => $chino->id,
            'service_id' => $corte->id,
            'date' => now()->subDays(45)->toDateString(),
            'start_time' => '12:00:00',
            'end_time' => '12:30:00',
            'status' => Appointment::STATUS_COMPLETADA,
        ]);

        // Ejecutar endpoint matutino como admin
        Sanctum::actingAs($admin);
        $this->postJson('/api/notifications/dispatch-daily', ['date' => $today])
            ->assertOk()
            ->assertJsonPath('data.date', $today);

        // Barbero consulta su bandeja y recibe resumen del día + cliente inactivo con enlace WhatsApp
        Sanctum::actingAs($chino->user);
        $inbox = $this->getJson('/api/notifications')->assertOk();
        $types = collect($inbox->json('data'))->pluck('type')->all();

        $this->assertContains('daily_agenda', $types);
        $this->assertContains('inactive_client', $types);

        $inactiveNotif = collect($inbox->json('data'))->firstWhere('type', 'inactive_client');
        $this->assertNotNull($inactiveNotif['data']['whatsapp_url']);
        $this->assertGreaterThanOrEqual(2, $inbox->json('unread_count'));

        // Marcar todas como leídas
        $this->postJson('/api/notifications/read-all')
            ->assertOk()
            ->assertJsonPath('unread_count', 0);
    }

    public function test_completed_appointments_today_are_not_notified_and_stale_alerts_are_removed(): void
    {
        $this->travelTo(now()->setTime(11, 0, 0));

        $chino = Barber::where('name', 'Chino')->firstOrFail();
        $corte = Service::where('name', 'Corte')->firstOrFail();

        $clientCompleted = User::factory()->cliente()->create(['name' => 'Cliente Ya Atendido', 'phone' => '6365550091']);
        $clientPending = User::factory()->cliente()->create(['name' => 'Cliente Pendiente', 'phone' => '6365550092']);

        $today = now()->toDateString();
        $upcomingStart = '11:30:00';
        $upcomingEnd = '12:00:00';

        // 1. Si solo existe una cita de hoy YA completada, no debe generar daily_agenda ni upcoming_appointment
        Appointment::create([
            'client_id' => $clientCompleted->id,
            'barber_id' => $chino->id,
            'service_id' => $corte->id,
            'date' => $today,
            'start_time' => $upcomingStart,
            'end_time' => $upcomingEnd,
            'status' => Appointment::STATUS_COMPLETADA,
        ]);

        Sanctum::actingAs($chino->user);
        $inboxInitial = $this->getJson('/api/notifications')->assertOk();
        $typesInitial = collect($inboxInitial->json('data'))->pluck('type')->all();
        $this->assertNotContains('daily_agenda', $typesInitial);
        $this->assertNotContains('upcoming_appointment', $typesInitial);

        // 2. Crear cita confirmada próxima hoy -> debe generar daily_agenda y upcoming_appointment
        $activeAppt = Appointment::create([
            'client_id' => $clientPending->id,
            'barber_id' => $chino->id,
            'service_id' => $corte->id,
            'date' => $today,
            'start_time' => $upcomingStart,
            'end_time' => $upcomingEnd,
            'status' => Appointment::STATUS_CONFIRMADA,
        ]);

        $inboxWithActive = $this->getJson('/api/notifications')->assertOk();
        $typesWithActive = collect($inboxWithActive->json('data'))->pluck('type')->all();
        $this->assertContains('daily_agenda', $typesWithActive);
        $this->assertContains('upcoming_appointment', $typesWithActive);

        // 3. Marcar la cita como completada -> debe eliminar tanto upcoming_appointment como daily_agenda
        $this->patchJson("/api/appointments/{$activeAppt->id}", [
            'status' => Appointment::STATUS_COMPLETADA,
        ])->assertOk();

        $inboxAfterComplete = $this->getJson('/api/notifications')->assertOk();
        $typesAfterComplete = collect($inboxAfterComplete->json('data'))->pluck('type')->all();
        $this->assertNotContains('daily_agenda', $typesAfterComplete);
        $this->assertNotContains('upcoming_appointment', $typesAfterComplete);
    }

    public function test_admin_with_barber_profile_only_gets_own_appointment_notifications_while_receptionist_gets_all(): void
    {
        $this->travelTo(now()->setTime(11, 0, 0));

        $angelicaAdmin = User::where('role', User::ROLE_ADMIN)->firstOrFail();
        $receptionist = User::where('role', User::ROLE_RECEPCIONISTA)->firstOrFail();
        $chino = Barber::where('name', 'Chino')->firstOrFail();
        $corte = Service::where('name', 'Corte')->firstOrFail();
        $clientChino = User::factory()->cliente()->create(['name' => 'Cliente De Chino Hoy', 'phone' => '6365550199']);

        $today = now()->toDateString();

        // Crear una cita confirmada hoy SOLO para Chino (no para Angélica)
        Appointment::create([
            'client_id' => $clientChino->id,
            'barber_id' => $chino->id,
            'service_id' => $corte->id,
            'date' => $today,
            'start_time' => '11:30:00',
            'end_time' => '12:00:00',
            'status' => Appointment::STATUS_CONFIRMADA,
        ]);

        // Angélica NO debe recibir notificaciones de las citas de Chino
        Sanctum::actingAs($angelicaAdmin);
        $angelicaInbox = $this->getJson('/api/notifications')->assertOk();
        $angelicaTypes = collect($angelicaInbox->json('data'))->pluck('type')->all();
        $this->assertNotContains('daily_agenda', $angelicaTypes);
        $this->assertNotContains('upcoming_appointment', $angelicaTypes);

        // La recepcionista SÍ recibe el resumen general y la alerta de la cita de Chino
        Sanctum::actingAs($receptionist);
        $receptionInbox = $this->getJson('/api/notifications')->assertOk();
        $receptionTypes = collect($receptionInbox->json('data'))->pluck('type')->all();
        $this->assertContains('daily_agenda', $receptionTypes);
        $this->assertContains('upcoming_appointment', $receptionTypes);
    }

    public function test_pending_and_cancelled_appointments_are_excluded_from_revenue_and_rent(): void
    {
        $admin = User::where('role', User::ROLE_ADMIN)->firstOrFail();
        $chino = Barber::where('name', 'Chino')->firstOrFail();
        $corte = Service::where('name', 'Corte')->firstOrFail(); // $180
        $clientA = User::factory()->cliente()->create(['name' => 'Cliente Confirmado', 'phone' => '6365550201']);
        $clientB = User::factory()->cliente()->create(['name' => 'Cliente Pendiente', 'phone' => '6365550202']);
        $clientC = User::factory()->cliente()->create(['name' => 'Cliente Cancelado', 'phone' => '6365550203']);

        $date = '2027-01-04'; // Lunes

        // 1 cita confirmada ($180) -> SÍ cuenta para ingresos y renta (30% = $54)
        $a1 = Appointment::create([
            'client_id' => $clientA->id,
            'barber_id' => $chino->id,
            'service_id' => $corte->id,
            'date' => $date,
            'start_time' => '10:00:00',
            'end_time' => '10:30:00',
            'status' => Appointment::STATUS_CONFIRMADA,
        ]);
        $a1->services()->sync([$corte->id => ['duration_minutes' => 30, 'price' => 180.00]]);

        // 1 cita pendiente ($180) -> NO debe contar para ingresos ni renta
        $a2 = Appointment::create([
            'client_id' => $clientB->id,
            'barber_id' => $chino->id,
            'service_id' => $corte->id,
            'date' => $date,
            'start_time' => '11:00:00',
            'end_time' => '11:30:00',
            'status' => Appointment::STATUS_PENDIENTE,
        ]);
        $a2->services()->sync([$corte->id => ['duration_minutes' => 30, 'price' => 180.00]]);

        // 1 cita cancelada ($180) -> NO debe contar para ingresos ni renta
        $a3 = Appointment::create([
            'client_id' => $clientC->id,
            'barber_id' => $chino->id,
            'service_id' => $corte->id,
            'date' => $date,
            'start_time' => '12:00:00',
            'end_time' => '12:30:00',
            'status' => Appointment::STATUS_CANCELADA,
        ]);
        $a3->services()->sync([$corte->id => ['duration_minutes' => 30, 'price' => 180.00]]);

        Sanctum::actingAs($admin);

        // Control de rentas solo toma en cuenta la cita confirmada ($180 -> renta $54.00)
        $rentRes = $this->getJson("/api/rent-payments/daily?date={$date}")->assertOk();
        $chinoRentRow = collect($rentRes->json('data.records'))->firstWhere('barber_id', $chino->id);
        $this->assertSame('180.00', $chinoRentRow['daily_revenue']);
        $this->assertSame('54.00', $chinoRentRow['calculated_rent']);
        $this->assertSame(1, $chinoRentRow['appointments_count']);

        // Estadísticas del barbero también excluyen pendientes y canceladas de ingresos
        $statsRes = $this->getJson("/api/barber-stats?date={$date}&month=2027-01&barber_id={$chino->id}")
            ->assertOk()
            ->assertJsonPath('data.daily.daily_revenue', '180.00')
            ->assertJsonPath('data.daily.appointments_count', 1)
            ->assertJsonPath('data.monthly.revenue', '180.00');
        $this->assertNotNull($statsRes->json('data.daily'));
    }

    public function test_cancelled_client_without_reschedule_triggers_client_alert_and_barber_notification(): void
    {
        $chino = Barber::where('name', 'Chino')->firstOrFail();
        $corte = Service::where('name', 'Corte')->firstOrFail();
        $cancelledClient = User::factory()->cliente()->create([
            'name' => 'Cliente Canceló Sin Reagendar',
            'phone' => '6365550333',
        ]);

        // Cliente solo tiene una cita cancelada (0 citas completadas)
        Appointment::create([
            'client_id' => $cancelledClient->id,
            'barber_id' => $chino->id,
            'service_id' => $corte->id,
            'date' => now()->subDays(5)->toDateString(),
            'start_time' => '11:00:00',
            'end_time' => '11:30:00',
            'status' => Appointment::STATUS_CANCELADA,
        ]);

        Sanctum::actingAs($chino->user);

        // Aparece en /api/clients con bandera de cancelación sin reagendar y en filtros cancelled/followup
        $this->getJson('/api/clients?filter=cancelled')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $cancelledClient->id)
            ->assertJsonPath('data.0.has_unrescheduled_cancellation', true)
            ->assertJsonPath('data.0.needs_follow_up', true)
            ->assertJsonPath('counts.cancelled', 1)
            ->assertJsonPath('counts.followup', 1);

        // También genera notificación para su barbero con enlace de WhatsApp
        $inbox = $this->getJson('/api/notifications')->assertOk();
        $followUpNotif = collect($inbox->json('data'))->first(
            fn (array $n) => ($n['data']['reason'] ?? null) === 'cancelled_no_reschedule'
                && (int) ($n['data']['client_id'] ?? 0) === $cancelledClient->id
        );
        $this->assertNotNull($followUpNotif);
        $this->assertNotNull($followUpNotif['data']['whatsapp_url']);

        // Al reagendar una cita futura activa, desaparece la alerta en clientes y la notificación
        $nextWorkingDay = now()->addDay();
        while ($nextWorkingDay->isThursday() || Holiday::findForDate($nextWorkingDay) !== null) {
            $nextWorkingDay->addDay();
        }

        $this->postJson('/api/appointments', [
            'client_id' => $cancelledClient->id,
            'barber_id' => $chino->id,
            'service_id' => $corte->id,
            'date' => $nextWorkingDay->toDateString(),
            'start_time' => '12:00',
        ])->assertCreated();

        $this->getJson('/api/clients?filter=cancelled')
            ->assertOk()
            ->assertJsonCount(0, 'data')
            ->assertJsonPath('counts.cancelled', 0);

        $inboxAfterRebook = $this->getJson('/api/notifications')->assertOk();
        $stillNotified = collect($inboxAfterRebook->json('data'))->first(
            fn (array $n) => ($n['data']['reason'] ?? null) === 'cancelled_no_reschedule'
                && (int) ($n['data']['client_id'] ?? 0) === $cancelledClient->id
        );
        $this->assertNull($stillNotified);
    }

    public function test_barber_only_sees_own_clients_and_duplicate_client_shows_clear_error(): void
    {
        $chino = Barber::where('name', 'Chino')->firstOrFail();
        $angelica = Barber::where('name', 'Angélica')->firstOrFail();
        $corte = Service::where('name', 'Corte')->firstOrFail();

        $clientChino = User::factory()->cliente()->create(['name' => 'Cliente de Chino', 'phone' => '6361001001']);
        $clientAngelica = User::factory()->cliente()->create(['name' => 'Cliente de Angélica', 'phone' => '6361001002']);

        Appointment::create([
            'client_id' => $clientChino->id,
            'barber_id' => $chino->id,
            'service_id' => $corte->id,
            'date' => '2027-01-04',
            'start_time' => '11:00:00',
            'end_time' => '11:30:00',
            'status' => Appointment::STATUS_CONFIRMADA,
        ]);

        Appointment::create([
            'client_id' => $clientAngelica->id,
            'barber_id' => $angelica->id,
            'service_id' => $corte->id,
            'date' => '2027-01-04',
            'start_time' => '12:00:00',
            'end_time' => '12:30:00',
            'status' => Appointment::STATUS_CONFIRMADA,
        ]);

        Sanctum::actingAs($chino->user);

        // Chino solo ve a su propio cliente
        $list = $this->getJson('/api/clients')->assertOk();
        $ids = collect($list->json('data'))->pluck('id')->all();
        $this->assertContains($clientChino->id, $ids);
        $this->assertNotContains($clientAngelica->id, $ids);

        // No puede ver el detalle del cliente de Angélica
        $this->getJson("/api/clients/{$clientAngelica->id}")->assertForbidden();

        // Intentar registrar cliente con teléfono duplicado devuelve mensaje claro en español
        $duplicate = $this->postJson('/api/clients', [
            'name' => 'Duplicado',
            'phone' => '6361001002',
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['phone']);

        $this->assertStringContainsString('Este cliente ya existe', (string) $duplicate->json('errors.phone.0'));
    }

    public function test_user_can_update_profile_settings_and_login_with_phone_or_email(): void
    {
        $chino = Barber::where('name', 'Chino')->firstOrFail();
        Sanctum::actingAs($chino->user);

        // Actualizar teléfono y correo
        $this->patchJson('/api/profile', [
            'name' => 'Chino Barber',
            'phone' => '6368889900',
            'email' => 'chino.nuevo@misterbarber.com',
        ])->assertOk()
            ->assertJsonPath('user.phone', '6368889900')
            ->assertJsonPath('user.email', 'chino.nuevo@misterbarber.com');

        // Debe sincronizarse el teléfono en tabla barbers
        $this->assertDatabaseHas('barbers', [
            'id' => $chino->id,
            'phone' => '6368889900',
        ]);

        // Cambiar contraseña
        $this->putJson('/api/profile/password', [
            'current_password' => 'password',
            'password' => 'nuevaClave123',
            'password_confirmation' => 'nuevaClave123',
        ])->assertOk();

        // Login con el nuevo teléfono (incluso con espacios) y nueva contraseña
        $this->postJson('/api/auth/login', [
            'login' => '636 888 9900',
            'password' => 'nuevaClave123',
        ])->assertOk()
            ->assertJsonPath('user.id', $chino->user->id);

        // Login con el nuevo correo
        $this->postJson('/api/auth/login', [
            'login' => 'chino.nuevo@misterbarber.com',
            'password' => 'nuevaClave123',
        ])->assertOk()
            ->assertJsonPath('user.id', $chino->user->id);
    }

    public function test_barber_can_view_own_daily_monthly_stats_and_free_hours(): void
    {
        $chino = Barber::where('name', 'Chino')->firstOrFail();
        $corte = Service::where('name', 'Corte')->firstOrFail(); // 30 min, $180
        $client = User::factory()->cliente()->create(['name' => 'Cliente Stats', 'phone' => '6362003004']);

        $appt = Appointment::create([
            'client_id' => $client->id,
            'barber_id' => $chino->id,
            'service_id' => $corte->id,
            'date' => '2027-01-04', // Lunes (10:00 - 20:00 = 10h)
            'start_time' => '11:00:00',
            'end_time' => '11:30:00',
            'status' => Appointment::STATUS_COMPLETADA,
        ]);
        $appt->services()->sync([$corte->id => ['duration_minutes' => 30, 'price' => 180.00]]);

        Sanctum::actingAs($chino->user);

        $stats = $this->getJson('/api/barber-stats?date=2027-01-04&month=2027-01')
            ->assertOk()
            ->assertJsonPath('data.barber.id', $chino->id)
            ->assertJsonPath('data.daily.daily_revenue', '180.00')
            ->assertJsonPath('data.daily.working_hours', 10)
            ->assertJsonPath('data.daily.booked_hours', 0.5)
            ->assertJsonPath('data.daily.free_hours', 9.5)
            ->assertJsonPath('data.monthly.revenue', '180.00')
            ->assertJsonCount(7, 'data.upcoming_days');

        $this->assertNotEmpty($stats->json('data.daily.free_ranges'));
        $this->assertNotEmpty($stats->json('data.daily.free_slots'));
    }

    public function test_december_appointments_seeder_imports_and_is_idempotent(): void
    {
        $this->seed(\Database\Seeders\DecemberAppointmentsSeeder::class);
        $firstCount = Appointment::count();
        $this->assertGreaterThan(800, $firstCount);

        // El catálogo de clientes NO debe incluir el registro oculto de walk-in ni teléfonos falsos
        $admin = User::where('role', User::ROLE_ADMIN)->firstOrFail();
        Sanctum::actingAs($admin);
        $clientsResponse = $this->getJson('/api/clients')->assertOk();
        $phones = collect($clientsResponse->json('data'))->pluck('phone')->all();
        $this->assertNotContains(\Database\Seeders\DecemberAppointmentsSeeder::WALKIN_PHONE, $phones);
        $this->assertLessThan(65, count($phones));

        // Volver a ejecutar el seeder no debe duplicar citas
        $this->seed(\Database\Seeders\DecemberAppointmentsSeeder::class);
        $this->assertSame($firstCount, Appointment::count());
    }
}
