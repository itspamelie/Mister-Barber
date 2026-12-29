<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class BarberRentPayment extends Model
{
    use HasFactory;

    public const STATUS_PAGADO = 'pagado';
    public const STATUS_PENDIENTE = 'pendiente';

    public const STATUSES = [
        self::STATUS_PAGADO,
        self::STATUS_PENDIENTE,
    ];

    protected $fillable = [
        'barber_id',
        'date',
        'amount',
        'status',
        'paid_at',
        'notes',
    ];

    protected function casts(): array
    {
        return [
            'date' => 'date:Y-m-d',
            'amount' => 'decimal:2',
            'paid_at' => 'datetime',
        ];
    }

    public function barber(): BelongsTo
    {
        return $this->belongsTo(Barber::class);
    }
}
