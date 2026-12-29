<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ElValleAppointment;
use App\Models\ElValleClient;
use App\Models\ElValleService;
use App\Models\User;
use App\Services\NotificationDispatchService;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\Response;

class ElValleController extends Controller
{
    public const SATURDAY_START = '09:00:00';
    public const SATURDAY_END = '22:00:00';
    public const LOYALTY_REQUIRED_COMPLETED = 5;
    public const LOYALTY_WINDOW_DAYS = 30;
    public const INACTIVE_DAYS_THRESHOLD = 30;

    public function __construct(
        private readonly NotificationDispatchService $notificationDispatchService
    ) {}

    private function ensureAccess(Request $request): ?JsonResponse
    {
        /** @var User|null $user */
        $user = $request->user();
        if (! $user || ! $user->hasElValleAccess()) {
            return response()->json([
                'message' => 'Este apartado es exclusivo para la administración de Barber El Valle.',
            ], Response::HTTP_FORBIDDEN);
        }

        return null;
    }

    /**
     * Devuelve el sábado objetivo (si la fecha elegida no es sábado, busca el próximo sábado).
     */
    private function resolveSaturdayDate(?string $dateInput = null): Carbon
    {
        if ($dateInput) {
            return Carbon::parse($dateInput)->startOfDay();
        }

        $today = now()->startOfDay();
        if ($today->isSaturday()) {
            return $today;
        }

        return $today->copy()->next(Carbon::SATURDAY);
    }

    public function dashboard(Request $request): JsonResponse
    {
        if ($denied = $this->ensureAccess($request)) {
            return $denied;
        }

        ElValleAppointment::completePastAppointments();

        $selectedDate = $this->resolveSaturdayDate($request->filled('date') ? (string) $request->query('date') : null);
        $monthCarbon = $request->filled('month')
            ? Carbon::createFromFormat('Y-m', (string) $request->query('month'))->startOfMonth()
            : $selectedDate->copy()->startOfMonth();

        $monthStart = $monthCarbon->copy()->startOfMonth();
        $monthEnd = $monthCarbon->copy()->endOfMonth();

        // Sábados del mes seleccionado
        $monthSaturdays = [];
        $cursor = $monthStart->copy();
        while ($cursor->lte($monthEnd)) {
            if ($cursor->isSaturday()) {
                $monthSaturdays[] = $cursor->copy();
            }
            $cursor->addDay();
        }

        // Próximos 4 sábados desde hoy
        $firstUpcomingSat = now()->startOfDay()->isSaturday()
            ? now()->startOfDay()
            : now()->startOfDay()->next(Carbon::SATURDAY);
        $upcomingSaturdays = [];
        for ($i = 0; $i < 4; $i++) {
            $upcomingSaturdays[] = $firstUpcomingSat->copy()->addWeeks($i);
        }

        $allDates = collect([$selectedDate->toDateString()])
            ->merge(collect($monthSaturdays)->map->toDateString())
            ->merge(collect($upcomingSaturdays)->map->toDateString());

        $queryStart = $allDates->min();
        $queryEnd = $allDates->max();

        $appointments = ElValleAppointment::query()
            ->with(['client:id,name,phone', 'service:id,name,duration_minutes,price', 'services:id,name,duration_minutes,price'])
            ->whereDate('date', '>=', $queryStart)
            ->whereDate('date', '<=', $queryEnd)
            ->where('status', '!=', ElValleAppointment::STATUS_CANCELADA)
            ->orderBy('date')
            ->orderBy('start_time')
            ->get();

        $byDate = $appointments->groupBy(fn (ElValleAppointment $a) => $a->date->toDateString());

        $selectedStats = $this->computeSaturdayStats(
            $selectedDate,
            $byDate->get($selectedDate->toDateString(), collect())
        );

        $monthlyRevenue = 0.0;
        $monthlyApptsCount = 0;
        $monthlyCompletedCount = 0;
        $monthlyFreeHours = 0.0;
        $monthlyBookedHours = 0.0;
        $monthlyWorkingHours = 0.0;
        $uniqueClientIds = [];
        $serviceTotals = [];
        $saturdayBreakdown = [];

        foreach ($monthSaturdays as $sat) {
            $iso = $sat->toDateString();
            $satAppts = $byDate->get($iso, collect());
            $satStats = $this->computeSaturdayStats($sat, $satAppts);

            $saturdayBreakdown[] = $satStats;
            $monthlyRevenue += (float) $satStats['daily_revenue'];
            $monthlyApptsCount += $satStats['appointments_count'];
            $monthlyCompletedCount += $satStats['completed_count'];
            $monthlyWorkingHours += $satStats['working_hours'];
            $monthlyBookedHours += $satStats['booked_hours'];
            $monthlyFreeHours += $satStats['free_hours'];

            foreach ($satAppts as $appt) {
                if (! in_array($appt->status, [ElValleAppointment::STATUS_CONFIRMADA, ElValleAppointment::STATUS_COMPLETADA], true)) {
                    continue;
                }
                $uniqueClientIds[$appt->client_id] = true;

                $svcs = $appt->services->isNotEmpty()
                    ? $appt->services
                    : ($appt->service ? collect([$appt->service]) : collect());
                foreach ($svcs as $svc) {
                    $name = $svc->name;
                    if (! isset($serviceTotals[$name])) {
                        $serviceTotals[$name] = ['name' => $name, 'count' => 0, 'revenue' => 0.0];
                    }
                    $serviceTotals[$name]['count']++;
                    $serviceTotals[$name]['revenue'] += (float) ($svc->pivot->price ?? $svc->price ?? 0);
                }
            }
        }

        usort($serviceTotals, fn (array $a, array $b) => $b['count'] <=> $a['count'] ?: $b['revenue'] <=> $a['revenue']);
        $topServices = array_map(fn (array $item) => [
            'name' => $item['name'],
            'count' => $item['count'],
            'revenue' => number_format($item['revenue'], 2, '.', ''),
        ], array_slice($serviceTotals, 0, 5));

        $upcomingStats = array_map(
            fn (Carbon $sat) => $this->computeSaturdayStats($sat, $byDate->get($sat->toDateString(), collect())),
            $upcomingSaturdays
        );

        return response()->json([
            'data' => [
                'business_name' => 'Barber El Valle',
                'operating_day' => 'Sábados (09:00 – 22:00)',
                'date' => $selectedDate->toDateString(),
                'month' => $monthCarbon->format('Y-m'),
                'daily' => $selectedStats,
                'monthly' => [
                    'month' => $monthCarbon->format('Y-m'),
                    'revenue' => number_format($monthlyRevenue, 2, '.', ''),
                    'appointments_count' => $monthlyApptsCount,
                    'completed_count' => $monthlyCompletedCount,
                    'unique_clients_count' => count($uniqueClientIds),
                    'saturdays_count' => count($monthSaturdays),
                    'working_hours' => round($monthlyWorkingHours, 1),
                    'booked_hours' => round($monthlyBookedHours, 1),
                    'free_hours' => round($monthlyFreeHours, 1),
                    'occupancy_rate' => $monthlyWorkingHours > 0
                        ? round(($monthlyBookedHours / $monthlyWorkingHours) * 100, 1)
                        : 0.0,
                    'top_services' => $topServices,
                    'saturdays' => $saturdayBreakdown,
                ],
                'upcoming_saturdays' => $upcomingStats,
                'total_clients' => ElValleClient::count(),
            ],
        ]);
    }

