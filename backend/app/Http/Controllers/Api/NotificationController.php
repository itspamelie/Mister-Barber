<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Models\UserNotification;
use App\Services\NotificationDispatchService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class NotificationController extends Controller
{
    public function __construct(
        private readonly NotificationDispatchService $dispatchService
    ) {}

    public function index(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        // Sincroniza notificaciones activas del usuario (excluyendo citas completadas/canceladas)
        $this->dispatchService->syncForUser($user);

        $notifications = UserNotification::query()
            ->where('user_id', $user->id)
            ->orderByRaw('CASE WHEN read_at IS NULL THEN 0 ELSE 1 END')
            ->orderByDesc('notification_date')
            ->orderByDesc('id')
            ->limit(30)
            ->get();

        $unreadCount = UserNotification::query()
            ->where('user_id', $user->id)
            ->whereNull('read_at')
            ->count();

        return response()->json([
            'data' => $notifications,
            'unread_count' => $unreadCount,
        ]);
    }

    public function markAsRead(Request $request, UserNotification $notification): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        if ($notification->user_id !== $user->id) {
            return response()->json([
                'message' => 'No tienes permisos para modificar esta notificación.',
            ], Response::HTTP_FORBIDDEN);
        }

        if ($notification->read_at === null) {
            $notification->update(['read_at' => now()]);
        }

        $unreadCount = UserNotification::query()
            ->where('user_id', $user->id)
            ->whereNull('read_at')
            ->count();

        return response()->json([
            'message' => 'Notificación marcada como leída.',
            'data' => $notification->fresh(),
            'unread_count' => $unreadCount,
        ]);
    }

    public function markAllAsRead(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        UserNotification::query()
            ->where('user_id', $user->id)
            ->whereNull('read_at')
            ->update(['read_at' => now()]);

        return response()->json([
            'message' => 'Todas las notificaciones fueron marcadas como leídas.',
            'unread_count' => 0,
        ]);
    }

    /**
     * Endpoint diseñado para ejecutarse todas las mañanas (vía cron/scheduler o manualmente por admin)
     * para generar los recordatorios de cortes del día, citas próximas y clientes inactivos por barbero.
     */
    public function dispatchDaily(Request $request): JsonResponse
    {
        $user = $request->user('sanctum');
        $configuredSecret = (string) env('CRON_SECRET', '');
        $providedSecret = (string) ($request->header('X-Cron-Token') ?: $request->query('token', ''));

        $authorizedBySecret = $configuredSecret !== '' && hash_equals($configuredSecret, $providedSecret);
        $authorizedByAdmin = $user instanceof User && $user->isAdmin();

        if (! $authorizedByAdmin && ! $authorizedBySecret) {
            return response()->json([
                'message' => 'No autorizado para ejecutar el despacho diario de notificaciones.',
            ], Response::HTTP_FORBIDDEN);
        }

        $validated = $request->validate([
            'date' => ['nullable', 'date_format:Y-m-d'],
        ]);

        $summary = $this->dispatchService->dispatchDailyMorning($validated['date'] ?? null);

        return response()->json([
            'message' => 'Notificaciones diarias generadas correctamente.',
            'data' => $summary,
        ]);
    }
}
