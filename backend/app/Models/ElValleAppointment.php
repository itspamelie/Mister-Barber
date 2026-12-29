<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

class ElValleAppointment extends Model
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
        'service_id',
        'date',
        'start_time',
        'end_time',
        'status',
        'discount_applied',
        'discount_amount',
        'discount_reason',
        'notes',
    ];

    protected $appends = [
        'total_duration_minutes',
        'total_price',
        'services_summary',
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
        return $this->belongsTo(ElValleClient::class, 'client_id');
    }

    public function service(): BelongsTo
    {
        return $this->belongsTo(ElValleService::class, 'service_id');
    }

    public function services(): BelongsToMany
    {
        return $this->belongsToMany(ElValleService::class, 'el_valle_appointment_service', 'appointment_id', 'service_id')
            ->withPivot(['duration_minutes', 'price'])
            ->withTimestamps();
    }

    public function getTotalDurationMinutesAttribute(): int
    {
        if ($this->relationLoaded('services') && $this->services->isNotEmpty()) {
            return (int) $this->services->sum(
                fn (ElValleService $service) => (int) ($service->pivot->duration_minutes ?? $service->duration_minutes ?? 0)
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
                fn (ElValleService $service) => (float) ($service->pivot->price ?? $service->price ?? 0)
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

    public static function completePastAppointments(?string $referenceDate = null): int
    {
        $today = $referenceDate ?? now()->toDateString();

        return static::query()
            ->whereDate('date', '<', $today)
            ->whereIn('status', [self::STATUS_PENDIENTE, self::STATUS_CONFIRMADA])
            ->update([
                'status' => self::STATUS_COMPLETADA,
                'updated_at' => now(),
            ]);
    }
}
