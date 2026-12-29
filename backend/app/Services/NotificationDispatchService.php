<?php

namespace App\Services;

use App\Models\Appointment;
use App\Models\Barber;
use App\Models\ElValleAppointment;
use App\Models\User;
use App\Models\UserNotification;
use Carbon\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Cache;

class NotificationDispatchService
{
    public const INACTIVE_DAYS_THRESHOLD = 30;
    public const UPCOMING_WINDOW_HOURS = 3;

    /**
     * Genera de forma idempotente las notificaciones matutinas del día:
     * 1) Resumen diario de citas activas (pendientes/confirmadas) para cada barbero y staff.
     * 2) Alertas de citas próximas (solo pendientes/confirmadas).
     * 3) Recordatorios de clientes inactivos (>30 días sin corte) atendidos por ese barbero
     *    para invitarlo a contactarlos y agendar cita.
     *
     * @return array{date: string, daily_agenda: int, upcoming_appointment: int, inactive_client: int, total_created: int}
     */
    public function dispatchDailyMorning(?string $date = null, ?User $onlyUser = null): array
    {
        $targetDate = $date ? Carbon::parse($date)->toDateString() : now()->toDateString();
        Appointment::completePastAppointments($targetDate);
        ElValleAppointment::completePastAppointments($targetDate);

        $todayDate = now()->toDateString();
        $isToday = $targetDate === $todayDate;

        $this->pruneStaleAppointmentNotifications($targetDate, $isToday, $onlyUser);
        $this->pruneStaleElValleNotifications($targetDate, $isToday, $onlyUser);

        $counts = [
            'date' => $targetDate,
            'daily_agenda' => 0,
            'upcoming_appointment' => 0,
            'inactive_client' => 0,
            'total_created' => 0,
        ];

        $counts['daily_agenda'] += $this->dispatchDailyAgendaSummaries($targetDate, $onlyUser);
        $counts['daily_agenda'] += $this->dispatchElValleDailyAgenda($targetDate, $onlyUser);
        $counts['upcoming_appointment'] += $this->dispatchUpcomingAppointments($targetDate, $isToday, $onlyUser);
        $counts['upcoming_appointment'] += $this->dispatchElValleUpcomingAppointments($targetDate, $isToday, $onlyUser);
        $counts['inactive_client'] += $this->dispatchInactiveClientSuggestions($targetDate, $onlyUser);
        $counts['inactive_client'] += $this->dispatchElValleFollowUpSuggestions($targetDate, $onlyUser);

        $counts['total_created'] = $counts['daily_agenda'] + $counts['upcoming_appointment'] + $counts['inactive_client'];

        return $counts;
    }

    /**
     * Sincronización ligera pensada para GET /api/notifications:
     * - Elimina notificaciones de citas ya completadas/canceladas.
     * - Actualiza agenda diaria y citas próximas activas de hoy.
     * - Ejecuta sugerencias de clientes inactivos máximo una vez cada 6 horas por usuario.
     */
    public function syncForUser(User $user): void
    {
        $today = now()->toDateString();
        Appointment::completePastAppointments();

        $this->pruneStaleAppointmentNotifications($today, true, $user);
        $this->dispatchDailyAgendaSummaries($today, $user);
        $this->dispatchUpcomingAppointments($today, true, $user);

        if ($user->hasElValleAccess()) {
            ElValleAppointment::completePastAppointments();
            $this->pruneStaleElValleNotifications($today, true, $user);
            $this->dispatchElValleDailyAgenda($today, $user);
            $this->dispatchElValleUpcomingAppointments($today, true, $user);
        }

        $cacheKey = "notifications:inactive_synced:{$user->id}:{$today}";
        if (app()->runningUnitTests() || ! Cache::has($cacheKey)) {
            $this->dispatchInactiveClientSuggestions($today, $user);
            if ($user->hasElValleAccess()) {
                $this->dispatchElValleFollowUpSuggestions($today, $user);
            }
            if (! app()->runningUnitTests()) {
                Cache::put($cacheKey, true, now()->addHours(6));
            }
        }
    }

    /**
     * Sincroniza notificaciones inmediatamente cuando una cita se completa, cancela, actualiza o elimina.
     */
    public function syncAfterAppointmentChange(
        int $appointmentId,
        string $appointmentDate,
        ?string $newStatus,
        ?int $clientId = null,
        ?int $barberUserId = null
    ): void {
        $today = now()->toDateString();

        if (
            $newStatus === null
            || in_array($newStatus, [Appointment::STATUS_COMPLETADA, Appointment::STATUS_CANCELADA], true)
        ) {
            UserNotification::query()
                ->where('type', UserNotification::TYPE_UPCOMING_APPOINTMENT)
                ->where('unique_key', 'like', "upcoming_appt:%:{$appointmentId}")
                ->delete();
        }

        // Si el cliente agendó o reactivó una cita activa, eliminar recordatorios de seguimiento de hoy
        if (
            $clientId !== null
            && in_array($newStatus, [Appointment::STATUS_PENDIENTE, Appointment::STATUS_CONFIRMADA], true)
            && $appointmentDate >= $today
        ) {
            UserNotification::query()
                ->where('type', UserNotification::TYPE_INACTIVE_CLIENT)
                ->where(function ($q) use ($clientId, $today) {
                    $q->where('unique_key', 'like', "inactive_client:%:{$clientId}:{$today}")
                        ->orWhere('unique_key', 'like', "cancelled_followup:%:{$clientId}:{$today}");
                })
                ->delete();
        }

        // Si una cita se canceló, permitir que el barbero reciba pronto la alerta de seguimiento
        if ($newStatus === Appointment::STATUS_CANCELADA && $barberUserId !== null) {
            Cache::forget("notifications:inactive_synced:{$barberUserId}:{$today}");
        }

        if ($appointmentDate === $today) {
            $this->dispatchDailyAgendaSummaries($appointmentDate, null);
        }
    }

