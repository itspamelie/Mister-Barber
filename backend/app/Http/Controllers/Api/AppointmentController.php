<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Appointment\StoreAppointmentRequest;
use App\Http\Requests\Appointment\UpdateAppointmentRequest;
use App\Models\Appointment;
use App\Models\Barber;
use App\Models\Service;
use App\Models\User;
use App\Services\AppointmentAvailabilityService;
use App\Services\NotificationDispatchService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\Response;

class AppointmentController extends Controller
{
    private const DEFAULT_RELATIONS = [
        'client:id,name,phone,email',
        'barber:id,name,phone,photo_path',
        'service',
        'services',
        'creator:id,name,role',
    ];

    public function __construct(
        private readonly AppointmentAvailabilityService $availabilityService,
        private readonly NotificationDispatchService $notificationDispatchService
    ) {}

    public function index(Request $request): JsonResponse
    {
        Appointment::completePastAppointments();

        /** @var User $user */
        $user = $request->user();

        $query = Appointment::query()
            ->with(self::DEFAULT_RELATIONS)
            ->orderBy('date')
            ->orderBy('start_time');

        if ($user->isBarbero()) {
            $barberId = $user->barber?->id;
            if (! $barberId) {
                return response()->json(['data' => []]);
            }
            $query->where('barber_id', $barberId);
        } elseif ($request->filled('barber_id')) {
            $query->where('barber_id', (int) $request->query('barber_id'));
        }

        if ($request->filled('date')) {
            $query->whereDate('date', $request->query('date'));
        }

        if ($request->filled('date_from')) {
            $query->whereDate('date', '>=', $request->query('date_from'));
        }

        if ($request->filled('date_to')) {
            $query->whereDate('date', '<=', $request->query('date_to'));
        }

        if ($request->filled('client_id')) {
            $query->where('client_id', (int) $request->query('client_id'));
        }

        if ($request->filled('status')) {
            $query->where('status', $request->query('status'));
        }

        return response()->json([
            'data' => $query->get(),
        ]);
    }

    public function store(StoreAppointmentRequest $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        $payload = $request->validated();

        // Los barberos pueden agendar citas para sí mismos o para cualquier otro barbero activo
        // (sin poder ver ni modificar las citas ya agendadas de los demás barberos).
        if ($user->isBarbero()) {
            $ownBarber = $user->barber;

            if (empty($payload['barber_id'])) {
                if (! $ownBarber) {
                    return response()->json([
                        'message' => 'Tu cuenta no tiene un perfil de barbero asociado.',
                    ], Response::HTTP_FORBIDDEN);
                }
                $payload['barber_id'] = $ownBarber->id;
            }
        } elseif (empty($payload['barber_id'])) {
            throw ValidationException::withMessages([
                'barber_id' => ['Debe seleccionar un barbero para la cita.'],
            ]);
        }

        $appointment = DB::transaction(function () use ($payload, $user) {
            Barber::whereKey($payload['barber_id'])->lockForUpdate()->first();

            $prepared = $this->availabilityService->validateAndPrepare($payload);
            $discount = $this->normalizeDiscountPayload($payload, $prepared['total_price']);

            $created = Appointment::create([
                'client_id' => $prepared['client']->id,
                'barber_id' => $prepared['barber']->id,
                'service_id' => $prepared['service']->id,
                'date' => $prepared['date'],
                'start_time' => $prepared['start_time'],
                'end_time' => $prepared['end_time'],
                'status' => $payload['status'] ?? Appointment::STATUS_CONFIRMADA,
                'discount_applied' => $discount['discount_applied'],
                'discount_amount' => $discount['discount_amount'],
                'discount_reason' => $discount['discount_reason'],
                'notes' => $payload['notes'] ?? null,
                'created_by' => $user->id,
            ]);

            $this->syncAppointmentServices($created, $prepared['services']);

            return $created;
        });

        $appointment->load(self::DEFAULT_RELATIONS);

        $this->notificationDispatchService->syncAfterAppointmentChange(
            $appointment->id,
            $appointment->date->toDateString(),
            $appointment->status,
            $appointment->client_id,
            $appointment->barber?->user_id
        );

        return response()->json([
            'message' => 'Cita agendada correctamente.',
            'data' => $appointment,
        ], Response::HTTP_CREATED);
    }

