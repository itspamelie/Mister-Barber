<?php

namespace App\Http\Requests\RentPayment;

use App\Models\BarberRentPayment;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateRentPaymentRequest extends FormRequest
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
            'amount' => ['sometimes', 'numeric', 'min:0'],
            'status' => ['sometimes', Rule::in(BarberRentPayment::STATUSES)],
            'notes' => ['sometimes', 'nullable', 'string', 'max:1000'],
        ];
    }
}