    /**
     * Sincroniza notificaciones exclusivas de Barber El Valle al crear, actualizar, completar, cancelar o eliminar una cita.
     */
    public function syncAfterElValleAppointmentChange(
        int $appointmentId,
        string $appointmentDate,
        ?string $newStatus,
        ?int $clientId = null
    ): void {
        $today = now()->toDateString();

        if (
            $newStatus === null
            || in_array($newStatus, [ElValleAppointment::STATUS_COMPLETADA, ElValleAppointment::STATUS_CANCELADA], true)
        ) {
            UserNotification::query()
                ->where('type', UserNotification::TYPE_UPCOMING_APPOINTMENT)
                ->where('unique_key', 'like', "el_valle_upcoming:%:{$appointmentId}")
                ->delete();
        }

        if (
            $clientId !== null
            && in_array($newStatus, [ElValleAppointment::STATUS_PENDIENTE, ElValleAppointment::STATUS_CONFIRMADA], true)
            && $appointmentDate >= $today
        ) {
            UserNotification::query()
                ->where('type', UserNotification::TYPE_INACTIVE_CLIENT)
                ->where(function ($q) use ($clientId, $today) {
                    $q->where('unique_key', 'like', "el_valle_inactive:%:{$clientId}:{$today}")
                        ->orWhere('unique_key', 'like', "el_valle_cancelled:%:{$clientId}:{$today}");
                })
                ->delete();
        }

        if ($newStatus === ElValleAppointment::STATUS_CANCELADA) {
            foreach ($this->getElValleRecipientIds(null) as $uid) {
                Cache::forget("notifications:inactive_synced:{$uid}:{$today}");
            }
        }

        if ($appointmentDate === $today) {
            $this->dispatchElValleDailyAgenda($appointmentDate, null);
        }
    }

    /**
     * Elimina notificaciones obsoletas de citas completadas, canceladas, eliminadas o de días pasados.
     */
    private function pruneStaleAppointmentNotifications(string $targetDate, bool $isToday, ?User $onlyUser = null): void
    {
        $upcomingQuery = UserNotification::query()
            ->where('type', UserNotification::TYPE_UPCOMING_APPOINTMENT)
            ->where('unique_key', 'like', 'upcoming_appt:%')
            ->when($onlyUser !== null, fn ($q) => $q->where('user_id', $onlyUser->id));

        $upcomingNotifs = $upcomingQuery->get(['id', 'user_id', 'unique_key', 'notification_date', 'data']);

        if ($upcomingNotifs->isNotEmpty()) {
            $notifApptMap = [];
            $userIds = $upcomingNotifs->pluck('user_id')->unique()->values()->all();
            $barberIdByUserId = Barber::query()
                ->whereIn('user_id', $userIds)
                ->pluck('id', 'user_id');

            foreach ($upcomingNotifs as $notif) {
                $apptId = $notif->data['appointment_id'] ?? null;
                if (! $apptId && preg_match('/^upcoming_appt:\d+:(\d+)$/', (string) $notif->unique_key, $m)) {
                    $apptId = (int) $m[1];
                }
                $notifApptMap[$notif->id] = $apptId ? (int) $apptId : null;
            }

            $apptIds = array_values(array_unique(array_filter($notifApptMap)));
            $appointmentsById = empty($apptIds)
                ? collect()
                : Appointment::query()
                    ->whereIn('id', $apptIds)
                    ->get(['id', 'barber_id', 'date', 'status'])
                    ->keyBy('id');

            $idsToDelete = [];
            foreach ($upcomingNotifs as $notif) {
                $apptId = $notifApptMap[$notif->id] ?? null;
                /** @var Appointment|null $appt */
                $appt = $apptId ? $appointmentsById->get($apptId) : null;

                if (! $appt) {
                    $idsToDelete[] = $notif->id;
                    continue;
                }

                if (! in_array($appt->status, [Appointment::STATUS_PENDIENTE, Appointment::STATUS_CONFIRMADA], true)) {
                    $idsToDelete[] = $notif->id;
                    continue;
                }

                if ($isToday && $appt->date && $appt->date->toDateString() < $targetDate) {
                    $idsToDelete[] = $notif->id;
                    continue;
                }

                // Si el usuario tiene perfil de barbero (incluyendo admin Angélica),
                // nunca debe conservar alertas de citas de otros barberos.
                $ownBarberId = $barberIdByUserId->get($notif->user_id);
                if ($ownBarberId !== null && (int) $appt->barber_id !== (int) $ownBarberId) {
                    $idsToDelete[] = $notif->id;
                }
            }

            if (! empty($idsToDelete)) {
                UserNotification::query()->whereIn('id', $idsToDelete)->delete();
            }
        }

        // Eliminar resúmenes generales "shop_daily_agenda" que pudieran haber quedado asignados a usuarios con perfil de barbero (ej. Angélica)
        $barberUserIds = $onlyUser !== null
            ? ($onlyUser->barber ? [$onlyUser->id] : [])
            : Barber::query()->whereNotNull('user_id')->pluck('user_id')->all();

        if (! empty($barberUserIds)) {
            UserNotification::query()
                ->where('type', UserNotification::TYPE_DAILY_AGENDA)
                ->whereIn('user_id', $barberUserIds)
                ->where('unique_key', 'like', 'shop_daily_agenda:%')
                ->delete();
        }

        if ($isToday) {
            UserNotification::query()
                ->where('type', UserNotification::TYPE_DAILY_AGENDA)
                ->whereDate('notification_date', '<', $targetDate)
                ->when($onlyUser !== null, fn ($q) => $q->where('user_id', $onlyUser->id))
                ->delete();
        }
    }

