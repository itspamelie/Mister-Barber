<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Service\StoreServiceRequest;
use App\Http\Requests\Service\UpdateServiceRequest;
use App\Models\Service;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\Response;

class ServiceController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = Service::query()->orderBy('duration_minutes')->orderBy('name');

        if ($request->has('is_active')) {
            $query->where('is_active', filter_var($request->query('is_active'), FILTER_VALIDATE_BOOLEAN));
        }

        return response()->json([
            'data' => $query->get(),
        ]);
    }

    public function store(StoreServiceRequest $request): JsonResponse
    {
        $validated = $request->validated();

        $photoPath = $validated['photo_path'] ?? null;
        if ($request->hasFile('photo')) {
            $photoPath = $request->file('photo')->store('services', 'public');
        }

        $service = Service::create([
            'name' => trim($validated['name']),
            'duration_minutes' => $validated['duration_minutes'],
            'price' => $validated['price'] ?? null,
            'photo_path' => $photoPath,
            'is_active' => $validated['is_active'] ?? true,
        ]);

        return response()->json([
            'message' => 'Servicio creado correctamente.',
            'data' => $service,
        ], Response::HTTP_CREATED);
    }

    public function show(Service $service): JsonResponse
    {
        return response()->json([
            'data' => $service,
        ]);
    }

    public function update(UpdateServiceRequest $request, Service $service): JsonResponse
    {
        $validated = $request->validated();

        if ($request->hasFile('photo')) {
            if ($service->photo_path && Storage::disk('public')->exists($service->photo_path)) {
                Storage::disk('public')->delete($service->photo_path);
            }
            $validated['photo_path'] = $request->file('photo')->store('services', 'public');
        } elseif (filter_var($validated['remove_photo'] ?? false, FILTER_VALIDATE_BOOLEAN)) {
            if ($service->photo_path && Storage::disk('public')->exists($service->photo_path)) {
                Storage::disk('public')->delete($service->photo_path);
            }
            $validated['photo_path'] = null;
        }

        unset($validated['photo'], $validated['remove_photo']);

        $service->update($validated);

        return response()->json([
            'message' => 'Servicio actualizado correctamente.',
            'data' => $service->fresh(),
        ]);
    }

    public function destroy(Service $service): JsonResponse
    {
        if ($service->appointments()->exists() || $service->linkedAppointments()->exists()) {
            return response()->json([
                'message' => 'No se puede eliminar un servicio asociado a citas. Desactívelo en su lugar.',
            ], Response::HTTP_CONFLICT);
        }

        if ($service->photo_path && Storage::disk('public')->exists($service->photo_path)) {
            Storage::disk('public')->delete($service->photo_path);
        }

        $service->delete();

        return response()->json([
            'message' => 'Servicio eliminado correctamente.',
        ]);
    }
}
