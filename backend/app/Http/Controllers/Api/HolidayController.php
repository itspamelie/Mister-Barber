<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Holiday\StoreHolidayRequest;
use App\Http\Requests\Holiday\UpdateHolidayRequest;
use App\Models\Holiday;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class HolidayController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = Holiday::query()
            ->orderBy('month')
            ->orderBy('day');

        if ($request->filled('month')) {
            $query->where('month', (int) $request->query('month'));
        }

        return response()->json([
            'data' => $query->get(),
        ]);
    }

    public function store(StoreHolidayRequest $request): JsonResponse
    {
        $validated = $request->validated();
        $month = (int) $validated['month'];
        $day = (int) $validated['day'];

        $holiday = Holiday::create([
            'month' => $month,
            'day' => $day,
            'date' => $validated['date'] ?? sprintf('2000-%02d-%02d', $month, $day),
            'reason' => trim($validated['reason']),
        ]);

        return response()->json([
            'message' => 'Día inhábil recurrente registrado correctamente.',
            'data' => $holiday,
        ], Response::HTTP_CREATED);
    }

    public function show(Holiday $holiday): JsonResponse
    {
        return response()->json([
            'data' => $holiday,
        ]);
    }

    public function update(UpdateHolidayRequest $request, Holiday $holiday): JsonResponse
    {
        $validated = $request->validated();
        $month = isset($validated['month']) ? (int) $validated['month'] : (int) $holiday->month;
        $day = isset($validated['day']) ? (int) $validated['day'] : (int) $holiday->day;

        $holiday->update([
            'month' => $month,
            'day' => $day,
            'date' => $validated['date'] ?? sprintf('2000-%02d-%02d', $month, $day),
            'reason' => isset($validated['reason']) ? trim($validated['reason']) : $holiday->reason,
        ]);

        return response()->json([
            'message' => 'Día inhábil actualizado correctamente.',
            'data' => $holiday->fresh(),
        ]);
    }

    public function destroy(Holiday $holiday): JsonResponse
    {
        $holiday->delete();

        return response()->json([
            'message' => 'Día inhábil eliminado correctamente.',
        ]);
    }
}
