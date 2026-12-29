<?php

namespace App\Models;

use Carbon\Carbon;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class Holiday extends Model
{
    use HasFactory;

    private const MONTH_NAMES = [
        1 => 'enero',
        2 => 'febrero',
        3 => 'marzo',
        4 => 'abril',
        5 => 'mayo',
        6 => 'junio',
        7 => 'julio',
        8 => 'agosto',
        9 => 'septiembre',
        10 => 'octubre',
        11 => 'noviembre',
        12 => 'diciembre',
    ];

    protected $fillable = [
        'month',
        'day',
        'date',
        'reason',
    ];

    protected $appends = [
        'month_day',
        'formatted_date',
    ];

    protected function casts(): array
    {
        return [
            'month' => 'integer',
            'day' => 'integer',
            'date' => 'date:Y-m-d',
        ];
    }

    public static function findForDate(string|Carbon $date): ?self
    {
        $carbon = $date instanceof Carbon ? $date : Carbon::parse($date);

        return static::query()
            ->where('month', $carbon->month)
            ->where('day', $carbon->day)
            ->first();
    }

    public function getMonthDayAttribute(): string
    {
        return sprintf('%02d-%02d', (int) $this->month, (int) $this->day);
    }

    public function getFormattedDateAttribute(): string
    {
        $monthName = self::MONTH_NAMES[(int) $this->month] ?? '';

        return trim("{$this->day} de {$monthName}");
    }

    public function nextOccurrence(?Carbon $from = null): Carbon
    {
        $reference = ($from ? $from->copy() : now())->startOfDay();
        $year = $reference->year;

        $candidate = $this->occurrenceForYear($year);
        if ($candidate->lt($reference)) {
            $candidate = $this->occurrenceForYear($year + 1);
        }

        return $candidate;
    }

    public function occurrenceForYear(int $year): Carbon
    {
        $month = max(1, min(12, (int) $this->month));
        $maxDay = Carbon::create($year, $month, 1)->daysInMonth;
        $day = max(1, min($maxDay, (int) $this->day));

        return Carbon::create($year, $month, $day)->startOfDay();
    }
}
