<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Barber\StoreBarberRequest;
use App\Http\Requests\Barber\UpdateBarberRequest;
use App\Http\Requests\Barber\UpdateBarberScheduleRequest;
use App\Models\Barber;
use App\Models\BarberSchedule;
use App\Models\User;
use App\Services\AppointmentAvailabilityService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\Response;

class BarberController extends Controller
{
    private const SEEDED_BARBER_PHOTOS = [
        'barbers/angelica.jpg',
        'barbers/chino1.jpg',
        'barbers/coby.jpg',
        'barbers/rauldelarosa.jpg',
    ];

    public function __construct(
        private readonly AppointmentAvailabilityService $availabilityService
    ) {}

    public function index(Request $request): JsonResponse
    {
        $query = Barber::query()->with(['schedules', 'user:id,name,email,phone,role'])->orderBy('name');

        if ($request->has('is_active')) {
            $query->where('is_active', filter_var($request->query('is_active'), FILTER_VALIDATE_BOOLEAN));
        }

        return response()->json([
            'data' => $query->get(),
        ]);
    }

    public function store(StoreBarberRequest $request): JsonResponse
    {
        $validated = $request->validated();

        $barber = DB::transaction(function () use ($request, $validated) {
            $userId = $validated['user_id'] ?? null;

            if (! $userId && filter_var($validated['create_account'] ?? false, FILTER_VALIDATE_BOOLEAN)) {
                $user = User::create([
                    'name' => trim($validated['name']),
                    'phone' => trim($validated['phone']),
                    'email' => trim((string) $validated['email']),
                    'password' => Hash::make((string) $validated['password']),
                    'role' => User::ROLE_BARBERO,
                ]);
                $userId = $user->id;
            }

            $photoPath = $validated['photo_path'] ?? null;

            if ($request->hasFile('photo')) {
                $photoPath = $request->file('photo')->store('barbers', 'public');
            }

            $dailyRentAmount = (float) ($validated['daily_rent_amount'] ?? 350);
            $paysRent = array_key_exists('pays_rent', $validated)
                ? (bool) $validated['pays_rent']
                : $dailyRentAmount > 0;

            $barber = Barber::create([
                'user_id' => $userId,
                'name' => trim($validated['name']),
                'phone' => trim($validated['phone']),
                'photo_path' => $photoPath,
                'daily_rent_amount' => $paysRent ? $dailyRentAmount : 0,
                'pays_rent' => $paysRent,
                'is_active' => $validated['is_active'] ?? true,
            ]);

            if (! empty($validated['schedules'])) {
                foreach ($validated['schedules'] as $schedule) {
                    $isWorking = (bool) $schedule['is_working_day'];
                    BarberSchedule::create([
                        'barber_id' => $barber->id,
                        'day_of_week' => (int) $schedule['day_of_week'],
                        'start_time' => $isWorking && ! empty($schedule['start_time'])
                            ? $this->availabilityService->normalizeTime($schedule['start_time'])
                            : null,
                        'end_time' => $isWorking && ! empty($schedule['end_time'])
                            ? $this->availabilityService->normalizeTime($schedule['end_time'])
                            : null,
                        'is_working_day' => $isWorking,
                    ]);
                }
            } else {
                for ($day = 0; $day <= 6; $day++) {
                    $isWorking = $day !== 0;
                    BarberSchedule::create([
                        'barber_id' => $barber->id,
                        'day_of_week' => $day,
                        'start_time' => $isWorking ? '10:00:00' : null,
                        'end_time' => $isWorking ? '20:00:00' : null,
                        'is_working_day' => $isWorking,
                    ]);
                }
            }

            return $barber;
        });

        $barber->load(['schedules', 'user:id,name,email,phone,role']);

        return response()->json([
            'message' => 'Barbero registrado correctamente.',
            'data' => $barber,
        ], Response::HTTP_CREATED);
    }

    public function show(Barber $barber): JsonResponse
    {
        $barber->load(['schedules', 'user:id,name,email,phone,role']);

        return response()->json([
            'data' => $barber,
        ]);
    }

    public function update(UpdateBarberRequest $request, Barber $barber): JsonResponse
    {
        $validated = $request->validated();

        if ($request->hasFile('photo')) {
            if (
                $barber->photo_path
                && ! in_array($barber->photo_path, self::SEEDED_BARBER_PHOTOS, true)
                && Storage::disk('public')->exists($barber->photo_path)
            ) {
                Storage::disk('public')->delete($barber->photo_path);
            }
            $validated['photo_path'] = $request->file('photo')->store('barbers', 'public');
        }

        unset($validated['photo']);

        if (array_key_exists('pays_rent', $validated) && ! (bool) $validated['pays_rent']) {
            $validated['daily_rent_amount'] = 0;
        }

        $barber->update($validated);

        if ($barber->user) {
            $userUpdates = [];
            if (array_key_exists('name', $validated)) {
                $userUpdates['name'] = $barber->name;
            }
            if (array_key_exists('photo_path', $validated)) {
                $userUpdates['photo_path'] = $barber->photo_path;
            }
            if (array_key_exists('phone', $validated) && ! User::where('phone', $barber->phone)->where('id', '!=', $barber->user_id)->exists()) {
                $userUpdates['phone'] = $barber->phone;
            }
            if ($userUpdates !== []) {
                $barber->user->update($userUpdates);
            }
        }

        $barber->load(['schedules', 'user:id,name,email,phone,role']);

        return response()->json([
            'message' => 'Barbero actualizado correctamente.',
            'data' => $barber,
        ]);
    }

    public function destroy(Barber $barber): JsonResponse
    {
        if ($barber->appointments()->exists()) {
            return response()->json([
                'message' => 'No se puede eliminar un barbero con citas registradas. Desactívelo en su lugar.',
            ], Response::HTTP_CONFLICT);
        }

        if ($barber->photo_path && Storage::disk('public')->exists($barber->photo_path)) {
            Storage::disk('public')->delete($barber->photo_path);
        }

        $barber->delete();

        return response()->json([
            'message' => 'Barbero eliminado correctamente.',
        ]);
    }

    public function schedules(Barber $barber): JsonResponse
    {
        return response()->json([
            'data' => $barber->schedules()->orderBy('day_of_week')->get(),
        ]);
    }

    public function updateSchedules(UpdateBarberScheduleRequest $request, Barber $barber): JsonResponse
    {
        $schedules = $request->validated('schedules');

        DB::transaction(function () use ($barber, $schedules) {
            foreach ($schedules as $item) {
                $isWorking = (bool) $item['is_working_day'];

                BarberSchedule::updateOrCreate(
                    [
                        'barber_id' => $barber->id,
                        'day_of_week' => (int) $item['day_of_week'],
                    ],
                    [
                        'is_working_day' => $isWorking,
                        'start_time' => $isWorking ? $this->availabilityService->normalizeTime($item['start_time']) : null,
                        'end_time' => $isWorking ? $this->availabilityService->normalizeTime($item['end_time']) : null,
                    ]
                );
            }
        });

        return response()->json([
            'message' => 'Horarios actualizados correctamente.',
            'data' => $barber->schedules()->orderBy('day_of_week')->get(),
        ]);
    }
}
