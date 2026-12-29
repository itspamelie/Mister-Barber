<?php

namespace Tests\Feature;

use App\Models\Barber;
use App\Models\ElValleService;
use App\Models\Product;
use App\Models\User;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class InventoryAndElValleTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(DatabaseSeeder::class);
    }

    public function test_public_showcase_includes_seeded_products(): void
    {
        $res = $this->getJson('/api/public/showcase')->assertOk();
        $names = collect($res->json('data.products'))->pluck('name')->all();

        $this->assertContains('Gel', $names);
        $this->assertContains('Aceite para Barba', $names);
        $this->assertContains('Minoxidil', $names);
    }

    public function test_barber_and_receptionist_can_sell_products_generate_whatsapp_ticket_and_run_daily_cut(): void
    {
        $chino = Barber::where('name', 'Chino')->firstOrFail();
        $admin = User::where('role', User::ROLE_ADMIN)->firstOrFail();
        $gel = Product::where('name', 'Gel')->firstOrFail();
        $aceite = Product::where('name', 'Aceite para Barba')->firstOrFail();

        $initialGelStock = $gel->stock;
        $initialAceiteStock = $aceite->stock;

        // Barbero registra una venta de 2 Gel + 1 Aceite para Barba
        Sanctum::actingAs($chino->user);
        $saleRes = $this->postJson('/api/product-sales', [
            'items' => [
                ['product_id' => $gel->id, 'quantity' => 2],
                ['product_id' => $aceite->id, 'quantity' => 1],
            ],
            'payment_method' => 'efectivo',
            'customer_name' => 'Marco López',
            'customer_phone' => '6361234567',
        ])->assertCreated()
            ->assertJsonPath('data.display_customer_name', 'Marco López')
            ->assertJsonPath('data.total_amount', number_format($gel->price * 2 + $aceite->price, 2, '.', ''))
            ->assertJsonCount(2, 'data.items');

        $this->assertStringContainsString('https://wa.me/526361234567', (string) $saleRes->json('data.whatsapp_url'));
        $this->assertStringContainsString('TICKET DE COMPRA', (string) $saleRes->json('data.whatsapp_ticket_text'));

        // Stock se descontó correctamente
        $this->assertSame($initialGelStock - 2, $gel->fresh()->stock);
        $this->assertSame($initialAceiteStock - 1, $aceite->fresh()->stock);

        // No permite vender más del stock disponible
        $this->postJson('/api/product-sales', [
            'items' => [
                ['product_id' => $gel->id, 'quantity' => 999],
            ],
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['items']);

        // Ni barbero ni recepcionista pueden crear/editar productos, ajustar stock ni ver/guardar corte diario
        $recepcion = User::where('role', User::ROLE_RECEPCIONISTA)->firstOrFail();
        foreach ([$chino->user, $recepcion] as $staffUser) {
            Sanctum::actingAs($staffUser);
            $this->postJson('/api/products', ['name' => 'Cera', 'price' => 150, 'stock' => 5])->assertForbidden();
            $this->patchJson("/api/products/{$gel->id}", ['price' => 99])->assertForbidden();
            $this->postJson("/api/products/{$gel->id}/adjust-stock", ['type' => 'ajuste', 'quantity' => -1])->assertForbidden();
            $this->getJson('/api/inventory/daily-cut')->assertForbidden();
            $this->postJson('/api/inventory/daily-cut', ['notes' => 'Intento'])->assertForbidden();
            $this->getJson('/api/product-sales')->assertOk();
        }

        // Recepcionista SÍ puede registrar una venta
        Sanctum::actingAs($recepcion);
        $this->postJson('/api/product-sales', [
            'items' => [['product_id' => $gel->id, 'quantity' => 1]],
            'payment_method' => 'tarjeta',
        ])->assertCreated();

        // Admin puede subir imagen al producto y guardar corte diario
        Storage::fake('public');
        Sanctum::actingAs($admin);

        $updatedProduct = $this->patchJson("/api/products/{$gel->id}", [
            'price' => 135,
            'photo' => UploadedFile::fake()->image('gel.jpg'),
        ])->assertOk()
            ->assertJsonPath('data.price', '135.00');
        $this->assertNotNull($updatedProduct->json('data.photo_url'));

        // Corte diario muestra unidades vendidas e ingresos (2 ventas: 3 Gel + 1 Aceite = 4 unidades)
        $today = now()->toDateString();
        $cutGet = $this->getJson("/api/inventory/daily-cut?date={$today}")
            ->assertOk()
            ->assertJsonPath('data.summary.sales_count', 2)
            ->assertJsonPath('data.summary.total_units_sold', 4);

        $gelCutRow = collect($cutGet->json('data.products'))->firstWhere('product_id', $gel->id);
        $this->assertSame(3, $gelCutRow['units_sold']);

        // Guardar corte diario oficial
        $this->postJson('/api/inventory/daily-cut', [
            'date' => $today,
            'counted_stocks' => [
                ['product_id' => $gel->id, 'counted_stock' => $gel->fresh()->stock],
            ],
            'notes' => 'Corte verificado al cierre',
        ])->assertCreated()
            ->assertJsonPath('data.saved_cut.notes', 'Corte verificado al cierre');
    }

    public function test_el_valle_is_restricted_to_admin_and_saturdays_only(): void
    {
        $angelica = User::where('email', 'angelica@misterbarber.com')->firstOrFail();
        $recepcion = User::where('role', User::ROLE_RECEPCIONISTA)->firstOrFail();
        $chino = Barber::where('name', 'Chino')->firstOrFail();
        $corte = ElValleService::where('name', 'Corte')->firstOrFail();

        // Ni barbero ni recepcionista pueden acceder a Barber El Valle
        Sanctum::actingAs($chino->user);
        $this->getJson('/api/el-valle/dashboard')->assertForbidden();

        Sanctum::actingAs($recepcion);
        $this->getJson('/api/el-valle/dashboard')->assertForbidden();

        // Angélica SÍ tiene acceso
        Sanctum::actingAs($angelica);
        $this->getJson('/api/el-valle/dashboard')
            ->assertOk()
            ->assertJsonPath('data.business_name', 'Barber El Valle');

        // Rechaza agendar en lunes (2027-01-04 es lunes)
        $this->postJson('/api/el-valle/appointments', [
            'client' => ['name' => 'Cliente Valle', 'phone' => '6367770001'],
            'service_ids' => [$corte->id],
            'date' => '2027-01-04',
            'start_time' => '11:00',
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['date']);

        // Permite agendar en sábado (2027-01-09 es sábado)
        $satAppt = $this->postJson('/api/el-valle/appointments', [
            'client' => ['name' => 'Cliente Valle', 'phone' => '6367770001'],
            'service_ids' => [$corte->id],
            'date' => '2027-01-09',
            'start_time' => '11:00',
        ])->assertCreated()
            ->assertJsonPath('data.date', '2027-01-09')
            ->assertJsonPath('data.total_price', '180.00');

        // No debe mezclar el cliente de El Valle en los clientes de Mister Barber
        $mbClients = $this->getJson('/api/clients')->assertOk();
        $mbPhones = collect($mbClients->json('data'))->pluck('phone')->all();
        $this->assertNotContains('6367770001', $mbPhones);

        // El dashboard de El Valle calcula el ingreso de ese sábado
        $this->getJson('/api/el-valle/dashboard?date=2027-01-09&month=2027-01')
            ->assertOk()
            ->assertJsonPath('data.daily.daily_revenue', '180.00')
            ->assertJsonPath('data.monthly.revenue', '180.00')
            ->assertJsonPath('data.monthly.unique_clients_count', 1);

        // Evitar empalme en mismo horario del sábado
        $this->postJson('/api/el-valle/appointments', [
            'client_id' => $satAppt->json('data.client_id'),
            'service_ids' => [$corte->id],
            'date' => '2027-01-09',
            'start_time' => '11:15',
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['start_time']);

        // Historial del cliente de Barber El Valle
        $this->getJson('/api/el-valle/clients/'.$satAppt->json('data.client_id'))
            ->assertOk()
            ->assertJsonCount(1, 'data.appointments');
    }

    public function test_el_valle_notifications_are_sent_only_to_angelica_and_cleared_on_complete(): void
    {
        // Congelar tiempo en un sábado a las 10:00 AM (2027-01-09 es sábado)
        $this->travelTo(\Carbon\Carbon::parse('2027-01-09 10:00:00'));

        $angelica = User::where('email', 'angelica@misterbarber.com')->firstOrFail();
        $chino = Barber::where('name', 'Chino')->firstOrFail();
        $corte = ElValleService::where('name', 'Corte')->firstOrFail();

        Sanctum::actingAs($angelica);

        // Agendar cita hoy sábado a las 11:00 en Barber El Valle
        $apptRes = $this->postJson('/api/el-valle/appointments', [
            'client' => ['name' => 'Cliente Sábado Valle', 'phone' => '6367770099'],
            'service_ids' => [$corte->id],
            'date' => '2027-01-09',
            'start_time' => '11:00',
        ])->assertCreated();

        $apptId = $apptRes->json('data.id');

        // Angélica recibe tanto resumen diario como alerta de cita próxima de Barber El Valle
        $inbox = $this->getJson('/api/notifications')->assertOk();
        $elValleNotifs = collect($inbox->json('data'))->filter(
            fn (array $n) => ($n['data']['source'] ?? null) === 'el_valle'
        );
        $this->assertTrue($elValleNotifs->contains(fn (array $n) => $n['type'] === 'daily_agenda'));
        $this->assertTrue($elValleNotifs->contains(fn (array $n) => $n['type'] === 'upcoming_appointment'));

        // Otros barberos NO reciben notificaciones de Barber El Valle
        Sanctum::actingAs($chino->user);
        $chinoInbox = $this->getJson('/api/notifications')->assertOk();
        $chinoElValle = collect($chinoInbox->json('data'))->filter(
            fn (array $n) => ($n['data']['source'] ?? null) === 'el_valle'
        );
        $this->assertCount(0, $chinoElValle);

        // Al marcar la cita de El Valle como completada, desaparecen ambas alertas
        Sanctum::actingAs($angelica);
        $this->patchJson("/api/el-valle/appointments/{$apptId}", [
            'status' => 'completada',
        ])->assertOk();

        $inboxAfter = $this->getJson('/api/notifications')->assertOk();
        $elValleAfter = collect($inboxAfter->json('data'))->filter(
            fn (array $n) => ($n['data']['source'] ?? null) === 'el_valle'
                && in_array($n['type'], ['daily_agenda', 'upcoming_appointment'], true)
        );
        $this->assertCount(0, $elValleAfter);
    }
}