    private function dispatchDailyAgendaSummaries(string $targetDate, ?User $onlyUser): int
    {
        $created = 0;

        $appointments = Appointment::query()
            ->with(['client:id,name,phone', 'barber:id,user_id,name', 'service:id,name', 'services:id,name'])
            ->whereDate('date', $targetDate)
            ->whereIn('status', [Appointment::STATUS_PENDIENTE, Appointment::STATUS_CONFIRMADA])
            ->orderBy('start_time')
            ->get();

        // 1. Resumen para cada barbero con cuenta de usuario
        $barbersQuery = Barber::query()
            ->where('is_active', true)
            ->whereNotNull('user_id');

        if ($onlyUser !== null) {
            if ($onlyUser->barber) {
                $barbersQuery->where('user_id', $onlyUser->id);
            } else {
                $barbersQuery->whereRaw('1 = 0');
            }
        }

        $barbers = $barbersQuery->get();
        $byBarber = $appointments->groupBy('barber_id');

        foreach ($barbers as $barber) {
            $uniqueKey = "daily_agenda:{$barber->user_id}:{$targetDate}";

            /** @var Collection<int, Appointment> $barberAppts */
            $barberAppts = $byBarber->get($barber->id, collect());
            if ($barberAppts->isEmpty()) {
                UserNotification::query()->where('unique_key', $uniqueKey)->delete();
                continue;
            }

            /** @var Appointment $first */
            $first = $barberAppts->first();
            $count = $barberAppts->count();
            $firstTime = substr((string) $first->start_time, 0, 5);
            $clientName = $first->display_client_name;
            $summary = $first->services_summary ?: ($first->service?->name ?? 'Servicio');

            $created += $this->upsertNotification(
                userId: (int) $barber->user_id,
                type: UserNotification::TYPE_DAILY_AGENDA,
                uniqueKey: $uniqueKey,
                notificationDate: $targetDate,
                title: sprintf('Cortes de hoy: %d %s', $count, $count === 1 ? 'cita' : 'citas'),
                message: "Tu próxima cita es a las {$firstTime} con {$clientName} ({$summary}). Revisa tu agenda del día.",
                data: [
                    'date' => $targetDate,
                    'appointments_count' => $count,
                    'first_start_time' => $firstTime,
                ]
            );
        }

        // 2. Resumen general de toda la barbería SOLO para personal sin perfil de barbero (ej. Recepcionista)
        $staffQuery = User::query()
            ->whereIn('role', [User::ROLE_ADMIN, User::ROLE_RECEPCIONISTA])
            ->whereDoesntHave('barber');
        if ($onlyUser !== null) {
            if (($onlyUser->isAdmin() || $onlyUser->isRecepcionista()) && ! $onlyUser->barber) {
                $staffQuery->where('id', $onlyUser->id);
            } else {
                $staffQuery->whereRaw('1 = 0');
            }
        }

        $staffUsers = $staffQuery->get(['id']);

        if ($appointments->isEmpty()) {
            $keysToDelete = $staffUsers
                ->map(fn (User $u) => "shop_daily_agenda:{$u->id}:{$targetDate}")
                ->all();
            if (! empty($keysToDelete)) {
                UserNotification::query()->whereIn('unique_key', $keysToDelete)->delete();
            }

            return $created;
        }

        $total = $appointments->count();
        /** @var Appointment $firstShop */
        $firstShop = $appointments->first();
        $firstTime = substr((string) $firstShop->start_time, 0, 5);
        $firstShopClient = $firstShop->display_client_name;

        foreach ($staffUsers as $staffUser) {
            $created += $this->upsertNotification(
                userId: $staffUser->id,
                type: UserNotification::TYPE_DAILY_AGENDA,
                uniqueKey: "shop_daily_agenda:{$staffUser->id}:{$targetDate}",
                notificationDate: $targetDate,
                title: sprintf('Agenda de hoy: %d %s en barbería', $total, $total === 1 ? 'cita' : 'citas'),
                message: "Próxima cita a las {$firstTime} ({$firstShopClient} con {$firstShop->barber?->name}).",
                data: [
                    'date' => $targetDate,
                    'appointments_count' => $total,
                    'first_start_time' => $firstTime,
                ]
            );
        }

        return $created;
    }

    private function dispatchUpcomingAppointments(string $targetDate, bool $isToday, ?User $onlyUser): int
    {
        $created = 0;

        $query = Appointment::query()
            ->with(['client:id,name,phone', 'barber:id,user_id,name', 'service:id,name', 'services:id,name'])
            ->whereDate('date', $targetDate)
            ->whereIn('status', [Appointment::STATUS_PENDIENTE, Appointment::STATUS_CONFIRMADA])
            ->orderBy('start_time');

        if ($isToday) {
            $now = now();
            $nowTime = $now->format('H:i:s');
            $windowLimit = $now->copy()->addHours(self::UPCOMING_WINDOW_HOURS);
            $windowEnd = $windowLimit->isSameDay($now) ? $windowLimit->format('H:i:s') : '23:59:59';
            $query->where('end_time', '>=', $nowTime)
                ->where('start_time', '<=', $windowEnd);
        }

        // Si el usuario tiene perfil de barbero (incluyendo admin Angélica), solo sus propias citas
        if ($onlyUser !== null && ($onlyUser->isBarbero() || $onlyUser->barber !== null)) {
            $barberId = $onlyUser->barber?->id;
            if (! $barberId) {
                return 0;
            }
            $query->where('barber_id', $barberId);
        }

        $appointments = $query->get();

        // Personal de recepción (sin perfil de barbero) recibe alertas de todas las citas de la barbería
        $receptionStaffIds = $onlyUser === null
            ? User::query()
                ->whereIn('role', [User::ROLE_ADMIN, User::ROLE_RECEPCIONISTA])
                ->whereDoesntHave('barber')
                ->pluck('id')
                ->all()
            : (($onlyUser->isAdmin() || $onlyUser->isRecepcionista()) && ! $onlyUser->barber ? [$onlyUser->id] : []);

        foreach ($appointments as $appt) {
            $startShort = substr((string) $appt->start_time, 0, 5);
            $endShort = substr((string) $appt->end_time, 0, 5);
            $clientName = $appt->display_client_name;
            $servicesSummary = $appt->services_summary ?: ($appt->service?->name ?? 'Servicio');
            $barberName = $appt->barber?->name ?? 'Barbero';

            $recipientIds = $receptionStaffIds;

            if ($appt->barber?->user_id) {
                $recipientIds[] = (int) $appt->barber->user_id;
            }

            $recipientIds = array_values(array_unique($recipientIds));

            foreach ($recipientIds as $recipientId) {
                if ($onlyUser !== null && $recipientId !== $onlyUser->id) {
                    continue;
                }

                $created += $this->upsertNotification(
                    userId: $recipientId,
                    type: UserNotification::TYPE_UPCOMING_APPOINTMENT,
                    uniqueKey: "upcoming_appt:{$recipientId}:{$appt->id}",
                    notificationDate: $targetDate,
                    title: "Cita próxima · {$startShort} con {$clientName}",
                    message: "{$servicesSummary} ({$startShort} – {$endShort}) · {$barberName}.",
                    data: [
                        'appointment_id' => $appt->id,
                        'date' => $targetDate,
                        'start_time' => $startShort,
                        'end_time' => $endShort,
                        'client_id' => $appt->client_id,
                        'client_name' => $clientName,
                        'client_phone' => $appt->client?->phone,
                        'barber_name' => $barberName,
                        'services_summary' => $servicesSummary,
                    ]
                );
            }
        }

        return $created;
    }

