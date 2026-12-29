<?php

namespace Database\Seeders;

use App\Http\Controllers\Api\RentPaymentController;
use App\Models\Appointment;
use App\Models\Barber;
use App\Models\BarberRentPayment;
use App\Models\Service;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

class DecemberAppointmentsSeeder extends Seeder
{
    public const WALKIN_PHONE = 'WALKIN-HISTORICO';

    public function run(): void
    {
        $jsonPath = database_path('seeders/data/december_2026_appointments.json');
        if (! is_file($jsonPath)) {
            return;
        }

        $payload = json_decode((string) file_get_contents($jsonPath), true);
        if (! is_array($payload)) {
            return;
        }

        $barbersByName = Barber::all()->keyBy('name');
        $servicesByName = Service::all()->keyBy('name');
        $adminId = User::where('role', User::ROLE_ADMIN)->value('id');

        DB::transaction(function () use ($payload, $barbersByName, $servicesByName, $adminId) {
            // Registro técnico oculto para citas históricas sin número de teléfono
            $walkinUser = User::updateOrCreate(
                ['phone' => self::WALKIN_PHONE],
                [
                    'name' => 'Cliente de paso',
                    'email' => null,
                    'password' => null,
                    'role' => User::ROLE_CLIENTE,
                    'is_walkin' => true,
                    'created_by' => $adminId,
                ]
            );

            $clientIdByPhone = User::pluck('id', 'phone')->all();

            // Solo clientes reales con teléfono válido
            foreach ($payload['clients'] ?? [] as $clientRow) {
                $phone = trim((string) ($clientRow['phone'] ?? ''));
                $name = trim((string) ($clientRow['name'] ?? ''));

                if ($phone === '' || $name === '') {
                    continue;
                }

                if (isset($clientIdByPhone[$phone])) {
                    continue;
                }

                $created = User::create([
                    'name' => $name,
                    'phone' => $phone,
                    'email' => null,
                    'password' => null,
                    'role' => User::ROLE_CLIENTE,
                    'is_walkin' => false,
                    'created_by' => $adminId,
                ]);

                $clientIdByPhone[$phone] = $created->id;
            }

            foreach ($payload['appointments'] ?? [] as $row) {
                /** @var Barber|null $barber */
                $barber = $barbersByName->get($row['barber'] ?? '');
                if (! $barber) {
                    continue;
                }

                $isWalkin = (bool) ($row['is_walkin'] ?? empty($row['client_phone']));
                $clientId = $isWalkin
                    ? $walkinUser->id
                    : ($clientIdByPhone[$row['client_phone'] ?? ''] ?? $walkinUser->id);
                $guestName = $isWalkin
                    ? ($row['guest_name'] ?? 'Cliente de paso')
                    : null;

                $serviceModels = collect($row['services'] ?? ['Corte'])
                    ->map(fn (string $svcName) => $servicesByName->get($svcName))
                    ->filter()
                    ->values();

                if ($serviceModels->isEmpty()) {
                    $fallback = $servicesByName->get('Corte') ?? $servicesByName->first();
                    if (! $fallback) {
                        continue;
                    }
                    $serviceModels = collect([$fallback]);
                }

                /** @var Service $primaryService */
                $primaryService = $serviceModels->first();

                $appointment = Appointment::firstOrCreate(
                    [
                        'barber_id' => $barber->id,
                        'date' => $row['date'],
                        'start_time' => $row['start_time'],
                    ],
                    [
                        'client_id' => $clientId,
                        'guest_name' => $guestName,
                        'service_id' => $primaryService->id,
                        'end_time' => $row['end_time'],
                        'status' => $row['status'] ?? Appointment::STATUS_COMPLETADA,
                        'discount_applied' => false,
                        'discount_amount' => 0,
                        'discount_reason' => null,
                        'notes' => $row['notes'] ?? null,
                        'created_by' => $adminId,
                    ]
                );

                $syncData = [];
                foreach ($serviceModels as $svc) {
                    $syncData[$svc->id] = [
                        'duration_minutes' => (int) $svc->duration_minutes,
                        'price' => $svc->price,
                    ];
                }
                $appointment->services()->syncWithoutDetaching($syncData);
            }
        });

        Appointment::completePastAppointments(force: true);
        $this->seedPastRentPaymentsAsPaid();
    }

    /**
     * Marca como pagada la renta diaria de todos los días anteriores al día actual
     * para que únicamente el día de hoy aparezca con adeudo pendiente.
     */
    private function seedPastRentPaymentsAsPaid(): void
    {
        $today = now()->toDateString();

        $earliestDate = Appointment::query()
            ->whereDate('date', '<', $today)
            ->min('date');

        if (! $earliestDate) {
            return;
        }

        $rentPayingBarbers = Barber::query()
            ->where('is_active', true)
            ->where('pays_rent', true)
            ->get();

        if ($rentPayingBarbers->isEmpty()) {
            return;
        }

        $pastAppointments = Appointment::query()
            ->with(['service:id,price', 'services:id,price'])
            ->whereDate('date', '<', $today)
            ->whereIn('status', [Appointment::STATUS_CONFIRMADA, Appointment::STATUS_COMPLETADA])
            ->get();

        // Agrupar ingresos netos por [fecha][barber_id]
        $revenueByDateAndBarber = [];
        foreach ($pastAppointments as $appt) {
            $dateStr = $appt->date->toDateString();
            $barberId = (int) $appt->barber_id;
            $price = (float) $appt->total_price;
            $discount = $appt->discount_applied
                ? min($price, max(0.0, (float) $appt->discount_amount))
                : 0.0;
            $net = max(0.0, $price - $discount);

            $revenueByDateAndBarber[$dateStr][$barberId] = ($revenueByDateAndBarber[$dateStr][$barberId] ?? 0.0) + $net;
        }

        $cursor = Carbon::parse((string) $earliestDate)->startOfDay();
        $yesterday = now()->copy()->subDay()->startOfDay();

        DB::transaction(function () use ($cursor, $yesterday, $rentPayingBarbers, $revenueByDateAndBarber) {
            $day = $cursor->copy();
            while ($day->lte($yesterday)) {
                $dateStr = $day->toDateString();

                foreach ($rentPayingBarbers as $barber) {
                    $dailyRevenue = (float) ($revenueByDateAndBarber[$dateStr][$barber->id] ?? 0.0);
                    $maxRentCap = (float) $barber->daily_rent_amount > 0
                        ? (float) $barber->daily_rent_amount
                        : RentPaymentController::DEFAULT_MAX_RENT;
                    $calculatedRent = round(min($dailyRevenue * RentPaymentController::RENT_RATE, $maxRentCap), 2);

                    BarberRentPayment::firstOrCreate(
                        [
                            'barber_id' => $barber->id,
                            'date' => $dateStr,
                        ],
                        [
                            'amount' => $calculatedRent,
                            'status' => BarberRentPayment::STATUS_PAGADO,
                            'paid_at' => "{$dateStr} 20:00:00",
                            'notes' => 'Renta liquidada (histórico)',
                        ]
                    );
                }

                $day->addDay();
            }
        });
    }
}
