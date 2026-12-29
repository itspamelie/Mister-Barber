<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Client\StoreClientRequest;
use App\Http\Requests\Client\UpdateClientRequest;
use App\Models\Appointment;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Symfony\Component\HttpFoundation\Response;

class ClientController extends Controller
{
    public const LOYALTY_REQUIRED_COMPLETED = 5; // Más de 4 citas completadas en un mes (30 días)
    public const LOYALTY_WINDOW_DAYS = 30;
    public const INACTIVE_DAYS_THRESHOLD = 30;

    public function index(Request $request): JsonResponse
    {
        Appointment::completePastAppointments();

        /** @var User $authUser */
        $authUser = $request->user();
        $search = trim((string) $request->query('search', ''));
        $filter = trim((string) $request->query('filter', 'all'));

        $barberId = null;
        if ($authUser->isBarbero()) {
            $barberId = $authUser->barber?->id;
            if (! $barberId) {
                return response()->json([
                    'data' => [],
                    'counts' => [
                        'all' => 0,
                        'loyalty' => 0,
                        'inactive' => 0,
                        'cancelled' => 0,
                        'followup' => 0,
                        'active' => 0,
                        'no_visits' => 0,
                    ],
                    'meta' => ['current_page' => 1, 'last_page' => 1, 'per_page' => 20, 'total' => 0, 'from' => 0, 'to' => 0],
                ]);
            }
        }

        $clients = User::query()
            ->where('role', User::ROLE_CLIENTE)
            ->where('is_walkin', false)
            ->when($barberId !== null, function ($query) use ($barberId, $authUser) {
                $query->where(function ($scoped) use ($barberId, $authUser) {
                    $scoped->whereHas('clientAppointments', fn ($appts) => $appts->where('barber_id', $barberId))
                        ->orWhere('created_by', $authUser->id);
                });
            })
            ->when($search !== '', function ($query) use ($search) {
                $query->where(function ($nested) use ($search) {
                    $nested->where('name', 'like', "%{$search}%")
                        ->orWhere('phone', 'like', "%{$search}%")
                        ->orWhere('email', 'like', "%{$search}%");
                });
            })
            ->orderBy('name')
            ->get();

        $enriched = $this->enrichClientsWithMetrics($clients, $barberId);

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

        if ($request->filled('per_page')) {
            $perPage = max(1, min(100, (int) $request->query('per_page', 20)));
            $total = $filtered->count();
            $lastPage = max(1, (int) ceil($total / $perPage));
            $currentPage = max(1, min($lastPage, (int) $request->query('page', 1)));
            $offset = ($currentPage - 1) * $perPage;
            $slice = $filtered->slice($offset, $perPage)->values();

            return response()->json([
                'data' => $slice,
                'meta' => [
                    'current_page' => $currentPage,
                    'last_page' => $lastPage,
                    'per_page' => $perPage,
                    'total' => $total,
                    'from' => $total > 0 ? $offset + 1 : 0,
                    'to' => $total > 0 ? $offset + $slice->count() : 0,
                ],
                'counts' => $counts,
            ]);
        }

        return response()->json([
            'data' => $filtered,
            'counts' => $counts,
        ]);
    }

    public function store(StoreClientRequest $request): JsonResponse
    {
        $validated = $request->validated();

        $client = User::create([
            'name' => trim($validated['name']),
            'phone' => trim($validated['phone']),
            'email' => isset($validated['email']) && trim((string) $validated['email']) !== ''
                ? trim((string) $validated['email'])
                : null,
            'password' => null,
            'role' => User::ROLE_CLIENTE,
            'created_by' => $request->user()?->id,
        ]);

        $barberId = $request->user()?->isBarbero() ? $request->user()->barber?->id : null;
        $enriched = $this->enrichClientsWithMetrics(collect([$client]), $barberId)->first();

        return response()->json([
            'message' => 'Cliente registrado correctamente.',
            'data' => $enriched,
        ], Response::HTTP_CREATED);
    }