    private function dispatchInactiveClientSuggestions(string $targetDate, ?User $onlyUser): int
    {
        $created = 0;
        $notifiedClientIds = [];
        $referenceDay = Carbon::parse($targetDate)->startOfDay();
        $cutoffDate = $referenceDay->copy()->subDays(self::INACTIVE_DAYS_THRESHOLD)->toDateString();

        // Agrupa en SQL por cliente para obtener solo clientes cuya última cita completada sea anterior al corte
        $latestDatesByClient = Appointment::query()
            ->selectRaw('appointments.client_id, MAX(appointments.date) as last_date')
            ->join('users', 'users.id', '=', 'appointments.client_id')
            ->where('appointments.status', Appointment::STATUS_COMPLETADA)
            ->where('users.role', User::ROLE_CLIENTE)
            ->where('users.is_walkin', false)
            ->groupBy('appointments.client_id')
            ->havingRaw('MAX(appointments.date) < ?', [$cutoffDate])
            ->pluck('last_date', 'client_id');

        if ($latestDatesByClient->isNotEmpty()) {
            $candidateClientIds = $latestDatesByClient->keys()->map(fn ($id) => (int) $id)->all();

            // Clientes que ya tienen cita futura activa no necesitan recordatorio de inactividad
            $clientsWithFutureAppt = Appointment::query()
                ->whereIn('client_id', $candidateClientIds)
                ->whereDate('date', '>=', $targetDate)
                ->where('status', '!=', Appointment::STATUS_CANCELADA)
                ->pluck('client_id')
                ->unique()
                ->flip();

            $eligibleClientIds = array_values(array_filter(
                $candidateClientIds,
                fn (int $clientId) => ! $clientsWithFutureAppt->has($clientId)
            ));

            if (! empty($eligibleClientIds)) {
                // Cargar únicamente la última cita completada de esos clientes candidatos
                $completedAppointments = Appointment::query()
                    ->with(['client:id,name,phone,role,is_walkin', 'barber:id,user_id,name,is_active'])
                    ->whereIn('client_id', $eligibleClientIds)
                    ->where('status', Appointment::STATUS_COMPLETADA)
                    ->orderByDesc('date')
                    ->orderByDesc('id')
                    ->get();

                $latestByClient = [];
                foreach ($completedAppointments as $appt) {
                    if (isset($latestByClient[$appt->client_id])) {
                        continue;
                    }
                    $latestByClient[$appt->client_id] = $appt;
                }

                $inactiveCandidates = collect($latestByClient)->values();

                // Notificar a cada barbero sobre sus clientes inactivos (máx. 5 sugerencias por día por barbero)
                $byBarberUser = $inactiveCandidates
                    ->filter(fn (Appointment $a) => $a->barber && $a->barber->is_active && $a->barber->user_id)
                    ->groupBy(fn (Appointment $a) => (int) $a->barber->user_id);

                foreach ($byBarberUser as $barberUserId => $items) {
                    if ($onlyUser !== null && $onlyUser->id !== (int) $barberUserId) {
                        continue;
                    }

                    foreach ($items->take(5) as $lastAppt) {
                        /** @var Appointment $lastAppt */
                        $client = $lastAppt->client;
                        $barber = $lastAppt->barber;
                        $lastDate = $lastAppt->date->toDateString();
                        $daysSince = max(1, (int) Carbon::parse($lastDate)->startOfDay()->diffInDays($referenceDay, false));

                        $whatsappUrl = $this->buildWhatsAppInviteUrl($client->phone, $client->name, $barber->name, $daysSince);

                        $created += $this->createIfMissing(
                            userId: (int) $barberUserId,
                            type: UserNotification::TYPE_INACTIVE_CLIENT,
                            uniqueKey: "inactive_client:{$barberUserId}:{$client->id}:{$targetDate}",
                            notificationDate: $targetDate,
                            title: "Reconecta con {$client->name}",
                            message: "Hace {$daysSince} días fue su último corte contigo ({$lastDate}). Escríbele para invitarlo a agendar su próxima cita.",
                            data: [
                                'reason' => 'inactive',
                                'client_id' => $client->id,
                                'client_name' => $client->name,
                                'client_phone' => $client->phone,
                                'days_since' => $daysSince,
                                'last_visit_date' => $lastDate,
                                'barber_name' => $barber->name,
                                'whatsapp_url' => $whatsappUrl,
                            ]
                        );
                        $notifiedClientIds[$client->id] = true;
                    }
                }

                // Para Recepción (sin perfil de barbero): sugerencias generales de clientes inactivos (máx. 5 por día)
                $staffQuery = User::query()
                    ->whereIn('role', [User::ROLE_ADMIN, User::ROLE_RECEPCIONISTA])
                    ->whereDoesntHave('barber');
                if ($onlyUser !== null) {
                    if (($onlyUser->isAdmin() || $onlyUser->isRecepcionista()) && ! $onlyUser->barber) {
                        $staffQuery->where('id', $onlyUser->id);
                    } else {
                        $staffQuery->whereRaw('1 = 0');
                    }
                }

                foreach ($staffQuery->get(['id']) as $staffUser) {
                    foreach ($inactiveCandidates->take(5) as $lastAppt) {
                        /** @var Appointment $lastAppt */
                        $client = $lastAppt->client;
                        $barberName = $lastAppt->barber?->name ?? 'Mister Barber';
                        $lastDate = $lastAppt->date->toDateString();
                        $daysSince = max(1, (int) Carbon::parse($lastDate)->startOfDay()->diffInDays($referenceDay, false));
                        $whatsappUrl = $this->buildWhatsAppInviteUrl($client->phone, $client->name, $barberName, $daysSince);

                        $created += $this->createIfMissing(
                            userId: $staffUser->id,
                            type: UserNotification::TYPE_INACTIVE_CLIENT,
                            uniqueKey: "inactive_client:{$staffUser->id}:{$client->id}:{$targetDate}",
                            notificationDate: $targetDate,
                            title: "Cliente sin corte: {$client->name}",
                            message: "Lleva {$daysSince} días sin visitarnos (último corte con {$barberName} el {$lastDate}). Contáctalo para agendar.",
                            data: [
                                'reason' => 'inactive',
                                'client_id' => $client->id,
                                'client_name' => $client->name,
                                'client_phone' => $client->phone,
                                'days_since' => $daysSince,
                                'last_visit_date' => $lastDate,
                                'barber_name' => $barberName,
                                'whatsapp_url' => $whatsappUrl,
                            ]
                        );
                        $notifiedClientIds[$client->id] = true;
                    }
                }
            }
        }

        // Parte 2: Clientes que cancelaron su cita y no han vuelto a agendar ni tienen corte posterior
        $created += $this->dispatchCancelledFollowUpSuggestions($targetDate, $onlyUser, $notifiedClientIds);

        return $created;
    }