    public function availability(Request $request): JsonResponse
    {
        if ($denied = $this->ensureAccess($request)) {
            return $denied;
        }

        $validated = $request->validate([
            'date' => ['required', 'date_format:Y-m-d'],
            'service_id' => ['nullable', 'integer', 'exists:el_valle_services,id'],
            'service_ids' => ['nullable'],
            'step_minutes' => ['nullable', 'integer', 'min:5', 'max:60'],
            'ignore_appointment_id' => ['nullable', 'integer', 'exists:el_valle_appointments,id'],
        ]);

        $dateCarbon = Carbon::createFromFormat('Y-m-d', $validated['date'])->startOfDay();
        $stepMinutes = (int) ($validated['step_minutes'] ?? 15);
        $ignoreId = isset($validated['ignore_appointment_id']) ? (int) $validated['ignore_appointment_id'] : null;

        $serviceIds = [];
        if (! empty($validated['service_ids'])) {
            $raw = is_array($validated['service_ids'])
                ? $validated['service_ids']
                : explode(',', (string) $validated['service_ids']);
            $serviceIds = array_values(array_unique(array_filter(array_map('intval', $raw))));
        } elseif (! empty($validated['service_id'])) {
            $serviceIds = [(int) $validated['service_id']];
        }

        $services = ElValleService::whereIn('id', $serviceIds)->get();
        $totalDuration = (int) $services->sum('duration_minutes');
        $totalPrice = round((float) $services->sum(fn (ElValleService $s) => (float) $s->price), 2);

        if (! $dateCarbon->isSaturday()) {
            return response()->json([
                'data' => [
                    'date' => $validated['date'],
                    'available' => false,
                    'reason' => 'Barber El Valle opera únicamente los días sábados.',
                    'working_hours' => null,
                    'total_duration_minutes' => $totalDuration,
                    'total_price' => number_format($totalPrice, 2, '.', ''),
                    'slots' => [],
                ],
            ]);
        }

        if ($totalDuration <= 0) {
            return response()->json([
                'data' => [
                    'date' => $validated['date'],
                    'available' => false,
                    'reason' => 'Selecciona al menos un servicio.',
                    'working_hours' => ['start_time' => '09:00', 'end_time' => '22:00'],
                    'total_duration_minutes' => 0,
                    'total_price' => '0.00',
                    'slots' => [],
                ],
            ]);
        }

        $scheduleStart = Carbon::createFromFormat('Y-m-d H:i:s', "{$validated['date']} ".self::SATURDAY_START);
        $scheduleEnd = Carbon::createFromFormat('Y-m-d H:i:s', "{$validated['date']} ".self::SATURDAY_END);

        $existing = ElValleAppointment::query()
            ->whereDate('date', $validated['date'])
            ->where('status', '!=', ElValleAppointment::STATUS_CANCELADA)
            ->when($ignoreId !== null, fn ($q) => $q->where('id', '!=', $ignoreId))
            ->get(['start_time', 'end_time']);

        $occupied = $existing->map(fn (ElValleAppointment $a) => [
            'start' => Carbon::createFromFormat('Y-m-d H:i:s', "{$validated['date']} ".$this->normalizeTime($a->start_time)),
            'end' => Carbon::createFromFormat('Y-m-d H:i:s', "{$validated['date']} ".$this->normalizeTime($a->end_time)),
        ]);

        $slots = [];
        $cursor = $scheduleStart->copy();
        while ($cursor->copy()->addMinutes($totalDuration)->lte($scheduleEnd)) {
            $slotEnd = $cursor->copy()->addMinutes($totalDuration);
            $overlaps = $occupied->contains(fn (array $o) => $cursor->lt($o['end']) && $slotEnd->gt($o['start']));
            if (! $overlaps) {
                $slots[] = [
                    'start_time' => $cursor->format('H:i'),
                    'end_time' => $slotEnd->format('H:i'),
                ];
            }
            $cursor->addMinutes($stepMinutes);
        }

        return response()->json([
            'data' => [
                'date' => $validated['date'],
                'available' => count($slots) > 0,
                'reason' => count($slots) > 0 ? null : 'No hay horarios libres disponibles este sábado.',
                'working_hours' => ['start_time' => '10:00', 'end_time' => '20:00'],
                'total_duration_minutes' => $totalDuration,
                'total_price' => number_format($totalPrice, 2, '.', ''),
                'slots' => $slots,
            ],
        ]);
    }

