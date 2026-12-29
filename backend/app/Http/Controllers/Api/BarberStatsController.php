<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Appointment;
use App\Models\Barber;
use App\Models\BarberSchedule;
use App\Models\Holiday;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Symfony\Component\HttpFoundation\Response;

class BarberStatsController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        Appointment::completePastAppointments();

        /** @var User $user */
        $user = $request->user();

        if ($user->isBarbero()) {
            $barber = $user->barber?->load('schedules');
            if (! $barber) {
                return response()->json([
                    'message' => 'Tu cuenta no tiene un perfil de barbero asociado.',
                ], Response::HTTP_NOT_FOUND);
            }
        } elseif ($user->isAdmin()) {
            $barberId = $request->query('barber_id');
            if ($barberId) {
                $barber = Barber::with('schedules')->find($barberId);
            } else {
                $barber = $user->barber?->load('schedules')
                    ?? Barber::with('schedules')->where('is_active', true)->orderBy('name')->first();
            }

            if (! $barber) {
                return response()->json([
                    'message' => 'No se encontró un barbero activo.',
                ], Response::HTTP_NOT_FOUND);
            }
        } else {
            return response()->json([
                'message' => 'No tienes permisos para consultar estas estadísticas.',
            ], Response::HTTP_FORBIDDEN);
        }

        $selectedDate = $request->filled('date')
            ? Carbon::parse((string) $request->query('date'))->startOfDay()
            : now()->startOfDay();

        $monthCarbon = $request->filled('month')
            ? Carbon::createFromFormat('Y-m', (string) $request->query('month'))->startOfMonth()
            : $selectedDate->copy()->startOfMonth();

        $monthStart = $monthCarbon->copy()->startOfMonth();
        $monthEnd = $monthCarbon->copy()->endOfMonth();
        $upcomingEnd = $selectedDate->copy()->addDays(6);

        $queryStart = $monthStart->lt($selectedDate) ? $monthStart->toDateString() : $selectedDate->toDateString();
        $queryEnd = $monthEnd->gt($upcomingEnd) ? $monthEnd->toDateString() : $upcomingEnd->toDateString();

        $appointments = Appointment::query()
            ->with(['service:id,name,duration_minutes,price', 'services:id,name,duration_minutes,price', 'client:id,name,is_walkin'])
            ->where('barber_id', $barber->id)
            ->whereDate('date', '>=', $queryStart)
            ->whereDate('date', '<=', $queryEnd)
            ->where('status', '!=', Appointment::STATUS_CANCELADA)
            ->orderBy('date')
            ->orderBy('start_time')
            ->get();

        $appointmentsByDate = $appointments->groupBy(fn (Appointment $a) => $a->date->toDateString());
        $schedulesByDay = $barber->schedules->keyBy('day_of_week');
        $holidaysByMonthDay = Holiday::all()->keyBy(fn (Holiday $h) => $h->month_day);

        // 1. Métricas del día seleccionado
        $dailyStats = $this->computeDayStats(
            $barber,
            $selectedDate,
            $schedulesByDay,
            $holidaysByMonthDay,
            $appointmentsByDate->get($selectedDate->toDateString(), collect())
        );

        // 2. Próximos 7 días (para detectar días libres y exportar imágenes para redes)
        $upcomingDays = [];
        for ($i = 0; $i < 7; $i++) {
            $cursor = $selectedDate->copy()->addDays($i);
            $upcomingDays[] = $this->computeDayStats(
                $barber,
                $cursor,
                $schedulesByDay,
                $holidaysByMonthDay,
                $appointmentsByDate->get($cursor->toDateString(), collect())
            );
        }

        // 3. Métricas del mes seleccionado
        $monthlyRevenue = 0.0;
        $monthlyEstimatedRent = 0.0;
        $monthlyAppointmentsCount = 0;
        $monthlyCompletedCount = 0;
        $monthlyWorkingDays = 0;
        $monthlyDaysWithAppts = 0;
        $monthlyWorkingHours = 0.0;
        $monthlyBookedHours = 0.0;
        $monthlyFreeHours = 0.0;
        $uniqueClientIds = [];
        $serviceTotals = [];

        $dayCursor = $monthStart->copy();
        while ($dayCursor->lte($monthEnd)) {
            $iso = $dayCursor->toDateString();
            /** @var Collection<int, Appointment> $dayAppts */
            $dayAppts = $appointmentsByDate->get($iso, collect());
            $dayMetric = $this->computeDayStats($barber, $dayCursor, $schedulesByDay, $holidaysByMonthDay, $dayAppts);

            $monthlyRevenue += (float) $dayMetric['daily_revenue'];
            $monthlyEstimatedRent += (float) $dayMetric['daily_rent'];
            $monthlyAppointmentsCount += $dayMetric['appointments_count'];
            $monthlyCompletedCount += $dayMetric['completed_count'];

            if ($dayMetric['is_working_day'] && ! $dayMetric['is_holiday']) {
                $monthlyWorkingDays++;
                $monthlyWorkingHours += $dayMetric['working_hours'];
                $monthlyBookedHours += $dayMetric['booked_hours'];
                $monthlyFreeHours += $dayMetric['free_hours'];
            }

            if ($dayMetric['appointments_count'] > 0) {
                $monthlyDaysWithAppts++;
            }

            foreach ($dayAppts as $appt) {
                $countsForIncome = in_array(
                    $appt->status,
                    [Appointment::STATUS_CONFIRMADA, Appointment::STATUS_COMPLETADA],
                    true
                );

                if (! $countsForIncome) {
                    continue;
                }

                if (! $appt->client?->is_walkin) {
                    $uniqueClientIds[$appt->client_id] = true;
                }

                $servicesList = $appt->services->isNotEmpty()
                    ? $appt->services
                    : ($appt->service ? collect([$appt->service]) : collect());

                foreach ($servicesList as $svc) {
                    $name = $svc->name;
                    if (! isset($serviceTotals[$name])) {
                        $serviceTotals[$name] = ['name' => $name, 'count' => 0, 'revenue' => 0.0];
                    }
                    $serviceTotals[$name]['count']++;
                    $serviceTotals[$name]['revenue'] += (float) ($svc->pivot->price ?? $svc->price ?? 0);
                }
            }

            $dayCursor->addDay();
        }

        usort($serviceTotals, fn (array $a, array $b) => $b['count'] <=> $a['count'] ?: $b['revenue'] <=> $a['revenue']);
        $topServices = array_map(fn (array $item) => [
            'name' => $item['name'],
            'count' => $item['count'],
            'revenue' => number_format($item['revenue'], 2, '.', ''),
        ], array_slice($serviceTotals, 0, 5));

        $monthlyOccupancyRate = $monthlyWorkingHours > 0
            ? round(($monthlyBookedHours / $monthlyWorkingHours) * 100, 1)
            : 0.0;

        $monthlyFreeHoursAvg = $monthlyWorkingDays > 0
            ? round($monthlyFreeHours / $monthlyWorkingDays, 1)
            : 0.0;

        $workingUpcoming = array_values(array_filter(
            $upcomingDays,
            fn (array $d) => $d['is_working_day'] && ! $d['is_holiday']
        ));
        usort($workingUpcoming, fn (array $a, array $b) => $b['free_hours'] <=> $a['free_hours']);
        $emptiestDay = $workingUpcoming[0] ?? null;

        return response()->json([
            'data' => [
                'barber' => [
                    'id' => $barber->id,
                    'name' => $barber->name,
                    'phone' => $barber->phone,
                    'photo_url' => $barber->photo_url,
                    'pays_rent' => (bool) $barber->pays_rent,
                    'daily_rent_amount' => number_format((float) $barber->daily_rent_amount, 2, '.', ''),
                ],
                'date' => $selectedDate->toDateString(),
                'month' => $monthCarbon->format('Y-m'),
                'daily' => $dailyStats,
                'monthly' => [
                    'month' => $monthCarbon->format('Y-m'),
                    'revenue' => number_format($monthlyRevenue, 2, '.', ''),
                    'estimated_rent' => number_format($monthlyEstimatedRent, 2, '.', ''),
                    'net_income' => number_format(max(0.0, $monthlyRevenue - $monthlyEstimatedRent), 2, '.', ''),
                    'appointments_count' => $monthlyAppointmentsCount,
                    'completed_count' => $monthlyCompletedCount,
                    'unique_clients_count' => count($uniqueClientIds),
                    'working_days' => $monthlyWorkingDays,
                    'days_with_appointments' => $monthlyDaysWithAppts,
                    'avg_revenue_per_working_day' => number_format(
                        $monthlyWorkingDays > 0 ? $monthlyRevenue / $monthlyWorkingDays : 0.0,
                        2,
                        '.',
                        ''
                    ),
                    'working_hours' => round($monthlyWorkingHours, 1),
                    'booked_hours' => round($monthlyBookedHours, 1),
                    'free_hours' => round($monthlyFreeHours, 1),
                    'free_hours_avg_per_day' => $monthlyFreeHoursAvg,
                    'occupancy_rate' => $monthlyOccupancyRate,
                    'top_services' => $topServices,
                ],
                'upcoming_days' => $upcomingDays,
                'emptiest_upcoming_day' => $emptiestDay,
            ],
        ]);
    }

    /**
     * @param  Collection<int, BarberSchedule>  $schedulesByDay
     * @param  Collection<string, Holiday>  $holidaysByMonthDay
     * @param  Collection<int, Appointment>  $dayAppointments
     * @return array<string, mixed>
     */
    private function computeDayStats(
        Barber $barber,
        Carbon $day,
        Collection $schedulesByDay,
        Collection $holidaysByMonthDay,
        Collection $dayAppointments
    ): array {
        $iso = $day->toDateString();
        $monthDay = $day->format('m-d');
        /** @var Holiday|null $holiday */
        $holiday = $holidaysByMonthDay->get($monthDay);
        /** @var BarberSchedule|null $schedule */
        $schedule = $schedulesByDay->get($day->dayOfWeek);

        $isWorkingDay = ! $holiday
            && $schedule !== null
            && (bool) $schedule->is_working_day
            && ! empty($schedule->start_time)
            && ! empty($schedule->end_time);

        $shiftStart = $isWorkingDay ? substr((string) $schedule->start_time, 0, 5) : null;
        $shiftEnd = $isWorkingDay ? substr((string) $schedule->end_time, 0, 5) : null;

        $workingMinutes = 0;
        $occupiedIntervals = [];

        if ($isWorkingDay) {
            $shiftStartMin = $this->timeToMinutes($schedule->start_time);
            $shiftEndMin = $this->timeToMinutes($schedule->end_time);
            $workingMinutes = max(0, $shiftEndMin - $shiftStartMin);
        }

        $dailyRevenue = 0.0;
        $bookedMinutes = 0;
        $completedCount = 0;
        $revenueAppointmentsCount = 0;

        foreach ($dayAppointments as $appt) {
            if ($appt->status === Appointment::STATUS_COMPLETADA) {
                $completedCount++;
            }

            // Solo las citas confirmadas o completadas cuentan para ingresos (excluye canceladas y pendientes)
            if (in_array($appt->status, [Appointment::STATUS_CONFIRMADA, Appointment::STATUS_COMPLETADA], true)) {
                $revenueAppointmentsCount++;
                $price = (float) $appt->total_price;
                $discount = $appt->discount_applied
                    ? min($price, max(0.0, (float) $appt->discount_amount))
                    : 0.0;
                $dailyRevenue += max(0.0, $price - $discount);
            }

            $startMin = $this->timeToMinutes($appt->start_time);
            $endMin = max($startMin, $this->timeToMinutes($appt->end_time));
            $bookedMinutes += ($endMin - $startMin);

            if ($isWorkingDay) {
                $occupiedIntervals[] = [$startMin, $endMin];
            }
        }

        $freeRanges = [];
        $freeSlots = [];

        if ($isWorkingDay && $workingMinutes > 0) {
            $shiftStartMin = $this->timeToMinutes($schedule->start_time);
            $shiftEndMin = $this->timeToMinutes($schedule->end_time);

            $mergedOccupied = $this->mergeIntervals($occupiedIntervals, $shiftStartMin, $shiftEndMin);
            $occupiedMinutesInShift = 0;
            foreach ($mergedOccupied as [$s, $e]) {
                $occupiedMinutesInShift += ($e - $s);
            }
            $bookedMinutes = min($workingMinutes, $occupiedMinutesInShift);

            $freeIntervals = $this->invertIntervals($mergedOccupied, $shiftStartMin, $shiftEndMin);
            foreach ($freeIntervals as [$fs, $fe]) {
                if (($fe - $fs) >= 15) {
                    $freeRanges[] = sprintf('%s – %s', $this->minutesToTime($fs), $this->minutesToTime($fe));
                }

                // Espacios de inicio cada 30 min que permitan al menos un corte de 30 min
                $cursor = $fs;
                while ($cursor + 30 <= $fe) {
                    $freeSlots[] = $this->minutesToTime($cursor);
                    $cursor += 30;
                }
            }
        }

        $freeMinutes = max(0, $workingMinutes - $bookedMinutes);
        $workingHours = round($workingMinutes / 60, 1);
        $bookedHours = round($bookedMinutes / 60, 1);
        $freeHours = round($freeMinutes / 60, 1);
        $occupancyRate = $workingMinutes > 0 ? round(($bookedMinutes / $workingMinutes) * 100, 1) : 0.0;

        $maxRentCap = (float) $barber->daily_rent_amount > 0
            ? (float) $barber->daily_rent_amount
            : RentPaymentController::DEFAULT_MAX_RENT;
        $dailyRent = $barber->pays_rent
            ? round(min($dailyRevenue * RentPaymentController::RENT_RATE, $maxRentCap), 2)
            : 0.0;

        return [
            'date' => $iso,
            'day_of_week' => $day->dayOfWeek,
            'is_working_day' => $isWorkingDay,
            'is_holiday' => $holiday !== null,
            'holiday_reason' => $holiday?->reason,
            'shift_start' => $shiftStart,
            'shift_end' => $shiftEnd,
            'appointments_count' => $revenueAppointmentsCount,
            'completed_count' => $completedCount,
            'daily_revenue' => number_format($dailyRevenue, 2, '.', ''),
            'daily_rent' => number_format($dailyRent, 2, '.', ''),
            'daily_net_income' => number_format(max(0.0, $dailyRevenue - $dailyRent), 2, '.', ''),
            'working_hours' => $workingHours,
            'booked_hours' => $bookedHours,
            'free_hours' => $freeHours,
            'occupancy_rate' => $occupancyRate,
            'free_ranges' => $freeRanges,
            'free_slots' => $freeSlots,
        ];
    }

    private function timeToMinutes(string $time): int
    {
        $parts = explode(':', $time);

        return ((int) ($parts[0] ?? 0)) * 60 + ((int) ($parts[1] ?? 0));
    }

    private function minutesToTime(int $minutes): string
    {
        $h = intdiv($minutes, 60);
        $m = $minutes % 60;

        return sprintf('%02d:%02d', $h, $m);
    }

    /**
     * @param  array<int, array{0: int, 1: int}>  $intervals
     * @return array<int, array{0: int, 1: int}>
     */
    private function mergeIntervals(array $intervals, int $minBound, int $maxBound): array
    {
        $clamped = [];
        foreach ($intervals as [$start, $end]) {
            $s = max($minBound, $start);
            $e = min($maxBound, $end);
            if ($e > $s) {
                $clamped[] = [$s, $e];
            }
        }

        if ($clamped === []) {
            return [];
        }

        usort($clamped, fn (array $a, array $b) => $a[0] <=> $b[0]);
        $merged = [$clamped[0]];

        for ($i = 1; $i < count($clamped); $i++) {
            $lastIdx = count($merged) - 1;
            if ($clamped[$i][0] <= $merged[$lastIdx][1]) {
                $merged[$lastIdx][1] = max($merged[$lastIdx][1], $clamped[$i][1]);
            } else {
                $merged[] = $clamped[$i];
            }
        }

        return $merged;
    }

    /**
     * @param  array<int, array{0: int, 1: int}>  $occupied
     * @return array<int, array{0: int, 1: int}>
     */
    private function invertIntervals(array $occupied, int $start, int $end): array
    {
        if ($occupied === []) {
            return [[$start, $end]];
        }

        $free = [];
        $cursor = $start;

        foreach ($occupied as [$occStart, $occEnd]) {
            if ($occStart > $cursor) {
                $free[] = [$cursor, $occStart];
            }
            $cursor = max($cursor, $occEnd);
        }

        if ($cursor < $end) {
            $free[] = [$cursor, $end];
        }

        return $free;
    }
}