    public function show(Request $request, User $client): JsonResponse
    {
        if (! $client->isCliente() || $client->is_walkin) {
            return response()->json([
                'message' => 'El usuario especificado no es un cliente.',
            ], Response::HTTP_NOT_FOUND);
        }

        /** @var User $authUser */
        $authUser = $request->user();
        $barberId = $authUser->isBarbero() ? $authUser->barber?->id : null;

        if (! $this->canAccessClient($authUser, $client)) {
            return response()->json([
                'message' => 'No tienes permisos para ver este cliente.',
            ], Response::HTTP_FORBIDDEN);
        }

        $client->load([
            'clientAppointments' => fn ($query) => $query
                ->when($barberId !== null, fn ($q) => $q->where('barber_id', $barberId))
                ->with(['barber', 'service', 'services'])
                ->latest('date')
                ->limit(30),
        ]);
        $metrics = $this->enrichClientsWithMetrics(collect([$client]), $barberId)->first();
        $metrics['client_appointments'] = $client->clientAppointments;

        return response()->json([
            'data' => $metrics,
        ]);
    }

    public function update(UpdateClientRequest $request, User $client): JsonResponse
    {
        if (! $client->isCliente() || $client->is_walkin) {
            return response()->json([
                'message' => 'El usuario especificado no es un cliente.',
            ], Response::HTTP_NOT_FOUND);
        }

        /** @var User $authUser */
        $authUser = $request->user();
        if (! $this->canAccessClient($authUser, $client)) {
            return response()->json([
                'message' => 'No tienes permisos para modificar este cliente.',
            ], Response::HTTP_FORBIDDEN);
        }

        $client->update($request->validated());
        $barberId = $authUser->isBarbero() ? $authUser->barber?->id : null;
        $enriched = $this->enrichClientsWithMetrics(collect([$client->fresh()]), $barberId)->first();

        return response()->json([
            'message' => 'Cliente actualizado correctamente.',
            'data' => $enriched,
        ]);
    }

    public function destroy(User $client): JsonResponse
    {
        if (! $client->isCliente() || $client->is_walkin) {
            return response()->json([
                'message' => 'El usuario especificado no es un cliente.',
            ], Response::HTTP_NOT_FOUND);
        }

        if ($client->clientAppointments()->exists()) {
            return response()->json([
                'message' => 'No se puede eliminar un cliente con historial de citas.',
            ], Response::HTTP_CONFLICT);
        }

        $client->delete();

        return response()->json([
            'message' => 'Cliente eliminado correctamente.',
        ]);
    }

    private function canAccessClient(User $authUser, User $client): bool
    {
        if ($authUser->isAdmin() || $authUser->isRecepcionista()) {
            return true;
        }

        if (! $authUser->isBarbero()) {
            return false;
        }

        if ((int) $client->created_by === $authUser->id) {
            return true;
        }

        $barberId = $authUser->barber?->id;
        if (! $barberId) {
            return false;
        }

        return $client->clientAppointments()->where('barber_id', $barberId)->exists();
    }

