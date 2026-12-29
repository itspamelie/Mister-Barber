<?php

namespace App\Http\Requests\RentPayment;

use App\Models\BarberRentPayment;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreRentPaymentRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'barber_id' => ['required', 'integer', 'exists:barbers,id'],
            'date' => ['required', 'date_format:Y-m-d'],
            'amount' => ['nullable', 'numeric', 'min:0'],
            'status' => ['required', Rule::in(BarberRentPayment::STATUSES)],
            'notes' => ['nullable', 'string', 'max:1000'],
        ];
    }
}
