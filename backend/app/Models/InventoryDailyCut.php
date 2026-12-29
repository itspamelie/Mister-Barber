<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class InventoryDailyCut extends Model
{
    protected $fillable = [
        'date',
        'sales_count',
        'total_units_sold',
        'total_revenue',
        'items_snapshot',
        'notes',
        'closed_by',
        'closed_at',
    ];

    protected function casts(): array
    {
        return [
            'date' => 'date:Y-m-d',
            'sales_count' => 'integer',
            'total_units_sold' => 'integer',
            'total_revenue' => 'decimal:2',
            'items_snapshot' => 'array',
            'closed_at' => 'datetime',
        ];
    }

    public function closedByUser(): BelongsTo
    {
        return $this->belongsTo(User::class, 'closed_by');
    }
}
