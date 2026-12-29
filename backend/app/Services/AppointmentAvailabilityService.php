<?php

namespace App\Services;

use App\Models\Appointment;
use App\Models\Barber;
use App\Models\BarberSchedule;
use App\Models\Holiday;
use App\Models\Service;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Validation\ValidationException;

class AppointmentAvailabilityService
{
    /**
     * Valida las reglas de negocio en orden estricto y calcula la hora de fin sumando
     * la duración de todos los servicios seleccionados.
     *
     * @param  array<string, mixed>  $data
     * @return array{client: User, barber: Barber, service: Service, services: Collection<int, Service>, total_duration_minutes: int, total_price: float, date: string, start_time: string, end_time: string}
     */
    public function validateAndPrepare(array $data, ?int $ignoreAppointmentId = null): array
    {
        // 1. Datos del cliente completos (cliente existente o quick-create)
        $client = $this->resolveClient($data);

        // 2. Día inhábil (recurrente por día y mes)
        $date = Carbon::parse($data['date'])->toDateString();
        $holiday = Holiday::findForDate($date);

        if ($holiday) {
            throw ValidationException::withMessages([
                'date' => ["No se pueden agendar citas el {$date} porque es día inhábil ({$holiday->reason})."],
            ]);
        }

        // 3. Barbero activo y servicios válidos
        $barber = Barber::find($data['barber_id']);

        if (! $barber || ! $barber->is_active) {
            throw ValidationException::withMessages([
                'barber_id' => ['El barbero seleccionado no está disponible o se encuentra inactivo.'],
            ]);
        }

        $serviceIds = ! empty($data['service_ids']) && is_array($data['service_ids'])
            ? array_values(array_unique(array_map('intval', $data['service_ids'])))
            : (! empty($data['service_id']) ? [(int) $data['service_id']] : []);

        if ($serviceIds === []) {
            throw ValidationException::withMessages([
                'service_ids' => ['Debe seleccionar al menos un servicio para la cita.'],
            ]);
        }

        $servicesById = Service::whereIn('id', $serviceIds)->get()->keyBy('id');
        $services = collect($serviceIds)
            ->map(fn (int $id) => $servicesById->get($id))
            ->filter()
            ->values();

        if ($services->count() !== count($serviceIds)) {
            throw ValidationException::withMessages([
                'service_ids' => ['Alguno de los servicios seleccionados no existe.'],
            ]);
        }

        if ($ignoreAppointmentId === null) {
            $inactive = $services->first(fn (Service $s) => ! $s->is_active);
            if ($inactive) {
                throw ValidationException::withMessages([
                    'service_ids' => ["El servicio \"{$inactive->name}\" se encuentra inactivo."],
                ]);
            }
        }

        $dayOfWeek = Carbon::createFromFormat('Y-m-d', $date)->dayOfWeek;
        $schedule = BarberSchedule::where('barber_id', $barber->id)
            ->where('day_of_week', $dayOfWeek)
            ->first();

        if (! $schedule || ! $schedule->is_working_day || ! $schedule->start_time || ! $schedule->end_time) {
            throw ValidationException::withMessages([
                'date' => ['El barbero no labora en el día seleccionado.'],
            ]);
        }

        // 4. Cálculo automático de duración (suma de todos los servicios)
        $totalDurationMinutes = (int) $services->sum('duration_minutes');
        $totalPrice = round((float) $services->sum(fn (Service $s) => (float) ($s->price ?? 0)), 2);

        $startTime = $this->normalizeTime($data['start_time']);
        $startCarbon = Carbon::createFromFormat('Y-m-d H:i:s', "{$date} {$startTime}");
        $endCarbon = $startCarbon->copy()->addMinutes($totalDurationMinutes);

        $scheduleStart = Carbon::createFromFormat('Y-m-d H:i:s', "{$date} ".$this->normalizeTime($schedule->start_time));
        $scheduleEnd = Carbon::createFromFormat('Y-m-d H:i:s', "{$date} ".$this->normalizeTime($schedule->end_time));

        if ($startCarbon->lt($scheduleStart) || $endCarbon->gt($scheduleEnd)) {
            throw ValidationException::withMessages([
                'start_time' => [
                    sprintf(
                        'La cita (%s - %s) está fuera del horario laboral del barbero (%s - %s).',
                        $startCarbon->format('H:i'),
                        $endCarbon->format('H:i'),
                        $scheduleStart->format('H:i'),
                        $scheduleEnd->format('H:i')
                    ),
                ],
            ]);
        }

        $endTime = $endCarbon->format('H:i:s');

        // 5. Prevención de colisiones (empalmes)
        $hasOverlap = Appointment::query()
            ->where('barber_id', $barber->id)
            ->whereDate('date', $date)
            ->where('status', '!=', Appointment::STATUS_CANCELADA)
            ->when($ignoreAppointmentId !== null, fn ($query) => $query->where('id', '!=', $ignoreAppointmentId))
            ->where('start_time', '<', $endTime)
            ->where('end_time', '>', $startTime)
            ->exists();

        if ($hasOverlap) {
            throw ValidationException::withMessages([
                'start_time' => ['El barbero ya tiene una cita activa que se empalma con el horario seleccionado.'],
            ]);
        }

        return [
            'client' => $client,
            'barber' => $barber,
            'service' => $services->first(),
            'services' => $services,
            'total_duration_minutes' => $totalDurationMinutes,
            'total_price' => $totalPrice,
            'date' => $date,
            'start_time' => $startTime,
            'end_time' => $endTime,
        ];
    }

