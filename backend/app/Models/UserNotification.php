<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class UserNotification extends Model
{
    use HasFactory;

    public const TYPE_DAILY_AGENDA = 'daily_agenda';
    public const TYPE_UPCOMING_APPOINTMENT = 'upcoming_appointment';
    public const TYPE_INACTIVE_CLIENT = 'inactive_client';

    protected $fillable = [
        'user_id',
        'type',
        'title',
        'message',
        'data',
        'notification_date',
        'unique_key',
        'read_at',
    ];

    protected function casts(): array
    {
        return [
            'data' => 'array',
            'notification_date' => 'date:Y-m-d',
            'read_at' => 'datetime',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
