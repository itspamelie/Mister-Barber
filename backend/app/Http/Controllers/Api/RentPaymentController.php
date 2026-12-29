<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\RentPayment\StoreRentPaymentRequest;
use App\Http\Requests\RentPayment\UpdateRentPaymentRequest;
use App\Models\Appointment;
use App\Models\Barber;
use App\Models\BarberRentPayment;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Symfony\Component\HttpFoundation\Response;

class RentPaymentController extends Controller
{
    public const RENT_RATE = 0.30;
    public const DEFAULT_MAX_RENT = 350.00;

    public function index(Request $request): JsonResponse
    {
        $query = BarberRentPayment::query()
            ->with('barber:id,name,phone,daily_rent_amount,pays_rent,is_active')
            ->orderByDesc('date')
            ->orderBy('barber_id');

        if ($request->filled('date')) {
            $query->whereDate('date', $request->query('date'));
        }

        if ($request->filled('date_from')) {
            $query->whereDate('date', '>=', $request->query('date_from'));
        }

        if ($request->filled('date_to')) {
            $query->whereDate('date', '<=', $request->query('date_to'));
        }

        if ($request->filled('barber_id')) {
            $query->where('barber_id', (int) $request->query('barber_id'));
        }

        if ($request->filled('status')) {
            $query->where('status', $request->query('status'));
        }

        return response()->json([
            'data' => $query->get(),
        ]);
    }

    public function dailySummary(Request $request): JsonResponse
    {
        Appointment::completePastAppointments();

        $date = $request->filled('date')
            ? Carbon::parse((string) $request->query('date'))->toDateString()
            : now()->toDateString();

        $dayOfWeek = Carbon::createFromFormat('Y-m-d', $date)->dayOfWeek;

        $paymentsByBarber = BarberRentPayment::query()
            ->whereDate('date', $date)
            ->get()
            ->keyBy('barber_id');

        $allActiveBarbers = Barber::query()
            ->with(['schedules' => fn ($q) => $q->where('day_of_week', $dayOfWeek)])
            ->where('is_active', true)
            ->orderBy('name')
            ->get();

        $appointmentsByBarber = Appointment::query()
            ->with(['service:id,name,price', 'services:id,name,price'])
            ->whereDate('date', $date)
            ->whereIn('status', [Appointment::STATUS_CONFIRMADA, Appointment::STATUS_COMPLETADA])
            ->get()
            ->groupBy('barber_id');

        $barberIncome = [];
        $totalShopRevenue = 0.0;
        $totalAppointments = 0;

        $paid = [];
        $pending = [];
        $collectedTotal = 0.0;
        $pendingTotal = 0.0;
        $records = [];

        foreach ($allActiveBarbers as $barber) {
            /** @var Collection<int, Appointment> $barberAppts */
            $barberAppts = $appointmentsByBarber->get($barber->id, collect());
            $metrics = $this->computeBarberDayMetrics($barber, $barberAppts);

            $schedule = $barber->schedules->first();
            $isWorkingDay = (bool) ($schedule?->is_working_day ?? false);

            $totalShopRevenue += $metrics['daily_revenue'];
            $totalAppointments += $metrics['appointments_count'];

            /** @var BarberRentPayment|null $payment */
            $payment = $paymentsByBarber->get($barber->id);
            $effectiveRent = $barber->pays_rent
                ? (float) ($payment?->amount ?? $metrics['calculated_rent'])
                : 0.0;

            $barberIncome[] = [
                'barber_id' => $barber->id,
                'barber_name' => $barber->name,
                'barber_photo_url' => $barber->photo_url,
                'pays_rent' => (bool) $barber->pays_rent,
                'is_working_day' => $isWorkingDay,
                'appointments_count' => $metrics['appointments_count'],
                'completed_appointments_count' => $metrics['completed_appointments_count'],
                'gross_revenue' => number_format($metrics['gross_revenue'], 2, '.', ''),
                'discounts_total' => number_format($metrics['discounts_total'], 2, '.', ''),
                'daily_revenue' => number_format($metrics['daily_revenue'], 2, '.', ''),
                'calculated_rent' => number_format($metrics['calculated_rent'], 2, '.', ''),
                'rent_amount' => number_format($effectiveRent, 2, '.', ''),
                'net_barber_income' => number_format(max(0.0, $metrics['daily_revenue'] - $effectiveRent), 2, '.', ''),
            ];

            // Los barberos exentos de renta (ej. Angélica) no aparecen en el control de rentas diario
            if (! $barber->pays_rent) {
                continue;
            }

            $status = $payment?->status ?? BarberRentPayment::STATUS_PENDIENTE;
            $amount = (float) ($payment?->amount ?? $metrics['calculated_rent']);

            $row = [
                'barber_id' => $barber->id,
                'barber_name' => $barber->name,
                'barber_phone' => $barber->phone,
                'barber_photo_url' => $barber->photo_url,
                'pays_rent' => true,
                'is_working_day' => $isWorkingDay,
                'daily_rent_amount' => number_format($metrics['max_rent_cap'], 2, '.', ''),
                'appointments_count' => $metrics['appointments_count'],
                'completed_appointments_count' => $metrics['completed_appointments_count'],
                'daily_revenue' => number_format($metrics['daily_revenue'], 2, '.', ''),
                'calculated_rent' => number_format($metrics['calculated_rent'], 2, '.', ''),
                'payment_id' => $payment?->id,
                'date' => $date,
                'amount' => number_format($amount, 2, '.', ''),
                'status' => $status,
                'paid_at' => $payment?->paid_at?->toISOString(),
                'notes' => $payment?->notes,
            ];

            $records[] = $row;

            if ($status === BarberRentPayment::STATUS_PAGADO) {
                $paid[] = $row;
                $collectedTotal += $amount;
            } else {
                $pending[] = $row;
                $pendingTotal += $amount;
            }
        }

        usort($barberIncome, function (array $a, array $b) {
            $revCmp = (float) $b['daily_revenue'] <=> (float) $a['daily_revenue'];
            if ($revCmp !== 0) {
                return $revCmp;
            }

            return strcmp($a['barber_name'], $b['barber_name']);
        });

        return response()->json([
            'data' => [
                'date' => $date,
                'summary' => [
                    'total_barbers' => count($records),
                    'paid_count' => count($paid),
                    'pending_count' => count($pending),
                    'expected_total' => number_format($collectedTotal + $pendingTotal, 2, '.', ''),
                    'collected_total' => number_format($collectedTotal, 2, '.', ''),
                    'pending_total' => number_format($pendingTotal, 2, '.', ''),
                    'total_shop_revenue' => number_format($totalShopRevenue, 2, '.', ''),
                    'total_appointments' => $totalAppointments,
                    'rent_rate_percent' => (int) round(self::RENT_RATE * 100),
                    'default_max_rent' => number_format(self::DEFAULT_MAX_RENT, 2, '.', ''),
                ],
                'paid' => $paid,
                'pending' => $pending,
                'records' => $records,
                'barber_income' => $barberIncome,
            ],
        ]);
    }

