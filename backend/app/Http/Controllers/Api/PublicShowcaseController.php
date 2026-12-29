<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Barber;
use App\Models\Holiday;
use App\Models\Product;
use App\Models\Service;
use App\Models\User;
use Illuminate\Http\JsonResponse;

class PublicShowcaseController extends Controller
{
    public function index(): JsonResponse
    {
        $services = Service::query()
            ->where('is_active', true)
            ->orderBy('duration_minutes')
            ->orderBy('name')
            ->get(['id', 'name', 'duration_minutes', 'price', 'photo_path'])
            ->map(fn (Service $service) => [
                'id' => $service->id,
                'name' => $service->name,
                'duration_minutes' => $service->duration_minutes,
                'price' => $service->price,
                'photo_url' => $service->photo_url,
            ])
            ->values();

        $barbers = Barber::query()
            ->where('is_active', true)
            ->with(['schedules' => fn ($query) => $query->orderBy('day_of_week')])
            ->orderBy('id')
            ->get(['id', 'name', 'phone', 'photo_path', 'is_active'])
            ->map(fn (Barber $barber) => [
                'id' => $barber->id,
                'name' => $barber->name,
                'phone' => $barber->phone,
                'photo_url' => $barber->photo_url,
                'schedules' => $barber->schedules->map(fn ($s) => [
                    'day_of_week' => $s->day_of_week,
                    'is_working_day' => $s->is_working_day,
                    'start_time' => $s->start_time,
                    'end_time' => $s->end_time,
                ])->values(),
            ])
            ->values();

        $upcomingHolidays = Holiday::query()
            ->get(['id', 'month', 'day', 'date', 'reason'])
            ->map(function (Holiday $holiday) {
                $next = $holiday->nextOccurrence();

                return [
                    'id' => $holiday->id,
                    'month' => $holiday->month,
                    'day' => $holiday->day,
                    'month_day' => $holiday->month_day,
                    'formatted_date' => $holiday->formatted_date,
                    'date' => $next->toDateString(),
                    'reason' => $holiday->reason,
                ];
            })
            ->sortBy('date')
            ->take(5)
            ->values();

        $receptionistUser = User::query()
            ->where('role', User::ROLE_RECEPCIONISTA)
            ->orderBy('id')
            ->first(['id', 'name', 'phone', 'photo_path', 'role']);

        $receptionist = $receptionistUser ? [
            'id' => 'receptionist-'.$receptionistUser->id,
            'name' => $receptionistUser->name,
            'phone' => $receptionistUser->phone,
            'photo_url' => $receptionistUser->photo_url,
            'role_label' => 'Recepción y Agenda',
            'is_receptionist' => true,
            'schedules' => [],
        ] : null;

        $products = Product::query()
            ->where('is_active', true)
            ->orderBy('name')
            ->get(['id', 'name', 'description', 'price', 'stock', 'photo_path'])
            ->map(fn (Product $product) => [
                'id' => $product->id,
                'name' => $product->name,
                'description' => $product->description,
                'price' => $product->price,
                'stock' => $product->stock,
                'photo_url' => $product->photo_url,
            ])
            ->values();

        return response()->json([
            'data' => [
                'services' => $services,
                'products' => $products,
                'barbers' => $barbers,
                'receptionist' => $receptionist,
                'upcoming_holidays' => $upcomingHolidays,
            ],
        ]);
    }
}