    /**
     * Detecta clientes que cancelaron su cita y no tienen un corte completado posterior ni cita futura activa,
     * para alertar al barbero (y recepción) que les escriba por WhatsApp para reagendar.
     *
     * @param  array<int, bool>  $alreadyNotifiedClientIds
     */
    private function dispatchCancelledFollowUpSuggestions(
        string $targetDate,
        ?User $onlyUser,
        array $alreadyNotifiedClientIds = []
    ): int {
        $created = 0;

        $latestCancelledByClient = Appointment::query()
            ->selectRaw('appointments.client_id, MAX(appointments.date) as last_cancelled_date')
            ->join('users', 'users.id', '=', 'appointments.client_id')
            ->where('appointments.status', Appointment::STATUS_CANCELADA)
            ->where('users.role', User::ROLE_CLIENTE)
            ->where('users.is_walkin', false)
            ->groupBy('appointments.client_id')
            ->pluck('last_cancelled_date', 'client_id');

        if ($latestCancelledByClient->isEmpty()) {
            return 0;
        }

        $candidateIds = $latestCancelledByClient
            ->keys()
            ->map(fn ($id) => (int) $id)
            ->filter(fn (int $id) => ! isset($alreadyNotifiedClientIds[$id]))
            ->values()
            ->all();

        if (empty($candidateIds)) {
            return 0;
        }

        // Excluir quienes ya tienen una cita futura o de hoy activa (pendiente/confirmada)
        $clientsWithActiveUpcoming = Appointment::query()
            ->whereIn('client_id', $candidateIds)
            ->whereDate('date', '>=', $targetDate)
            ->whereIn('status', [Appointment::STATUS_PENDIENTE, Appointment::STATUS_CONFIRMADA])
            ->pluck('client_id')
            ->unique()
            ->flip();

        // Verificar si tuvieron una cita completada DESPUÉS de su cancelación
        $latestCompletedByClient = Appointment::query()
            ->selectRaw('client_id, MAX(date) as last_completed_date')
            ->whereIn('client_id', $candidateIds)
            ->where('status', Appointment::STATUS_COMPLETADA)
            ->groupBy('client_id')
            ->pluck('last_completed_date', 'client_id');

        $eligibleIds = [];
        foreach ($candidateIds as $clientId) {
            if ($clientsWithActiveUpcoming->has($clientId)) {
                continue;
            }
            $cancelledDate = substr((string) $latestCancelledByClient->get($clientId), 0, 10);
            $completedDate = $latestCompletedByClient->has($clientId)
                ? substr((string) $latestCompletedByClient->get($clientId), 0, 10)
                : null;

            if ($completedDate !== null && $completedDate > $cancelledDate) {
                continue;
            }
            $eligibleIds[] = $clientId;
        }

        if (empty($eligibleIds)) {
            return 0;
        }

        $cancelledAppointments = Appointment::query()
            ->with(['client:id,name,phone,role,is_walkin', 'barber:id,user_id,name,is_active'])
            ->whereIn('client_id', $eligibleIds)
            ->where('status', Appointment::STATUS_CANCELADA)
            ->orderByDesc('date')
            ->orderByDesc('id')
            ->get();

        $latestByClient = [];
        foreach ($cancelledAppointments as $appt) {
            if (isset($latestByClient[$appt->client_id])) {
                continue;
            }
            $latestByClient[$appt->client_id] = $appt;
        }

        $candidates = collect($latestByClient)->values();
        if ($candidates->isEmpty()) {
            return 0;
        }

        // Notificar a cada barbero sobre sus clientes que cancelaron y no reagendaron
        $byBarberUser = $candidates
            ->filter(fn (Appointment $a) => $a->barber && $a->barber->is_active && $a->barber->user_id)
            ->groupBy(fn (Appointment $a) => (int) $a->barber->user_id);

        foreach ($byBarberUser as $barberUserId => $items) {
            if ($onlyUser !== null && $onlyUser->id !== (int) $barberUserId) {
                continue;
            }

            foreach ($items->take(5) as $cancelledAppt) {
                /** @var Appointment $cancelledAppt */
                $client = $cancelledAppt->client;
                $barber = $cancelledAppt->barber;
                $cancelledDate = $cancelledAppt->date->toDateString();
                $whatsappUrl = $this->buildCancelledFollowUpWhatsAppUrl($client->phone, $client->name, $barber->name, $cancelledDate);

                $created += $this->createIfMissing(
                    userId: (int) $barberUserId,
                    type: UserNotification::TYPE_INACTIVE_CLIENT,
                    uniqueKey: "cancelled_followup:{$barberUserId}:{$client->id}:{$targetDate}",
                    notificationDate: $targetDate,
                    title: "Reagenda a {$client->name} (canceló cita)",
                    message: "Canceló su cita del {$cancelledDate} contigo y no ha vuelto a agendar. Escríbele por WhatsApp para invitarlo a programar cita.",
                    data: [
                        'reason' => 'cancelled_no_reschedule',
                        'client_id' => $client->id,
                        'client_name' => $client->name,
                        'client_phone' => $client->phone,
                        'cancelled_date' => $cancelledDate,
                        'barber_name' => $barber->name,
                        'whatsapp_url' => $whatsappUrl,
                    ]
                );
            }
        }

        // Para Recepción (sin perfil de barbero)
        $staffQuery = User::query()
            ->whereIn('role', [User::ROLE_ADMIN, User::ROLE_RECEPCIONISTA])
            ->whereDoesntHave('barber');
        if ($onlyUser !== null) {
            if (($onlyUser->isAdmin() || $onlyUser->isRecepcionista()) && ! $onlyUser->barber) {
                $staffQuery->where('id', $onlyUser->id);
            } else {
                $staffQuery->whereRaw('1 = 0');
            }
        }

        foreach ($staffQuery->get(['id']) as $staffUser) {
            foreach ($candidates->take(5) as $cancelledAppt) {
                /** @var Appointment $cancelledAppt */
                $client = $cancelledAppt->client;
                $barberName = $cancelledAppt->barber?->name ?? 'Mister Barber';
                $cancelledDate = $cancelledAppt->date->toDateString();
                $whatsappUrl = $this->buildCancelledFollowUpWhatsAppUrl($client->phone, $client->name, $barberName, $cancelledDate);

                $created += $this->createIfMissing(
                    userId: $staffUser->id,
                    type: UserNotification::TYPE_INACTIVE_CLIENT,
                    uniqueKey: "cancelled_followup:{$staffUser->id}:{$client->id}:{$targetDate}",
                    notificationDate: $targetDate,
                    title: "Cita cancelada sin reagendar: {$client->name}",
                    message: "Canceló su cita del {$cancelledDate} con {$barberName} y aún no ha reagendado. Contáctalo por WhatsApp.",
                    data: [
                        'reason' => 'cancelled_no_reschedule',
                        'client_id' => $client->id,
                        'client_name' => $client->name,
                        'client_phone' => $client->phone,
                        'cancelled_date' => $cancelledDate,
                        'barber_name' => $barberName,
                        'whatsapp_url' => $whatsappUrl,
                    ]
                );
            }
        }

        return $created;
    }