    // ==================== CITAS EL VALLE (SOLO SÁBADOS) ====================

    public function appointmentsIndex(Request $request): JsonResponse
    {
        if ($denied = $this->ensureAccess($request)) {
            return $denied;
        }

        ElValleAppointment::completePastAppointments();

        $query = ElValleAppointment::query()
            ->with(['client', 'service', 'services'])
            ->orderBy('date')
            ->orderBy('start_time');

        if ($request->filled('date')) {
            $query->whereDate('date', (string) $request->query('date'));
        }
        if ($request->filled('date_from')) {
            $query->whereDate('date', '>=', (string) $request->query('date_from'));
        }
        if ($request->filled('date_to')) {
            $query->whereDate('date', '<=', (string) $request->query('date_to'));
        }
        if ($request->filled('status')) {
            $query->where('status', (string) $request->query('status'));
        }

        return response()->json([
            'data' => $query->get(),
        ]);
    }

    public function appointmentsStore(Request $request): JsonResponse
    {
        if ($denied = $this->ensureAccess($request)) {
            return $denied;
        }

        $validated = $request->validate([
            'client_id' => ['nullable', 'integer', 'exists:el_valle_clients,id'],
            'client' => ['nullable', 'array'],
            'client.name' => ['required_without:client_id', 'string', 'max:255'],
            'client.phone' => ['required_without:client_id', 'string', 'max:30'],
            'client.email' => ['nullable', 'email', 'max:255'],
            'service_id' => ['nullable', 'integer', 'exists:el_valle_services,id'],
            'service_ids' => ['nullable', 'array', 'min:1'],
            'service_ids.*' => ['integer', 'exists:el_valle_services,id'],
            'date' => ['required', 'date_format:Y-m-d'],
            'start_time' => ['required', 'string'],
            'status' => ['nullable', Rule::in(ElValleAppointment::STATUSES)],
            'discount_applied' => ['nullable', 'boolean'],
            'discount_amount' => ['nullable', 'numeric', 'min:0'],
            'discount_reason' => ['nullable', 'string', 'max:255'],
            'notes' => ['nullable', 'string', 'max:1000'],
        ]);

        $appointment = DB::transaction(function () use ($validated) {
            $prepared = $this->validateAndPrepareAppointment($validated);

            $discountApplied = filter_var($validated['discount_applied'] ?? false, FILTER_VALIDATE_BOOLEAN);
            $discountAmount = $discountApplied
                ? round(min($prepared['total_price'], max(0.0, (float) ($validated['discount_amount'] ?? 0))), 2)
                : 0.0;

            $created = ElValleAppointment::create([
                'client_id' => $prepared['client']->id,
                'service_id' => $prepared['services']->first()->id,
                'date' => $prepared['date'],
                'start_time' => $prepared['start_time'],
                'end_time' => $prepared['end_time'],
                'status' => $validated['status'] ?? ElValleAppointment::STATUS_CONFIRMADA,
                'discount_applied' => $discountApplied,
                'discount_amount' => $discountAmount,
                'discount_reason' => $discountApplied ? (trim((string) ($validated['discount_reason'] ?? '')) ?: 'Descuento fidelidad') : null,
                'notes' => $validated['notes'] ?? null,
            ]);

            $sync = [];
            foreach ($prepared['services'] as $svc) {
                $sync[$svc->id] = [
                    'duration_minutes' => (int) $svc->duration_minutes,
                    'price' => $svc->price,
                ];
            }
            $created->services()->sync($sync);

            return $created;
        });

        $appointment->load(['client', 'service', 'services']);

        $this->notificationDispatchService->syncAfterElValleAppointmentChange(
            $appointment->id,
            $appointment->date->toDateString(),
            $appointment->status,
            $appointment->client_id
        );

        return response()->json([
            'message' => 'Cita de Barber El Valle agendada correctamente.',
            'data' => $appointment,
        ], Response::HTTP_CREATED);
    }

