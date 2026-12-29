<?php

namespace App\Models;

use Database\Factories\UserFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\HasApiTokens;

class User extends Authenticatable
{
    /** @use HasFactory<UserFactory> */
    use HasApiTokens, HasFactory, Notifiable;

    public const ROLE_ADMIN = 'admin';
    public const ROLE_RECEPCIONISTA = 'recepcionista';
    public const ROLE_BARBERO = 'barbero';
    public const ROLE_CLIENTE = 'cliente';

    public const ROLES = [
        self::ROLE_ADMIN,
        self::ROLE_RECEPCIONISTA,
        self::ROLE_BARBERO,
        self::ROLE_CLIENTE,
    ];

    protected $fillable = [
        'name',
        'phone',
        'email',
        'password',
        'role',
        'is_walkin',
        'has_el_valle_access',
        'photo_path',
        'created_by',
    ];

    protected $appends = [
        'photo_url',
    ];

    protected $hidden = [
        'password',
        'remember_token',
    ];

    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
            'is_walkin' => 'boolean',
            'has_el_valle_access' => 'boolean',
        ];
    }

    public function barber(): HasOne
    {
        return $this->hasOne(Barber::class);
    }

    public function clientAppointments(): HasMany
    {
        return $this->hasMany(Appointment::class, 'client_id');
    }

    public function createdAppointments(): HasMany
    {
        return $this->hasMany(Appointment::class, 'created_by');
    }

    public function isAdmin(): bool
    {
        return $this->role === self::ROLE_ADMIN;
    }

    public function isRecepcionista(): bool
    {
        return $this->role === self::ROLE_RECEPCIONISTA;
    }

    public function isBarbero(): bool
    {
        return $this->role === self::ROLE_BARBERO;
    }

    public function isCliente(): bool
    {
        return $this->role === self::ROLE_CLIENTE;
    }

    public function hasElValleAccess(): bool
    {
        return (bool) $this->has_el_valle_access || $this->isAdmin();
    }

    /**
     * @param  string|array<int, string>  $roles
     */
    public function hasRole(string|array $roles): bool
    {
        return in_array($this->role, (array) $roles, true);
    }

    public function getPhotoUrlAttribute(): ?string
    {
        $path = $this->photo_path;

        if (! $path && $this->relationLoaded('barber') && $this->barber?->photo_path) {
            $path = $this->barber->photo_path;
        }

        if (! $path) {
            return null;
        }

        if (str_starts_with($path, 'http://') || str_starts_with($path, 'https://')) {
            return $path;
        }

        return Storage::disk('public')->url($path);
    }
}