    /**
     * Crea la notificación si no existe o actualiza título/mensaje/datos en sitio sin alterar read_at.
     *
     * @param  array<string, mixed>  $data
     */
    private function upsertNotification(
        int $userId,
        string $type,
        string $uniqueKey,
        string $notificationDate,
        string $title,
        string $message,
        array $data = []
    ): int {
        $existing = UserNotification::query()->where('unique_key', $uniqueKey)->first();

        if (! $existing) {
            UserNotification::create([
                'user_id' => $userId,
                'type' => $type,
                'unique_key' => $uniqueKey,
                'title' => $title,
                'message' => $message,
                'data' => $data,
                'notification_date' => $notificationDate,
            ]);

            return 1;
        }

        if (
            $existing->title !== $title
            || $existing->message !== $message
            || $existing->data != $data
        ) {
            $existing->update([
                'title' => $title,
                'message' => $message,
                'data' => $data,
            ]);
        }

        return 0;
    }

    /**
     * @param  array<string, mixed>  $data
     */
    private function createIfMissing(
        int $userId,
        string $type,
        string $uniqueKey,
        string $notificationDate,
        string $title,
        string $message,
        array $data = []
    ): int {
        $notification = UserNotification::firstOrCreate(
            ['unique_key' => $uniqueKey],
            [
                'user_id' => $userId,
                'type' => $type,
                'title' => $title,
                'message' => $message,
                'data' => $data,
                'notification_date' => $notificationDate,
            ]
        );

        return $notification->wasRecentlyCreated ? 1 : 0;
    }

    private function buildWhatsAppInviteUrl(?string $phone, string $clientName, string $barberName, int $daysSince): ?string
    {
        $digits = preg_replace('/\D+/', '', (string) $phone);
        if (! $digits) {
            return null;
        }

        $cleanPhone = strlen($digits) === 10 ? "52{$digits}" : $digits;
        $text = "¡Hola {$clientName}! Soy {$barberName} de Mister Barber. Ya pasaron {$daysSince} días desde tu último corte, ¿te apartamos lugar esta semana?";

        return 'https://wa.me/'.$cleanPhone.'?text='.rawurlencode($text);
    }

    private function buildCancelledFollowUpWhatsAppUrl(?string $phone, string $clientName, string $barberName, string $cancelledDate): ?string
    {
        $digits = preg_replace('/\D+/', '', (string) $phone);
        if (! $digits) {
            return null;
        }

        $cleanPhone = strlen($digits) === 10 ? "52{$digits}" : $digits;
        $text = "¡Hola {$clientName}! Soy {$barberName} de Mister Barber. Vi que se canceló tu cita del {$cancelledDate} y aún no has reagendado, ¿te apartamos un nuevo horario esta semana?";

        return 'https://wa.me/'.$cleanPhone.'?text='.rawurlencode($text);
    }

    // =========================================================================
    // NOTIFICACIONES EXCLUSIVAS DE BARBER EL VALLE (SOLO USUARIOS CON ACCESO)
    // =========================================================================

    /**
     * @return array<int, int>
     */
    private function getElValleRecipientIds(?User $onlyUser): array
    {
        if ($onlyUser !== null) {
            return $onlyUser->hasElValleAccess() ? [$onlyUser->id] : [];
        }

        return User::query()
            ->where(function ($q) {
                $q->where('has_el_valle_access', true)
                    ->orWhere('role', User::ROLE_ADMIN);
            })
            ->pluck('id')
            ->map(fn ($id) => (int) $id)
            ->all();
    }

    private function pruneStaleElValleNotifications(string $targetDate, bool $isToday, ?User $onlyUser = null): void
    {
        $recipientIds = $this->getElValleRecipientIds($onlyUser);
        if (empty($recipientIds)) {
            return;
        }

        $upcomingNotifs = UserNotification::query()
            ->where('type', UserNotification::TYPE_UPCOMING_APPOINTMENT)
            ->where('unique_key', 'like', 'el_valle_upcoming:%')
            ->whereIn('user_id', $recipientIds)
            ->get(['id', 'unique_key', 'data']);

        if ($upcomingNotifs->isNotEmpty()) {
            $map = [];
            foreach ($upcomingNotifs as $n) {
                $apptId = $n->data['el_valle_appointment_id'] ?? null;
                if (! $apptId && preg_match('/^el_valle_upcoming:\d+:(\d+)$/', (string) $n->unique_key, $m)) {
                    $apptId = (int) $m[1];
                }
                $map[$n->id] = $apptId ? (int) $apptId : null;
            }

            $apptIds = array_values(array_unique(array_filter($map)));
            $appts = empty($apptIds)
                ? collect()
                : ElValleAppointment::query()
                    ->whereIn('id', $apptIds)
                    ->get(['id', 'date', 'status'])
                    ->keyBy('id');

            $idsToDelete = [];
            foreach ($upcomingNotifs as $n) {
                $apptId = $map[$n->id] ?? null;
                /** @var ElValleAppointment|null $appt */
                $appt = $apptId ? $appts->get($apptId) : null;
                if (
                    ! $appt
                    || ! in_array($appt->status, [ElValleAppointment::STATUS_PENDIENTE, ElValleAppointment::STATUS_CONFIRMADA], true)
                    || ($isToday && $appt->date && $appt->date->toDateString() < $targetDate)
                ) {
                    $idsToDelete[] = $n->id;
                }
            }

            if (! empty($idsToDelete)) {
                UserNotification::query()->whereIn('id', $idsToDelete)->delete();
            }
        }

        if ($isToday) {
            UserNotification::query()
                ->where('type', UserNotification::TYPE_DAILY_AGENDA)
                ->where('unique_key', 'like', 'el_valle_daily:%')
                ->whereIn('user_id', $recipientIds)
                ->whereDate('notification_date', '<', $targetDate)
                ->delete();
        }
    }