    public function appointmentsUpdate(Request $request, ElValleAppointment $appointment): JsonResponse
    {
        if ($denied = $this->ensureAccess($request)) {
            return $denied;
        }

        $validated = $request->validate([
            'client_id' => ['sometimes', 'integer', 'exists:el_valle_clients,id'],
            'service_id' => ['sometimes', 'integer', 'exists:el_valle_services,id'],
            'service_ids' => ['sometimes', 'array', 'min:1'],
            'service_ids.*' => ['integer', 'exists:el_valle_services,id'],
            'date' => ['sometimes', 'date_format:Y-m-d'],
            'start_time' => ['sometimes', 'string'],
            'status' => ['sometimes', Rule::in(ElValleAppointment::STATUSES)],
            'discount_applied' => ['sometimes', 'boolean'],
            'discount_amount' => ['sometimes', 'numeric', 'min:0'],
            'discount_reason' => ['nullable', 'string', 'max:255'],
            'notes' => ['nullable', 'string', 'max:1000'],
        ]);

        $appointment->load(['service', 'services']);
        $targetStatus = $validated['status'] ?? $appointment->status;
        $schedulingChanged = array_key_exists('client_id', $validated)
            || array_key_exists('service_id', $validated)
            || array_key_exists('service_ids', $validated)
            || array_key_exists('date', $validated)
            || array_key_exists('start_time', $validated);
        $isReactivating = $appointment->status === ElValleAppointment::STATUS_CANCELADA
            && $targetStatus !== ElValleAppointment::STATUS_CANCELADA;

        $updated = DB::transaction(function () use ($appointment, $validated, $targetStatus, $schedulingChanged, $isReactivating) {
            if ($targetStatus === ElValleAppointment::STATUS_CANCELADA && ! $schedulingChanged) {
                $appointment->update([
                    'status' => ElValleAppointment::STATUS_CANCELADA,
                    'notes' => array_key_exists('notes', $validated) ? $validated['notes'] : $appointment->notes,
                ]);

                return $appointment->fresh();
            }

            if ($schedulingChanged || $isReactivating) {
                $existingIds = $appointment->services->isNotEmpty()
                    ? $appointment->services->pluck('id')->all()
                    : [$appointment->service_id];

                $merged = [
                    'client_id' => $validated['client_id'] ?? $appointment->client_id,
                    'service_ids' => $validated['service_ids'] ?? (isset($validated['service_id']) ? [$validated['service_id']] : $existingIds),
                    'date' => $validated['date'] ?? $appointment->date->toDateString(),
                    'start_time' => $validated['start_time'] ?? $appointment->start_time,
                ];

                $prepared = $this->validateAndPrepareAppointment($merged, $appointment->id);
                $discountApplied = array_key_exists('discount_applied', $validated)
                    ? filter_var($validated['discount_applied'], FILTER_VALIDATE_BOOLEAN)
                    : (bool) $appointment->discount_applied;
                $rawDiscount = array_key_exists('discount_amount', $validated)
                    ? (float) $validated['discount_amount']
                    : (float) $appointment->discount_amount;
                $discountAmount = $discountApplied ? round(min($prepared['total_price'], max(0.0, $rawDiscount)), 2) : 0.0;

                $appointment->update([
                    'client_id' => $prepared['client']->id,
                    'service_id' => $prepared['services']->first()->id,
                    'date' => $prepared['date'],
                    'start_time' => $prepared['start_time'],
                    'end_time' => $prepared['end_time'],
                    'status' => $targetStatus,
                    'discount_applied' => $discountApplied,
                    'discount_amount' => $discountAmount,
                    'discount_reason' => $discountApplied ? ($validated['discount_reason'] ?? $appointment->discount_reason ?? 'Descuento fidelidad') : null,
                    'notes' => array_key_exists('notes', $validated) ? $validated['notes'] : $appointment->notes,
                ]);

                $sync = [];
                foreach ($prepared['services'] as $svc) {
                    $sync[$svc->id] = [
                        'duration_minutes' => (int) $svc->duration_minutes,
                        'price' => $svc->price,
                    ];
                }
                $appointment->services()->sync($sync);
            } else {
                $discountApplied = array_key_exists('discount_applied', $validated)
                    ? filter_var($validated['discount_applied'], FILTER_VALIDATE_BOOLEAN)
                    : (bool) $appointment->discount_applied;
                $rawDiscount = array_key_exists('discount_amount', $validated)
                    ? (float) $validated['discount_amount']
                    : (float) $appointment->discount_amount;
                $totalPrice = (float) $appointment->total_price;
                $discountAmount = $discountApplied ? round(min($totalPrice, max(0.0, $rawDiscount)), 2) : 0.0;

                $appointment->update([
                    'status' => $targetStatus,
                    'discount_applied' => $discountApplied,
                    'discount_amount' => $discountAmount,
                    'discount_reason' => $discountApplied ? ($validated['discount_reason'] ?? $appointment->discount_reason ?? 'Descuento fidelidad') : null,
                    'notes' => array_key_exists('notes', $validated) ? $validated['notes'] : $appointment->notes,
                ]);
            }

            return $appointment->fresh();
        });

        $updated->load(['client', 'service', 'services']);

        $this->notificationDispatchService->syncAfterElValleAppointmentChange(
            $updated->id,
            $updated->date->toDateString(),
            $updated->status,
            $updated->client_id
        );

        return response()->json([
            'message' => 'Cita de Barber El Valle actualizada correctamente.',
            'data' => $updated,
        ]);
    }

