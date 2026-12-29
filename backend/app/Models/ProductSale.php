<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class ProductSale extends Model
{
    public const PAYMENT_EFECTIVO = 'efectivo';
    public const PAYMENT_TARJETA = 'tarjeta';
    public const PAYMENT_TRANSFERENCIA = 'transferencia';

    public const PAYMENT_METHODS = [
        self::PAYMENT_EFECTIVO,
        self::PAYMENT_TARJETA,
        self::PAYMENT_TRANSFERENCIA,
    ];

    protected $fillable = [
        'ticket_number',
        'client_id',
        'customer_name',
        'customer_phone',
        'payment_method',
        'total_amount',
        'sold_by',
        'sold_at',
        'notes',
    ];

    protected $appends = [
        'display_customer_name',
        'display_customer_phone',
        'whatsapp_ticket_text',
        'whatsapp_url',
    ];

    protected function casts(): array
    {
        return [
            'total_amount' => 'decimal:2',
            'sold_at' => 'datetime',
        ];
    }

    public function items(): HasMany
    {
        return $this->hasMany(ProductSaleItem::class);
    }

    public function seller(): BelongsTo
    {
        return $this->belongsTo(User::class, 'sold_by');
    }

    public function client(): BelongsTo
    {
        return $this->belongsTo(User::class, 'client_id');
    }

    public function getDisplayCustomerNameAttribute(): string
    {
        if (! empty($this->customer_name)) {
            return (string) $this->customer_name;
        }

        if ($this->relationLoaded('client') && $this->client) {
            return (string) $this->client->name;
        }

        return 'Cliente mostrador';
    }

    public function getDisplayCustomerPhoneAttribute(): ?string
    {
        if (! empty($this->customer_phone)) {
            return (string) $this->customer_phone;
        }

        if ($this->relationLoaded('client') && $this->client?->phone) {
            return (string) $this->client->phone;
        }

        return null;
    }

    public function getWhatsappTicketTextAttribute(): string
    {
        $dateText = $this->sold_at ? $this->sold_at->format('d/m/Y H:i') : now()->format('d/m/Y H:i');
        $sellerName = $this->relationLoaded('seller') && $this->seller ? $this->seller->name : 'Equipo Mister Barber';
        $paymentLabel = match ($this->payment_method) {
            self::PAYMENT_TARJETA => 'Tarjeta',
            self::PAYMENT_TRANSFERENCIA => 'Transferencia',
            default => 'Efectivo',
        };

        $lines = [
            '✂️ *MISTER BARBER — TICKET DE COMPRA*',
            "Folio: *{$this->ticket_number}*",
            "Fecha: {$dateText}",
            "Cliente: {$this->display_customer_name}",
            "Atendió: {$sellerName}",
            '--------------------------------',
        ];

        if ($this->relationLoaded('items')) {
            foreach ($this->items as $item) {
                $sub = number_format((float) $item->subtotal, 2);
                $lines[] = "• {$item->quantity}x {$item->product_name} — \${$sub}";
            }
        }

        $totalFormatted = number_format((float) $this->total_amount, 2);
        $lines[] = '--------------------------------';
        $lines[] = "*TOTAL: \${$totalFormatted} MXN*";
        $lines[] = "Pago: {$paymentLabel}";
        $lines[] = '';
        $lines[] = '¡Gracias por tu compra en Mister Barber! 💈';

        return implode("\n", $lines);
    }

    public function getWhatsappUrlAttribute(): ?string
    {
        $phone = $this->display_customer_phone;
        $digits = preg_replace('/\D+/', '', (string) $phone);
        if (! $digits) {
            return null;
        }

        $cleanPhone = strlen($digits) === 10 ? "52{$digits}" : $digits;

        return 'https://wa.me/'.$cleanPhone.'?text='.rawurlencode($this->whatsapp_ticket_text);
    }
}