    public function store(StoreRentPaymentRequest $request): JsonResponse
    {
        $validated = $request->validated();
        $barber = Barber::findOrFail($validated['barber_id']);

        if (array_key_exists('amount', $validated) && $validated['amount'] !== null) {
            $amount = (float) $validated['amount'];
        } else {
            $appts = Appointment::query()
                ->with(['service:id,name,price', 'services:id,name,price'])
                ->where('barber_id', $barber->id)
                ->whereDate('date', $validated['date'])
                ->whereIn('status', [Appointment::STATUS_CONFIRMADA, Appointment::STATUS_COMPLETADA])
                ->get();
            $metrics = $this->computeBarberDayMetrics($barber, $appts);
            $amount = $metrics['calculated_rent'];
        }

        $status = $validated['status'];

        $payment = BarberRentPayment::updateOrCreate(
            [
                'barber_id' => $barber->id,
                'date' => $validated['date'],
            ],
            [
                'amount' => $amount,
                'status' => $status,
                'paid_at' => $status === BarberRentPayment::STATUS_PAGADO ? now() : null,
                'notes' => $validated['notes'] ?? null,
            ]
        );

        $payment->load('barber:id,name,phone,daily_rent_amount,pays_rent,is_active');

        return response()->json([
            'message' => $status === BarberRentPayment::STATUS_PAGADO
                ? 'Pago de renta registrado correctamente.'
                : 'Registro de renta pendiente guardado correctamente.',
            'data' => $payment,
        ], Response::HTTP_CREATED);
    }

    public function show(BarberRentPayment $rentPayment): JsonResponse
    {
        $rentPayment->load('barber:id,name,phone,daily_rent_amount,pays_rent,is_active');

        return response()->json([
            'data' => $rentPayment,
        ]);
    }

    public function update(UpdateRentPaymentRequest $request, BarberRentPayment $rentPayment): JsonResponse
    {
        $validated = $request->validated();

        if (isset($validated['status'])) {
            if ($validated['status'] === BarberRentPayment::STATUS_PAGADO) {
                $validated['paid_at'] = $rentPayment->paid_at ?? now();
            } else {
                $validated['paid_at'] = null;
            }
        }

        $rentPayment->update($validated);
        $rentPayment->load('barber:id,name,phone,daily_rent_amount,pays_rent,is_active');

        return response()->json([
            'message' => 'Registro de renta actualizado correctamente.',
            'data' => $rentPayment,
        ]);
    }

    public function destroy(BarberRentPayment $rentPayment): JsonResponse
    {
        $rentPayment->delete();

        return response()->json([
            'message' => 'Registro de renta eliminado correctamente.',
        ]);
    }

    /**
     * Calcula los ingresos del día y la renta diaria (30% de servicios, tope máximo $350 o daily_rent_amount).
     *
     * @param  Collection<int, Appointment>  $appointments
     * @return array{appointments_count: int, completed_appointments_count: int, gross_revenue: float, discounts_total: float, daily_revenue: float, calculated_rent: float, max_rent_cap: float}
     */
    private function computeBarberDayMetrics(Barber $barber, Collection $appointments): array
    {
        $appointmentsCount = $appointments->count();
        $completedCount = $appointments->where('status', Appointment::STATUS_COMPLETADA)->count();

        $grossRevenue = 0.0;
        $discountsTotal = 0.0;
        $dailyRevenue = 0.0;

        foreach ($appointments as $appointment) {
            $price = (float) $appointment->total_price;
            $discount = $appointment->discount_applied
                ? min($price, max(0.0, (float) $appointment->discount_amount))
                : 0.0;

            $grossRevenue += $price;
            $discountsTotal += $discount;
            $dailyRevenue += max(0.0, $price - $discount);
        }

        $maxRentCap = (float) $barber->daily_rent_amount > 0
            ? (float) $barber->daily_rent_amount
            : self::DEFAULT_MAX_RENT;

        $calculatedRent = $barber->pays_rent
            ? round(min($dailyRevenue * self::RENT_RATE, $maxRentCap), 2)
            : 0.0;

        return [
            'appointments_count' => $appointmentsCount,
            'completed_appointments_count' => $completedCount,
            'gross_revenue' => round($grossRevenue, 2),
            'discounts_total' => round($discountsTotal, 2),
            'daily_revenue' => round($dailyRevenue, 2),
            'calculated_rent' => $calculatedRent,
            'max_rent_cap' => round($maxRentCap, 2),
        ];
    }
}