    /**
     * Enriquece los clientes con métricas de última visita, inactividad (> 30 días)
     * y elegibilidad de cupón de fidelidad (> 4 citas completadas en los últimos 30 días).
     *
     * @param  Collection<int, User>  $clients
     * @return Collection<int, array<string, mixed>>
     */
    private function enrichClientsWithMetrics(Collection $clients, ?int $barberId = null): Collection
    {
        if ($clients->isEmpty()) {
            return collect();
        }

        $clientIds = $clients->pluck('id')->all();
        $today = now()->startOfDay();
        $todayStr = $today->toDateString();
        $windowStart = $today->copy()->subDays(self::LOYALTY_WINDOW_DAYS)->toDateString();

        $appointmentsByClient = Appointment::query()
            ->whereIn('client_id', $clientIds)
            ->when($barberId !== null, fn ($q) => $q->where('barber_id', $barberId))
            ->orderBy('date')
            ->orderBy('id')
            ->get(['id', 'client_id', 'date', 'status', 'discount_applied'])
            ->groupBy('client_id');

        return $clients->map(function (User $client) use ($appointmentsByClient, $today, $todayStr, $windowStart) {
            /** @var Collection<int, Appointment> $allAppts */
            $allAppts = $appointmentsByClient->get($client->id, collect());
            $appts = $allAppts->filter(fn (Appointment $a) => $a->status !== Appointment::STATUS_CANCELADA);

            $completed = $appts->filter(fn (Appointment $a) => $a->status === Appointment::STATUS_COMPLETADA);
            $completedCount = $completed->count();

            /** @var Appointment|null $lastCompleted */
            $lastCompleted = $completed->last();
            $lastVisitDate = $lastCompleted?->date?->toDateString();

            $hasUpcomingAppointment = $appts->contains(function (Appointment $a) use ($todayStr) {
                $apptDate = $a->date?->toDateString();

                return $apptDate !== null
                    && $apptDate >= $todayStr
                    && in_array($a->status, [Appointment::STATUS_PENDIENTE, Appointment::STATUS_CONFIRMADA], true);
            });

            $daysSinceLastVisit = null;
            if ($lastVisitDate !== null) {
                $diff = (int) Carbon::parse($lastVisitDate)->startOfDay()->diffInDays($today, false);
                $daysSinceLastVisit = max(0, $diff);
            }

            $isInactive = $daysSinceLastVisit !== null
                && $daysSinceLastVisit > self::INACTIVE_DAYS_THRESHOLD
                && ! $hasUpcomingAppointment;

            /** @var Appointment|null $lastCancelled */
            $lastCancelled = $allAppts
                ->filter(fn (Appointment $a) => $a->status === Appointment::STATUS_CANCELADA)
                ->last();
            $lastCancelledDate = $lastCancelled?->date?->toDateString();

            // Canceló una cita y no ha regresado a cortarse (sin visitas posteriores ni cita futura activa)
            $hasUnrescheduledCancellation = $lastCancelledDate !== null
                && ! $hasUpcomingAppointment
                && ($lastVisitDate === null || $lastCancelledDate >= $lastVisitDate);

            $needsFollowUp = $isInactive || $hasUnrescheduledCancellation;
            $followUpReason = $hasUnrescheduledCancellation
                ? 'cancelled_no_reschedule'
                : ($isInactive ? 'inactive' : null);

            $discountedAppts = $appts->filter(fn (Appointment $a) => (bool) $a->discount_applied);
            /** @var Appointment|null $lastDiscounted */
            $lastDiscounted = $discountedAppts->last();
            $lastDiscountedDate = $lastDiscounted?->date?->toDateString();

            $recentCompletedCount = $completed->filter(function (Appointment $appt) use ($windowStart, $lastDiscounted, $lastDiscountedDate) {
                $apptDate = $appt->date?->toDateString();
                if (! $apptDate || $apptDate < $windowStart) {
                    return false;
                }

                if ($lastDiscounted !== null && $lastDiscountedDate !== null) {
                    if ($apptDate < $lastDiscountedDate) {
                        return false;
                    }
                    if ($apptDate === $lastDiscountedDate && $appt->id <= $lastDiscounted->id) {
                        return false;
                    }
                }

                return true;
            })->count();

            $hasLoyaltyCoupon = $recentCompletedCount >= self::LOYALTY_REQUIRED_COMPLETED;

            return array_merge($client->toArray(), [
                'completed_appointments_count' => $completedCount,
                'recent_completed_count' => $recentCompletedCount,
                'loyalty_goal' => self::LOYALTY_REQUIRED_COMPLETED,
                'has_loyalty_coupon' => $hasLoyaltyCoupon,
                'loyalty_discounts_used_count' => $discountedAppts->count(),
                'last_appointment_date' => $lastVisitDate,
                'days_since_last_visit' => $daysSinceLastVisit,
                'is_inactive' => $isInactive,
                'last_cancelled_date' => $lastCancelledDate,
                'has_upcoming_appointment' => $hasUpcomingAppointment,
                'has_unrescheduled_cancellation' => $hasUnrescheduledCancellation,
                'needs_follow_up' => $needsFollowUp,
                'follow_up_reason' => $followUpReason,
            ]);
        })->values();
    }
}
