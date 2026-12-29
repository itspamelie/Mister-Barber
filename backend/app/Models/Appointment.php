<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Support\Facades\Cache;

class Appointment extends Model
{
    use HasFactory;

    public const STATUS_PENDIENTE = 'pendiente';
    public const STATUS_CONFIRMADA = 'confirmada';
    public const STATUS_COMPLETADA = 'completada';
    public const STATUS_CANCELADA = 'cancelada';

    public const STATUSES = [
        self::STATUS_PENDIENTE,
        self::STATUS_CONFIRMADA,
        self::STATUS_COMPLETADA,
        self::STATUS_CANCELADA,
    ];

    protected $fillable = [
        'client_id',
        'guest_name',
        'barber_id',
        'service_id',
        'date',
        'start_time',
        'end_time',
        'status',
        'discount_applied',
        'discount_amount',
        'discount_reason',
        'notes',
        'created_by',
    ];

    protected $appends = [
        'total_duration_minutes',
        'total_price',
        'services_summary',
        'display_client_name',
    ];

    protected function casts(): array
    {
        return [
            'date' => 'date:Y-m-d',
            'discount_applied' => 'boolean',
            'discount_amount' => 'decimal:2',
        ];
    }

    public function client(): BelongsTo
    {
        return $this->belongsTo(User::class, 'client_id');
    }

    public function barber(): BelongsTo
    {
        return $this->belongsTo(Barber::class);
    }

    public function service(): BelongsTo
    {
        return $this->belongsTo(Service::class);
    }

    public function services(): BelongsToMany
    {
        return $this->belongsToMany(Service::class, 'appointment_service')
            ->withPivot(['duration_minutes', 'price'])
            ->withTimestamps();
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function getTotalDurationMinutesAttribute(): int
    {
        if ($this->relationLoaded('services') && $this->services->isNotEmpty()) {
            return (int) $this->services->sum(
                fn (Service $service) => (int) ($service->pivot->duration_minutes ?? $service->duration_minutes ?? 0)
            );
        }

        if ($this->relationLoaded('service') && $this->service) {
            return (int) $this->service->duration_minutes;
        }

        return 0;
    }

    public function getTotalPriceAttribute(): string
    {
        if ($this->relationLoaded('services') && $this->services->isNotEmpty()) {
            $sum = (float) $this->services->sum(
                fn (Service $service) => (float) ($service->pivot->price ?? $service->price ?? 0)
            );

            return number_format($sum, 2, '.', '');
        }

        if ($this->relationLoaded('service') && $this->service) {
            return number_format((float) ($this->service->price ?? 0), 2, '.', '');
        }

        return '0.00';
    }

    public function getServicesSummaryAttribute(): string
    {
        if ($this->relationLoaded('services') && $this->services->isNotEmpty()) {
            return $this->services->pluck('name')->implode(' + ');
        }

        if ($this->relationLoaded('service') && $this->service) {
            return (string) $this->service->name;
        }

        return '';
    }

    public function getDisplayClientNameAttribute(): string
    {
        if (! empty($this->guest_name)) {
            return (string) $this->guest_name;
        }

        if ($this->relationLoaded('client') && $this->client) {
            return (string) $this->client->name;
        }

        return 'Cliente';
    }

    /**
     * Marca automáticamente como completadas las citas pendientes/confirmadas
     * cuya fecha ya pasó (anteriores a la fecha actual).
     */
    public static function completePastAppointments(?string $referenceDate = null, bool $force = false): int
    {
        $today = $referenceDate ?? now()->toDateString();
        $canUseCache = $referenceDate === null && ! $force && ! app()->runningUnitTests();
        $cacheKey = "appointments:past_completed:{$today}";

        if ($canUseCache && Cache::has($cacheKey)) {
            return 0;
        }

        $updated = static::query()
            ->whereDate('date', '<', $today)
            ->whereIn('status', [self::STATUS_PENDIENTE, self::STATUS_CONFIRMADA])
            ->update([
                'status' => self::STATUS_COMPLETADA,
                'updated_at' => now(),
            ]);

        if ($canUseCache) {
            Cache::put($cacheKey, true, now()->endOfDay());
        }

        return $updated;
    }
}