    private function dispatchElValleDailyAgenda(string $targetDate, ?User $onlyUser): int
    {
        $recipientIds = $this->getElValleRecipientIds($onlyUser);
        if (empty($recipientIds)) {
            return 0;
        }

        $appointments = ElValleAppointment::query()
            ->with(['client:id,name,phone', 'service:id,name', 'services:id,name'])
            ->whereDate('date', $targetDate)
            ->whereIn('status', [ElValleAppointment::STATUS_PENDIENTE, ElValleAppointment::STATUS_CONFIRMADA])
            ->orderBy('start_time')
            ->get();

        if ($appointments->isEmpty()) {
            $keys = array_map(fn (int $uid) => "el_valle_daily:{$uid}:{$targetDate}", $recipientIds);
            UserNotification::query()->whereIn('unique_key', $keys)->delete();

            return 0;
        }

        $created = 0;
        $count = $appointments->count();
        /** @var ElValleAppointment $first */
        $first = $appointments->first();
        $firstTime = substr((string) $first->start_time, 0, 5);
        $clientName = $first->client?->name ?? 'Cliente';
        $summary = $first->services_summary ?: ($first->service?->name ?? 'Servicio');

        foreach ($recipientIds as $uid) {
            $created += $this->upsertNotification(
                userId: $uid,
                type: UserNotification::TYPE_DAILY_AGENDA,
                uniqueKey: "el_valle_daily:{$uid}:{$targetDate}",
                notificationDate: $targetDate,
                title: sprintf('Barber El Valle hoy: %d %s', $count, $count === 1 ? 'cita' : 'citas'),
                message: "Tu próxima cita en El Valle es a las {$firstTime} con {$clientName} ({$summary}).",
                data: [
                    'source' => 'el_valle',
                    'route' => '/panel/el-valle',
                    'date' => $targetDate,
                    'appointments_count' => $count,
                    'first_start_time' => $firstTime,
                ]
            );
        }

        return $created;
    }

    private function dispatchElValleUpcomingAppointments(string $targetDate, bool $isToday, ?User $onlyUser): int
    {
        $recipientIds = $this->getElValleRecipientIds($onlyUser);
        if (empty($recipientIds)) {
            return 0;
        }

        $query = ElValleAppointment::query()
            ->with(['client:id,name,phone', 'service:id,name', 'services:id,name'])
            ->whereDate('date', $targetDate)
            ->whereIn('status', [ElValleAppointment::STATUS_PENDIENTE, ElValleAppointment::STATUS_CONFIRMADA])
            ->orderBy('start_time');

        if ($isToday) {
            $now = now();
            $nowTime = $now->format('H:i:s');
            $windowLimit = $now->copy()->addHours(self::UPCOMING_WINDOW_HOURS);
            $windowEnd = $windowLimit->isSameDay($now) ? $windowLimit->format('H:i:s') : '23:59:59';
            $query->where('end_time', '>=', $nowTime)
                ->where('start_time', '<=', $windowEnd);
        }

        $appointments = $query->get();
        $created = 0;

        foreach ($appointments as $appt) {
            $startShort = substr((string) $appt->start_time, 0, 5);
            $endShort = substr((string) $appt->end_time, 0, 5);
            $clientName = $appt->client?->name ?? 'Cliente';
            $servicesSummary = $appt->services_summary ?: ($appt->service?->name ?? 'Servicio');

            foreach ($recipientIds as $uid) {
                $created += $this->upsertNotification(
                    userId: $uid,
                    type: UserNotification::TYPE_UPCOMING_APPOINTMENT,
                    uniqueKey: "el_valle_upcoming:{$uid}:{$appt->id}",
                    notificationDate: $targetDate,
                    title: "Barber El Valle · {$startShort} con {$clientName}",
                    message: "{$servicesSummary} ({$startShort} – {$endShort}) · Barber El Valle.",
                    data: [
                        'source' => 'el_valle',
                        'route' => '/panel/el-valle',
                        'el_valle_appointment_id' => $appt->id,
                        'date' => $targetDate,
                        'start_time' => $startShort,
                        'end_time' => $endShort,
                        'client_id' => $appt->client_id,
                        'client_name' => $clientName,
                        'client_phone' => $appt->client?->phone,
                        'services_summary' => $servicesSummary,
                    ]
                );
            }
        }

        return $created;
    }