    public function appointmentsDestroy(Request $request, ElValleAppointment $appointment): JsonResponse
    {
        if ($denied = $this->ensureAccess($request)) {
            return $denied;
        }

        $appointmentId = $appointment->id;
        $appointmentDate = $appointment->date->toDateString();

        $appointment->delete();

        $this->notificationDispatchService->syncAfterElValleAppointmentChange(
            $appointmentId,
            $appointmentDate,
            null
        );

        return response()->json([
            'message' => 'Cita eliminada correctamente.',
        ]);
    }

    // ==================== CLIENTES EL VALLE ====================

    public function clientsIndex(Request $request): JsonResponse
    {
        if ($denied = $this->ensureAccess($request)) {
            return $denied;
        }

        ElValleAppointment::completePastAppointments();

        $search = trim((string) $request->query('search', ''));
        $filter = trim((string) $request->query('filter', 'all'));

        $clients = ElValleClient::query()
            ->when($search !== '', function ($q) use ($search) {
                $q->where(function ($nested) use ($search) {
                    $nested->where('name', 'like', "%{$search}%")
                        ->orWhere('phone', 'like', "%{$search}%")
                        ->orWhere('email', 'like', "%{$search}%");
                });
            })
            ->orderBy('name')
            ->get();

        $enriched = $this->enrichClients($clients);

        $counts = [
            'all' => $enriched->count(),
            'loyalty' => $enriched->where('has_loyalty_coupon', true)->count(),
            'inactive' => $enriched->where('is_inactive', true)->count(),
            'cancelled' => $enriched->where('has_unrescheduled_cancellation', true)->count(),
            'followup' => $enriched->where('needs_follow_up', true)->count(),
            'active' => $enriched->filter(fn (array $c) => $c['last_appointment_date'] !== null && ! $c['is_inactive'])->count(),
            'no_visits' => $enriched->where('completed_appointments_count', 0)->count(),
        ];

        $filtered = match ($filter) {
            'loyalty' => $enriched->where('has_loyalty_coupon', true)->values(),
            'inactive' => $enriched->where('is_inactive', true)->values(),
            'cancelled' => $enriched->where('has_unrescheduled_cancellation', true)->values(),
            'followup' => $enriched->where('needs_follow_up', true)->values(),
            'active' => $enriched->filter(fn (array $c) => $c['last_appointment_date'] !== null && ! $c['is_inactive'])->values(),
            'no_visits' => $enriched->where('completed_appointments_count', 0)->values(),
            default => $enriched->values(),
        };

        return response()->json([
            'data' => $filtered,
            'counts' => $counts,
        ]);
    }

    public function clientsShow(Request $request, ElValleClient $client): JsonResponse
    {
        if ($denied = $this->ensureAccess($request)) {
            return $denied;
        }

        $client->load([
            'appointments' => fn ($q) => $q->with(['service', 'services'])->latest('date')->limit(30),
        ]);

        $metrics = $this->enrichClients(collect([$client]))->first();
        $metrics['appointments'] = $client->appointments;

        return response()->json([
            'data' => $metrics,
        ]);
    }