    public function show(Request $request, Appointment $appointment): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        if (! $this->canManageAppointment($user, $appointment)) {
            return response()->json([
                'message' => 'No tienes permisos para ver esta cita.',
            ], Response::HTTP_FORBIDDEN);
        }

        $appointment->load(self::DEFAULT_RELATIONS);

        return response()->json([
            'data' => $appointment,
        ]);
    }

    public function update(UpdateAppointmentRequest $request, Appointment $appointment): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        if (! $this->canManageAppointment($user, $appointment)) {
            return response()->json([
                'message' => 'No tienes permisos para modificar esta cita.',
            ], Response::HTTP_FORBIDDEN);
        }

        $validated = $request->validated();

        if ($user->isBarbero() && isset($validated['barber_id']) && (int) $validated['barber_id'] !== $user->barber?->id) {
            return response()->json([
                'message' => 'Un barbero no puede reasignar citas a otro barbero.',
            ], Response::HTTP_FORBIDDEN);
        }

        $appointment->load(['service', 'services']);

        $targetStatus = $validated['status'] ?? $appointment->status;
        $schedulingFieldsChanged = array_key_exists('client_id', $validated)
            || array_key_exists('barber_id', $validated)
            || array_key_exists('service_id', $validated)
            || array_key_exists('service_ids', $validated)
            || array_key_exists('date', $validated)
            || array_key_exists('start_time', $validated);
        $isReactivating = $appointment->status === Appointment::STATUS_CANCELADA
            && $targetStatus !== Appointment::STATUS_CANCELADA;

        $updated = DB::transaction(function () use ($appointment, $validated, $targetStatus, $schedulingFieldsChanged, $isReactivating) {
            if ($targetStatus === Appointment::STATUS_CANCELADA && ! $schedulingFieldsChanged) {
                $appointment->update([
                    'status' => Appointment::STATUS_CANCELADA,
                    'notes' => array_key_exists('notes', $validated) ? $validated['notes'] : $appointment->notes,
                ]);

                return $appointment->fresh();
            }

            if ($schedulingFieldsChanged || $isReactivating) {
                $existingServiceIds = $appointment->services->isNotEmpty()
                    ? $appointment->services->pluck('id')->all()
                    : [$appointment->service_id];

                $merged = [
                    'client_id' => $validated['client_id'] ?? $appointment->client_id,
                    'barber_id' => $validated['barber_id'] ?? $appointment->barber_id,
                    'service_id' => $validated['service_id'] ?? $existingServiceIds[0],
                    'service_ids' => $validated['service_ids'] ?? $existingServiceIds,
                    'date' => $validated['date'] ?? $appointment->date->toDateString(),
                    'start_time' => $validated['start_time'] ?? $appointment->start_time,
                ];

                Barber::whereKey($merged['barber_id'])->lockForUpdate()->first();

                $prepared = $this->availabilityService->validateAndPrepare($merged, $appointment->id);
                $discount = $this->mergeDiscountPayload($appointment, $validated, $prepared['total_price']);

                $appointment->update([
                    'client_id' => $prepared['client']->id,
                    'barber_id' => $prepared['barber']->id,
                    'service_id' => $prepared['service']->id,
                    'date' => $prepared['date'],
                    'start_time' => $prepared['start_time'],
                    'end_time' => $prepared['end_time'],
                    'status' => $targetStatus,
                    'discount_applied' => $discount['discount_applied'],
                    'discount_amount' => $discount['discount_amount'],
                    'discount_reason' => $discount['discount_reason'],
                    'notes' => array_key_exists('notes', $validated) ? $validated['notes'] : $appointment->notes,
                ]);

                $this->syncAppointmentServices($appointment, $prepared['services']);
            } else {
                $servicePrice = (float) $appointment->total_price;
                $discount = $this->mergeDiscountPayload($appointment, $validated, $servicePrice);

                $appointment->update([
                    'status' => $targetStatus,
                    'discount_applied' => $discount['discount_applied'],
                    'discount_amount' => $discount['discount_amount'],
                    'discount_reason' => $discount['discount_reason'],
                    'notes' => array_key_exists('notes', $validated) ? $validated['notes'] : $appointment->notes,
                ]);
            }

            return $appointment->fresh();
        });

        $updated->load(self::DEFAULT_RELATIONS);

        $this->notificationDispatchService->syncAfterAppointmentChange(
            $updated->id,
            $updated->date->toDateString(),
            $updated->status,
            $updated->client_id,
            $updated->barber?->user_id
        );

        return response()->json([
            'message' => 'Cita actualizada correctamente.',
            'data' => $updated,
        ]);
    }

    public function cancel(Request $request, Appointment $appointment): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        if (! $this->canManageAppointment($user, $appointment)) {
            return response()->json([
                'message' => 'No tienes permisos para cancelar esta cita.',
            ], Response::HTTP_FORBIDDEN);
        }

        $appointment->update([
            'status' => Appointment::STATUS_CANCELADA,
            'notes' => $request->filled('notes') ? $request->string('notes')->toString() : $appointment->notes,
        ]);

        $appointment->load(self::DEFAULT_RELATIONS);

        $this->notificationDispatchService->syncAfterAppointmentChange(
            $appointment->id,
            $appointment->date->toDateString(),
            Appointment::STATUS_CANCELADA,
            $appointment->client_id,
            $appointment->barber?->user_id
        );

        return response()->json([
            'message' => 'Cita cancelada correctamente.',
            'data' => $appointment,
        ]);
    }

    public function destroy(Request $request, Appointment $appointment): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        if (! $this->canManageAppointment($user, $appointment)) {
            return response()->json([
                'message' => 'No tienes permisos para eliminar esta cita.',
            ], Response::HTTP_FORBIDDEN);
        }

        $appointmentId = $appointment->id;
        $appointmentDate = $appointment->date->toDateString();

        $appointment->delete();

        $this->notificationDispatchService->syncAfterAppointmentChange(
            $appointmentId,
            $appointmentDate,
            null
        );

        return response()->json([
            'message' => 'Cita eliminada correctamente.',
        ]);
    }

    private function canManageAppointment(User $user, Appointment $appointment): bool
    {
        if ($user->isAdmin() || $user->isRecepcionista()) {
            return true;
        }

        return $user->isBarbero() && $user->barber?->id === $appointment->barber_id;
    }

    /**
     * @param  Collection<int, Service>  $services
     */
    private function syncAppointmentServices(Appointment $appointment, Collection $services): void
    {
        $syncData = [];
        foreach ($services as $service) {
            $syncData[$service->id] = [
                'duration_minutes' => (int) $service->duration_minutes,
                'price' => $service->price,
            ];
        }

        $appointment->services()->sync($syncData);
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return array{discount_applied: bool, discount_amount: float, discount_reason: ?string}
     */
    private function normalizeDiscountPayload(array $payload, float $servicePrice): array
    {
        $applied = filter_var($payload['discount_applied'] ?? false, FILTER_VALIDATE_BOOLEAN);

        if (! $applied) {
            return [
                'discount_applied' => false,
                'discount_amount' => 0.0,
                'discount_reason' => null,
            ];
        }

        $rawAmount = max(0.0, (float) ($payload['discount_amount'] ?? 0));
        $clampedAmount = $servicePrice > 0 ? min($rawAmount, $servicePrice) : $rawAmount;
        $reason = isset($payload['discount_reason']) && trim((string) $payload['discount_reason']) !== ''
            ? trim((string) $payload['discount_reason'])
            : 'Cupón de fidelidad';

        return [
            'discount_applied' => true,
            'discount_amount' => round($clampedAmount, 2),
            'discount_reason' => $reason,
        ];
    }

    /**
     * @param  array<string, mixed>  $validated
     * @return array{discount_applied: bool, discount_amount: float, discount_reason: ?string}
     */
    private function mergeDiscountPayload(Appointment $appointment, array $validated, float $servicePrice): array
    {
        $hasDiscountKeys = array_key_exists('discount_applied', $validated)
            || array_key_exists('discount_amount', $validated)
            || array_key_exists('discount_reason', $validated);

        if (! $hasDiscountKeys) {
            return [
                'discount_applied' => (bool) $appointment->discount_applied,
                'discount_amount' => (float) $appointment->discount_amount,
                'discount_reason' => $appointment->discount_reason,
            ];
        }

        return $this->normalizeDiscountPayload([
            'discount_applied' => array_key_exists('discount_applied', $validated)
                ? $validated['discount_applied']
                : $appointment->discount_applied,
            'discount_amount' => array_key_exists('discount_amount', $validated)
                ? $validated['discount_amount']
                : $appointment->discount_amount,
            'discount_reason' => array_key_exists('discount_reason', $validated)
                ? $validated['discount_reason']
                : $appointment->discount_reason,
        ], $servicePrice);
    }
}
