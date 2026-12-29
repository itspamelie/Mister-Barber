<?php

use App\Services\NotificationDispatchService;
use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Artisan::command('notifications:send-daily {--date= : Fecha YYYY-MM-DD (por defecto hoy)}', function (NotificationDispatchService $service) {
    $date = $this->option('date') ?: null;
    $summary = $service->dispatchDailyMorning($date);

    $this->info(sprintf(
        'Notificaciones generadas para %s — Agenda diaria: %d | Citas próximas: %d | Clientes inactivos: %d (Total: %d)',
        $summary['date'],
        $summary['daily_agenda'],
        $summary['upcoming_appointment'],
        $summary['inactive_client'],
        $summary['total_created']
    ));
})->purpose('Genera recordatorios matutinos de citas del día y clientes sin corte reciente para cada barbero.');

Schedule::command('notifications:send-daily')->dailyAt('08:00');

Artisan::command('appointments:complete-past', function () {
    $updated = \App\Models\Appointment::completePastAppointments(force: true);
    $updatedElValle = \App\Models\ElValleAppointment::completePastAppointments();
    $this->info("Citas de fechas pasadas marcadas como completadas: {$updated} (El Valle: {$updatedElValle})");
})->purpose('Marca automáticamente como completadas las citas de días anteriores.');

Schedule::command('appointments:complete-past')->dailyAt('00:05');