    /**
     * Consulta los espacios disponibles para un barbero, fecha y uno o más servicios.
     *
     * @param  Service|Collection<int, Service>  $services
     * @return array<string, mixed>
     */
    public function getAvailability(
        Barber $barber,
        string $date,
        Service|Collection $services,
        int $stepMinutes = 15,
        ?int $ignoreAppointmentId = null
    ): array {
        $normalizedDate = Carbon::parse($date)->toDateString();
        $serviceCollection = $services instanceof Service ? collect([$services]) : $services->values();
        $primaryService = $serviceCollection->first();
        $totalDurationMinutes = (int) $serviceCollection->sum('duration_minutes');
        $totalPrice = round((float) $serviceCollection->sum(fn (Service $s) => (float) ($s->price ?? 0)), 2);

        $baseResponse = [
            'date' => $normalizedDate,
            'barber' => [
                'id' => $barber->id,
                'name' => $barber->name,
                'is_active' => $barber->is_active,
            ],
            'service' => [
                'id' => $primaryService?->id,
                'name' => $serviceCollection->pluck('name')->implode(' + '),
                'duration_minutes' => $totalDurationMinutes,
            ],
            'services' => $serviceCollection->map(fn (Service $s) => [
                'id' => $s->id,
                'name' => $s->name,
                'duration_minutes' => $s->duration_minutes,
                'price' => $s->price,
            ])->all(),
            'total_duration_minutes' => $totalDurationMinutes,
            'total_price' => number_format($totalPrice, 2, '.', ''),
            'working_hours' => null,
            'available' => false,
            'reason' => null,
            'slots' => [],
            'occupied_slots' => [],
        ];

        $holiday = Holiday::findForDate($normalizedDate);

        if ($holiday) {
            $baseResponse['reason'] = "Día inhábil: {$holiday->reason}";

            return $baseResponse;
        }

        if (! $barber->is_active) {
            $baseResponse['reason'] = 'El barbero se encuentra inactivo.';

            return $baseResponse;
        }

        if ($serviceCollection->isEmpty() || $totalDurationMinutes <= 0) {
            $baseResponse['reason'] = 'Debe seleccionar al menos un servicio.';

            return $baseResponse;
        }

        if ($ignoreAppointmentId === null) {
            $inactiveService = $serviceCollection->first(fn (Service $s) => ! $s->is_active);
            if ($inactiveService) {
                $baseResponse['reason'] = "El servicio \"{$inactiveService->name}\" se encuentra inactivo.";

                return $baseResponse;
            }
        }

        $dayOfWeek = Carbon::createFromFormat('Y-m-d', $normalizedDate)->dayOfWeek;
        $schedule = BarberSchedule::where('barber_id', $barber->id)
            ->where('day_of_week', $dayOfWeek)
            ->first();

        if (! $schedule || ! $schedule->is_working_day || ! $schedule->start_time || ! $schedule->end_time) {
            $baseResponse['reason'] = 'El barbero no labora este día.';

            return $baseResponse;
        }

        $scheduleStart = Carbon::createFromFormat('Y-m-d H:i:s', "{$normalizedDate} ".$this->normalizeTime($schedule->start_time));
        $scheduleEnd = Carbon::createFromFormat('Y-m-d H:i:s', "{$normalizedDate} ".$this->normalizeTime($schedule->end_time));

        $baseResponse['working_hours'] = [
            'start_time' => $scheduleStart->format('H:i'),
            'end_time' => $scheduleEnd->format('H:i'),
        ];

        $appointments = Appointment::query()
            ->where('barber_id', $barber->id)
            ->whereDate('date', $normalizedDate)
            ->where('status', '!=', Appointment::STATUS_CANCELADA)
            ->when($ignoreAppointmentId !== null, fn ($query) => $query->where('id', '!=', $ignoreAppointmentId))
            ->orderBy('start_time')
            ->get(['id', 'start_time', 'end_time', 'status']);

        $occupied = $appointments->map(function (Appointment $appointment) use ($normalizedDate) {
            $start = Carbon::createFromFormat('Y-m-d H:i:s', "{$normalizedDate} ".$this->normalizeTime($appointment->start_time));
            $end = Carbon::createFromFormat('Y-m-d H:i:s', "{$normalizedDate} ".$this->normalizeTime($appointment->end_time));

            return [
                'appointment_id' => $appointment->id,
                'start' => $start,
                'end' => $end,
                'start_time' => $start->format('H:i'),
                'end_time' => $end->format('H:i'),
                'status' => $appointment->status,
            ];
        });

        $slots = [];
        $cursor = $scheduleStart->copy();

        while ($cursor->copy()->addMinutes($totalDurationMinutes)->lte($scheduleEnd)) {
            $slotEnd = $cursor->copy()->addMinutes($totalDurationMinutes);

            $overlaps = $occupied->contains(function (array $item) use ($cursor, $slotEnd) {
                return $cursor->lt($item['end']) && $slotEnd->gt($item['start']);
            });

            if (! $overlaps) {
                $slots[] = [
                    'start_time' => $cursor->format('H:i'),
                    'end_time' => $slotEnd->format('H:i'),
                ];
            }

            $cursor->addMinutes($stepMinutes);
        }

        $baseResponse['available'] = count($slots) > 0;
        $baseResponse['reason'] = count($slots) > 0 ? null : 'No hay horarios disponibles para esta fecha y duración de servicios.';
        $baseResponse['slots'] = $slots;
        $baseResponse['occupied_slots'] = $occupied->map(fn (array $item) => [
            'appointment_id' => $item['appointment_id'],
            'start_time' => $item['start_time'],
            'end_time' => $item['end_time'],
            'status' => $item['status'],
        ])->values()->all();

        return $baseResponse;
    }