    private function dispatchElValleFollowUpSuggestions(string $targetDate, ?User $onlyUser): int
    {
        $recipientIds = $this->getElValleRecipientIds($onlyUser);
        if (empty($recipientIds)) {
            return 0;
        }

        $created = 0;
        $notifiedClientIds = [];
        $referenceDay = Carbon::parse($targetDate)->startOfDay();
        $cutoffDate = $referenceDay->copy()->subDays(self::INACTIVE_DAYS_THRESHOLD)->toDateString();

        // 1. Clientes de El Valle con +30 días sin corte completado y sin cita futura activa
        $latestCompletedByClient = ElValleAppointment::query()
            ->selectRaw('client_id, MAX(date) as last_date')
            ->where('status', ElValleAppointment::STATUS_COMPLETADA)
            ->groupBy('client_id')
            ->havingRaw('MAX(date) < ?', [$cutoffDate])
            ->pluck('last_date', 'client_id');

        if ($latestCompletedByClient->isNotEmpty()) {
            $candidateIds = $latestCompletedByClient->keys()->map(fn ($id) => (int) $id)->all();
            $withUpcoming = ElValleAppointment::query()
                ->whereIn('client_id', $candidateIds)
                ->whereDate('date', '>=', $targetDate)
                ->whereIn('status', [ElValleAppointment::STATUS_PENDIENTE, ElValleAppointment::STATUS_CONFIRMADA])
                ->pluck('client_id')
                ->unique()
                ->flip();

            $eligibleIds = array_values(array_filter($candidateIds, fn (int $id) => ! $withUpcoming->has($id)));
            if (! empty($eligibleIds)) {
                $clients = \App\Models\ElValleClient::whereIn('id', $eligibleIds)->limit(5)->get();
                foreach ($clients as $client) {
                    $lastDate = substr((string) $latestCompletedByClient->get($client->id), 0, 10);
                    $daysSince = max(1, (int) Carbon::parse($lastDate)->startOfDay()->diffInDays($referenceDay, false));
                    $waUrl = $this->buildElValleWhatsAppUrl(
                        $client->phone,
                        "¡Hola {$client->name}! Soy Angélica de Barber El Valle. Ya pasaron {$daysSince} días desde tu último corte, ¿te apartamos lugar este sábado?"
                    );

                    foreach ($recipientIds as $uid) {
                        $created += $this->createIfMissing(
                            userId: $uid,
                            type: UserNotification::TYPE_INACTIVE_CLIENT,
                            uniqueKey: "el_valle_inactive:{$uid}:{$client->id}:{$targetDate}",
                            notificationDate: $targetDate,
                            title: "El Valle · Reconecta con {$client->name}",
                            message: "Hace {$daysSince} días fue su último corte en Barber El Valle ({$lastDate}). Escríbele para agendar este sábado.",
                            data: [
                                'source' => 'el_valle',
                                'route' => '/panel/el-valle',
                                'reason' => 'inactive',
                                'client_id' => $client->id,
                                'client_name' => $client->name,
                                'client_phone' => $client->phone,
                                'days_since' => $daysSince,
                                'last_visit_date' => $lastDate,
                                'whatsapp_url' => $waUrl,
                            ]
                        );
                    }
                    $notifiedClientIds[$client->id] = true;
                }
            }
        }

        // 2. Clientes de El Valle que cancelaron cita y no han vuelto a agendar ni tienen corte posterior
        $latestCancelledByClient = ElValleAppointment::query()
            ->selectRaw('client_id, MAX(date) as last_cancelled_date')
            ->where('status', ElValleAppointment::STATUS_CANCELADA)
            ->groupBy('client_id')
            ->pluck('last_cancelled_date', 'client_id');

        if ($latestCancelledByClient->isNotEmpty()) {
            $cancelCandidateIds = $latestCancelledByClient->keys()
                ->map(fn ($id) => (int) $id)
                ->filter(fn (int $id) => ! isset($notifiedClientIds[$id]))
                ->values()
                ->all();

            if (! empty($cancelCandidateIds)) {
                $withUpcoming = ElValleAppointment::query()
                    ->whereIn('client_id', $cancelCandidateIds)
                    ->whereDate('date', '>=', $targetDate)
                    ->whereIn('status', [ElValleAppointment::STATUS_PENDIENTE, ElValleAppointment::STATUS_CONFIRMADA])
                    ->pluck('client_id')
                    ->unique()
                    ->flip();

                $completedAfter = ElValleAppointment::query()
                    ->selectRaw('client_id, MAX(date) as last_completed_date')
                    ->whereIn('client_id', $cancelCandidateIds)
                    ->where('status', ElValleAppointment::STATUS_COMPLETADA)
                    ->groupBy('client_id')
                    ->pluck('last_completed_date', 'client_id');

                $eligibleCancelIds = [];
                foreach ($cancelCandidateIds as $cid) {
                    if ($withUpcoming->has($cid)) {
                        continue;
                    }
                    $cDate = substr((string) $latestCancelledByClient->get($cid), 0, 10);
                    $compDate = $completedAfter->has($cid) ? substr((string) $completedAfter->get($cid), 0, 10) : null;
                    if ($compDate !== null && $compDate > $cDate) {
                        continue;
                    }
                    $eligibleCancelIds[] = $cid;
                }

                if (! empty($eligibleCancelIds)) {
                    $clients = \App\Models\ElValleClient::whereIn('id', $eligibleCancelIds)->limit(5)->get();
                    foreach ($clients as $client) {
                        $cDate = substr((string) $latestCancelledByClient->get($client->id), 0, 10);
                        $waUrl = $this->buildElValleWhatsAppUrl(
                            $client->phone,
                            "¡Hola {$client->name}! Soy Angélica de Barber El Valle. Vi que se canceló tu cita del {$cDate} y aún no has reagendado, ¿te apartamos lugar este próximo sábado?"
                        );

                        foreach ($recipientIds as $uid) {
                            $created += $this->createIfMissing(
                                userId: $uid,
                                type: UserNotification::TYPE_INACTIVE_CLIENT,
                                uniqueKey: "el_valle_cancelled:{$uid}:{$client->id}:{$targetDate}",
                                notificationDate: $targetDate,
                                title: "El Valle · Reagenda a {$client->name} (canceló cita)",
                                message: "Canceló su cita del {$cDate} en Barber El Valle y no ha reagendado. Escríbele por WhatsApp.",
                                data: [
                                    'source' => 'el_valle',
                                    'route' => '/panel/el-valle',
                                    'reason' => 'cancelled_no_reschedule',
                                    'client_id' => $client->id,
                                    'client_name' => $client->name,
                                    'client_phone' => $client->phone,
                                    'cancelled_date' => $cDate,
                                    'whatsapp_url' => $waUrl,
                                ]
                            );
                        }
                    }
                }
            }
        }

        return $created;
    }

    private function buildElValleWhatsAppUrl(?string $phone, string $text): ?string
    {
        $digits = preg_replace('/\D+/', '', (string) $phone);
        if (! $digits) {
            return null;
        }

        $cleanPhone = strlen($digits) === 10 ? "52{$digits}" : $digits;

        return 'https://wa.me/'.$cleanPhone.'?text='.rawurlencode($text);
    }
}
