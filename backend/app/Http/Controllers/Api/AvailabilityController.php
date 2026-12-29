<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Appointment\AvailabilityRequest;
use App\Models\Barber;
use App\Models\Service;
use App\Services\AppointmentAvailabilityService;
use Illuminate\Http\JsonResponse;

class AvailabilityController extends Controller
{
    public function __construct(
        private readonly AppointmentAvailabilityService $availabilityService
    ) {}

    public function index(AvailabilityRequest $request): JsonResponse
    {
        $validated = $request->validated();

        $barber = Barber::findOrFail($validated['barber_id']);
        $serviceIds = $validated['service_ids'] ?? [$validated['service_id']];
        $servicesById = Service::whereIn('id', $serviceIds)->get()->keyBy('id');
        $orderedServices = collect($serviceIds)
            ->map(fn ($id) => $servicesById->get((int) $id))
            ->filter()
            ->values();

        $stepMinutes = (int) ($validated['step_minutes'] ?? 15);
        $ignoreId = isset($validated['ignore_appointment_id'])
            ? (int) $validated['ignore_appointment_id']
            : null;

        $result = $this->availabilityService->getAvailability(
            barber: $barber,
            date: $validated['date'],
            services: $orderedServices,
            stepMinutes: $stepMinutes,
            ignoreAppointmentId: $ignoreId
        );

        // Si un barbero consulta horarios libres de OTRO barbero para agendarle una cita,
        // ocultar el detalle de citas ocupadas y exponer únicamente los espacios libres.
        $authUser = $request->user();
        if ($authUser && $authUser->isBarbero() && (int) $authUser->barber?->id !== (int) $barber->id) {
            $result['occupied_slots'] = [];
        }

        return response()->json([
            'data' => $result,
        ]);
    }
}
