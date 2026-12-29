<?php

namespace App\Http\Requests\Appointment;

use App\Models\Appointment;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateAppointmentRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        $serviceIds = $this->input('service_ids');

        if (is_array($serviceIds) && count($serviceIds) > 0) {
            $normalized = array_values(array_unique(array_map('intval', $serviceIds)));
            $this->merge([
                'service_ids' => $normalized,
                'service_id' => $normalized[0],
            ]);
        } elseif ($this->filled('service_id') && ! $this->has('service_ids')) {
            $this->merge([
                'service_ids' => [(int) $this->input('service_id')],
            ]);
        }
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'client_id' => ['sometimes', 'integer', 'exists:users,id'],
            'barber_id' => ['sometimes', 'integer', 'exists:barbers,id'],
            'service_id' => ['sometimes', 'integer', 'exists:services,id'],
            'service_ids' => ['sometimes', 'array', 'min:1'],
            'service_ids.*' => ['integer', 'distinct', 'exists:services,id'],
            'date' => ['sometimes', 'date_format:Y-m-d'],
            'start_time' => ['sometimes', 'regex:/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/'],
            'status' => ['sometimes', Rule::in(Appointment::STATUSES)],
            'discount_applied' => ['sometimes', 'boolean'],
            'discount_amount' => ['sometimes', 'nullable', 'numeric', 'min:0'],
            'discount_reason' => ['sometimes', 'nullable', 'string', 'max:255'],
            'notes' => ['sometimes', 'nullable', 'string', 'max:1000'],
        ];
    }
}