    /**
     * @param  array<string, mixed>  $data
     */
    private function resolveClient(array $data): User
    {
        if (! empty($data['client_id'])) {
            $client = User::find($data['client_id']);

            if (! $client) {
                throw ValidationException::withMessages([
                    'client_id' => ['El cliente seleccionado no existe.'],
                ]);
            }

            if (trim((string) $client->name) === '' || trim((string) $client->phone) === '') {
                throw ValidationException::withMessages([
                    'client_id' => ['El cliente debe tener nombre y teléfono completos para agendar una cita.'],
                ]);
            }

            return $client;
        }

        $clientPayload = $data['client'] ?? null;

        if (! is_array($clientPayload)) {
            throw ValidationException::withMessages([
                'client' => ['Debe seleccionar un cliente existente o proporcionar nombre y teléfono del nuevo cliente.'],
            ]);
        }

        $name = trim((string) ($clientPayload['name'] ?? ''));
        $phone = trim((string) ($clientPayload['phone'] ?? ''));
        $email = isset($clientPayload['email']) && trim((string) $clientPayload['email']) !== ''
            ? trim((string) $clientPayload['email'])
            : null;

        $errors = [];

        if ($name === '') {
            $errors['client.name'] = ['El nombre y apellido del cliente es obligatorio.'];
        }

        if ($phone === '') {
            $errors['client.phone'] = ['El teléfono del cliente es obligatorio.'];
        }

        if ($errors !== []) {
            throw ValidationException::withMessages($errors);
        }

        $existingByPhone = User::where('phone', $phone)->first();

        if ($existingByPhone) {
            return $existingByPhone;
        }

        if ($email !== null && User::where('email', $email)->exists()) {
            throw ValidationException::withMessages([
                'client.email' => ['Ya existe un registro con ese correo electrónico.'],
            ]);
        }

        return User::create([
            'name' => $name,
            'phone' => $phone,
            'email' => $email,
            'password' => null,
            'role' => User::ROLE_CLIENTE,
        ]);
    }

    public function normalizeTime(string $time): string
    {
        $trimmed = trim($time);

        if (preg_match('/^\d{2}:\d{2}$/', $trimmed) === 1) {
            return "{$trimmed}:00";
        }

        return Carbon::parse($trimmed)->format('H:i:s');
    }
}