    public function clientsStore(Request $request): JsonResponse
    {
        if ($denied = $this->ensureAccess($request)) {
            return $denied;
        }

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'phone' => ['required', 'string', 'max:30', Rule::unique('el_valle_clients', 'phone')],
            'email' => ['nullable', 'email', 'max:255'],
            'notes' => ['nullable', 'string', 'max:500'],
        ], [
            'phone.unique' => 'Este cliente ya existe en Barber El Valle con ese número de teléfono.',
        ]);

        $client = ElValleClient::create([
            'name' => trim($validated['name']),
            'phone' => trim($validated['phone']),
            'email' => isset($validated['email']) && trim((string) $validated['email']) !== '' ? trim((string) $validated['email']) : null,
            'notes' => $validated['notes'] ?? null,
        ]);

        return response()->json([
            'message' => 'Cliente de Barber El Valle registrado correctamente.',
            'data' => $this->enrichClients(collect([$client]))->first(),
        ], Response::HTTP_CREATED);
    }

    public function clientsUpdate(Request $request, ElValleClient $client): JsonResponse
    {
        if ($denied = $this->ensureAccess($request)) {
            return $denied;
        }

        $validated = $request->validate([
            'name' => ['sometimes', 'required', 'string', 'max:255'],
            'phone' => ['sometimes', 'required', 'string', 'max:30', Rule::unique('el_valle_clients', 'phone')->ignore($client->id)],
            'email' => ['nullable', 'email', 'max:255'],
            'notes' => ['nullable', 'string', 'max:500'],
        ], [
            'phone.unique' => 'Ya existe otro cliente en Barber El Valle con ese número de teléfono.',
        ]);

        $client->update($validated);

        return response()->json([
            'message' => 'Cliente actualizado correctamente.',
            'data' => $this->enrichClients(collect([$client->fresh()]))->first(),
        ]);
    }

    public function clientsDestroy(Request $request, ElValleClient $client): JsonResponse
    {
        if ($denied = $this->ensureAccess($request)) {
            return $denied;
        }

        if ($client->appointments()->exists()) {
            return response()->json([
                'message' => 'No se puede eliminar un cliente que ya tiene citas registradas en Barber El Valle.',
            ], Response::HTTP_CONFLICT);
        }

        $client->delete();

        return response()->json([
            'message' => 'Cliente eliminado correctamente.',
        ]);
    }

    // ==================== SERVICIOS EL VALLE ====================

    public function servicesIndex(Request $request): JsonResponse
    {
        if ($denied = $this->ensureAccess($request)) {
            return $denied;
        }

        return response()->json([
            'data' => ElValleService::query()->orderBy('name')->get(),
        ]);
    }

    public function servicesStore(Request $request): JsonResponse
    {
        if ($denied = $this->ensureAccess($request)) {
            return $denied;
        }

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'duration_minutes' => ['required', 'integer', 'min:5', 'max:480'],
            'price' => ['required', 'numeric', 'min:0'],
            'is_active' => ['nullable', 'boolean'],
        ]);

        $service = ElValleService::create([
            'name' => trim($validated['name']),
            'duration_minutes' => (int) $validated['duration_minutes'],
            'price' => round((float) $validated['price'], 2),
            'is_active' => array_key_exists('is_active', $validated) ? (bool) $validated['is_active'] : true,
        ]);

        return response()->json([
            'message' => 'Servicio de Barber El Valle creado correctamente.',
            'data' => $service,
        ], Response::HTTP_CREATED);
    }

    public function servicesUpdate(Request $request, ElValleService $service): JsonResponse
    {
        if ($denied = $this->ensureAccess($request)) {
            return $denied;
        }

        $validated = $request->validate([
            'name' => ['sometimes', 'required', 'string', 'max:255'],
            'duration_minutes' => ['sometimes', 'required', 'integer', 'min:5', 'max:480'],
            'price' => ['sometimes', 'required', 'numeric', 'min:0'],
            'is_active' => ['nullable', 'boolean'],
        ]);

        $service->update($validated);

        return response()->json([
            'message' => 'Servicio actualizado correctamente.',
            'data' => $service->fresh(),
        ]);
    }

    public function servicesDestroy(Request $request, ElValleService $service): JsonResponse
    {
        if ($denied = $this->ensureAccess($request)) {
            return $denied;
        }

        if ($service->appointments()->exists()) {
            return response()->json([
                'message' => 'No se puede eliminar un servicio con citas registradas en Barber El Valle.',
            ], Response::HTTP_CONFLICT);
        }

        $service->delete();

        return response()->json([
            'message' => 'Servicio eliminado correctamente.',
        ]);
    }

    // ==================== HELPERS ====================

    /**
     * @param  array<string, mixed>  $data
     * @return array{client: ElValleClient, services: Collection<int, ElValleService>, total_duration_minutes: int, total_price: float, date: string, start_time: string, end_time: string}
     */
    private function validateAndPrepareAppointment(array $data, ?int $ignoreAppointmentId = null): array
    {
        $dateCarbon = Carbon::parse((string) $data['date'])->startOfDay();
        $date = $dateCarbon->toDateString();

        if (! $dateCarbon->isSaturday()) {
            throw ValidationException::withMessages([
                'date' => ['Barber El Valle opera únicamente los días sábados. Selecciona un sábado en el calendario.'],
            ]);
        }

        if (! empty($data['client_id'])) {
            $client = ElValleClient::findOrFail((int) $data['client_id']);
        } else {
            $cPayload = $data['client'] ?? [];
            $phone = trim((string) ($cPayload['phone'] ?? ''));
            $name = trim((string) ($cPayload['name'] ?? ''));
            $email = isset($cPayload['email']) && trim((string) $cPayload['email']) !== ''
                ? trim((string) $cPayload['email'])
                : null;

            $client = ElValleClient::firstOrCreate(
                ['phone' => $phone],
                ['name' => $name, 'email' => $email]
            );
        }

        $serviceIds = ! empty($data['service_ids']) && is_array($data['service_ids'])
            ? array_values(array_unique(array_map('intval', $data['service_ids'])))
            : (! empty($data['service_id']) ? [(int) $data['service_id']] : []);

        if ($serviceIds === []) {
            throw ValidationException::withMessages([
                'service_ids' => ['Selecciona al menos un servicio para la cita.'],
            ]);
        }

        $services = ElValleService::whereIn('id', $serviceIds)->get()->values();
        if ($services->count() !== count($serviceIds)) {
            throw ValidationException::withMessages([
                'service_ids' => ['Alguno de los servicios seleccionados no existe.'],
            ]);
        }

        $totalDuration = (int) $services->sum('duration_minutes');
        $totalPrice = round((float) $services->sum(fn (ElValleService $s) => (float) $s->price), 2);

        $startTime = $this->normalizeTime((string) $data['start_time']);
        $startCarbon = Carbon::createFromFormat('Y-m-d H:i:s', "{$date} {$startTime}");
        $endCarbon = $startCarbon->copy()->addMinutes($totalDuration);

        $shiftStart = Carbon::createFromFormat('Y-m-d H:i:s', "{$date} ".self::SATURDAY_START);
        $shiftEnd = Carbon::createFromFormat('Y-m-d H:i:s', "{$date} ".self::SATURDAY_END);

        if ($startCarbon->lt($shiftStart) || $endCarbon->gt($shiftEnd)) {
            throw ValidationException::withMessages([
                'start_time' => ['La cita está fuera del horario de sábado de Barber El Valle (09:00 – 22:00).'],
            ]);
        }

        $endTime = $endCarbon->format('H:i:s');

        $hasOverlap = ElValleAppointment::query()
            ->whereDate('date', $date)
            ->where('status', '!=', ElValleAppointment::STATUS_CANCELADA)
            ->when($ignoreAppointmentId !== null, fn ($q) => $q->where('id', '!=', $ignoreAppointmentId))
            ->where('start_time', '<', $endTime)
            ->where('end_time', '>', $startTime)
            ->exists();

        if ($hasOverlap) {
            throw ValidationException::withMessages([
                'start_time' => ['Ya existe una cita activa en Barber El Valle que se empalma con ese horario.'],
            ]);
        }

        return [
            'client' => $client,
            'services' => $services,
            'total_duration_minutes' => $totalDuration,
            'total_price' => $totalPrice,
            'date' => $date,
            'start_time' => $startTime,
            'end_time' => $endTime,
        ];
    }

    /**
     * @param  Collection<int, ElValleAppointment>  $dayAppts
     * @return array<string, mixed>
     */
    private function computeSaturdayStats(Carbon $sat, Collection $dayAppts): array
    {
        $workingMinutes = 780; // 09:00 a 22:00 = 13 horas
        $revenue = 0.0;
        $completedCount = 0;
        $revenueCount = 0;
        $bookedMinutes = 0;

        foreach ($dayAppts as $appt) {
            if ($appt->status === ElValleAppointment::STATUS_COMPLETADA) {
                $completedCount++;
            }

            if (in_array($appt->status, [ElValleAppointment::STATUS_CONFIRMADA, ElValleAppointment::STATUS_COMPLETADA], true)) {
                $revenueCount++;
                $price = (float) $appt->total_price;
                $discount = $appt->discount_applied
                    ? min($price, max(0.0, (float) $appt->discount_amount))
                    : 0.0;
                $revenue += max(0.0, $price - $discount);
            }

            $sMin = $this->timeToMinutes($appt->start_time);
            $eMin = max($sMin, $this->timeToMinutes($appt->end_time));
            $bookedMinutes += ($eMin - $sMin);
        }

        $bookedMinutes = min($workingMinutes, $bookedMinutes);
        $freeMinutes = max(0, $workingMinutes - $bookedMinutes);

        return [
            'date' => $sat->toDateString(),
            'appointments_count' => $revenueCount,
            'completed_count' => $completedCount,
            'daily_revenue' => number_format($revenue, 2, '.', ''),
            'working_hours' => 13.0,
            'booked_hours' => round($bookedMinutes / 60, 1),
            'free_hours' => round($freeMinutes / 60, 1),
            'occupancy_rate' => round(($bookedMinutes / $workingMinutes) * 100, 1),
        ];
    }

    /**
     * @param  Collection<int, ElValleClient>  $clients
     * @return Collection<int, array<string, mixed>>
     */
    private function enrichClients(Collection $clients): Collection
    {
        if ($clients->isEmpty()) {
            return collect();
        }

        $clientIds = $clients->pluck('id')->all();
        $today = now()->startOfDay();
        $todayStr = $today->toDateString();
        $windowStart = $today->copy()->subDays(self::LOYALTY_WINDOW_DAYS)->toDateString();

        $byClient = ElValleAppointment::query()
            ->whereIn('client_id', $clientIds)
            ->orderBy('date')
            ->orderBy('id')
            ->get(['id', 'client_id', 'date', 'status', 'discount_applied'])
            ->groupBy('client_id');

        return $clients->map(function (ElValleClient $client) use ($byClient, $today, $todayStr, $windowStart) {
            /** @var Collection<int, ElValleAppointment> $all */
            $all = $byClient->get($client->id, collect());
            $active = $all->filter(fn (ElValleAppointment $a) => $a->status !== ElValleAppointment::STATUS_CANCELADA);
            $completed = $active->filter(fn (ElValleAppointment $a) => $a->status === ElValleAppointment::STATUS_COMPLETADA);
            $lastCompleted = $completed->last();
            $lastVisitDate = $lastCompleted?->date?->toDateString();

            $hasUpcoming = $active->contains(fn (ElValleAppointment $a) => $a->date?->toDateString() >= $todayStr
                && in_array($a->status, [ElValleAppointment::STATUS_PENDIENTE, ElValleAppointment::STATUS_CONFIRMADA], true));

            $daysSince = $lastVisitDate !== null
                ? max(0, (int) Carbon::parse($lastVisitDate)->startOfDay()->diffInDays($today, false))
                : null;

            $isInactive = $daysSince !== null && $daysSince > self::INACTIVE_DAYS_THRESHOLD && ! $hasUpcoming;

            $lastCancelled = $all->filter(fn (ElValleAppointment $a) => $a->status === ElValleAppointment::STATUS_CANCELADA)->last();
            $lastCancelledDate = $lastCancelled?->date?->toDateString();
            $hasCancelledNoReschedule = $lastCancelledDate !== null
                && ! $hasUpcoming
                && ($lastVisitDate === null || $lastCancelledDate >= $lastVisitDate);

            $discounted = $active->filter(fn (ElValleAppointment $a) => (bool) $a->discount_applied);
            $lastDiscounted = $discounted->last();
            $lastDiscountedDate = $lastDiscounted?->date?->toDateString();

            $recentCompleted = $completed->filter(function (ElValleAppointment $a) use ($windowStart, $lastDiscounted, $lastDiscountedDate) {
                $d = $a->date?->toDateString();
                if (! $d || $d < $windowStart) {
                    return false;
                }
                if ($lastDiscounted && $lastDiscountedDate) {
                    if ($d < $lastDiscountedDate) {
                        return false;
                    }
                    if ($d === $lastDiscountedDate && $a->id <= $lastDiscounted->id) {
                        return false;
                    }
                }

                return true;
            })->count();

            return array_merge($client->toArray(), [
                'completed_appointments_count' => $completed->count(),
                'recent_completed_count' => $recentCompleted,
                'loyalty_goal' => self::LOYALTY_REQUIRED_COMPLETED,
                'has_loyalty_coupon' => $recentCompleted >= self::LOYALTY_REQUIRED_COMPLETED,
                'last_appointment_date' => $lastVisitDate,
                'days_since_last_visit' => $daysSince,
                'is_inactive' => $isInactive,
                'last_cancelled_date' => $lastCancelledDate,
                'has_unrescheduled_cancellation' => $hasCancelledNoReschedule,
                'needs_follow_up' => $isInactive || $hasCancelledNoReschedule,
            ]);
        })->values();
    }

    private function normalizeTime(string $time): string
    {
        $trimmed = trim($time);
        if (preg_match('/^\d{2}:\d{2}$/', $trimmed) === 1) {
            return "{$trimmed}:00";
        }

        return Carbon::parse($trimmed)->format('H:i:s');
    }

    private function timeToMinutes(string $time): int
    {
        $parts = explode(':', $time);

        return ((int) ($parts[0] ?? 0)) * 60 + ((int) ($parts[1] ?? 0));
    }
}
