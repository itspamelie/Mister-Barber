<?php

namespace App\Http\Requests\Appointment;

use App\Models\Appointment;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreAppointmentRequest extends FormRequest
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
                'service_id' => $this->input('service_id') ?: $normalized[0],
            ]);
        } elseif ($this->filled('service_id')) {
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
            'client_id' => ['required_without:client', 'nullable', 'integer', 'exists:users,id'],
            'client' => ['required_without:client_id', 'nullable', 'array'],
            'client.name' => ['required_with:client', 'string', 'max:255'],
            'client.phone' => ['required_with:client', 'string', 'max:30'],
            'client.email' => ['nullable', 'email', 'max:255'],
            'barber_id' => ['nullable', 'integer', 'exists:barbers,id'],
            'service_id' => ['required_without:service_ids', 'integer', 'exists:services,id'],
            'service_ids' => ['required_without:service_id', 'array', 'min:1'],
            'service_ids.*' => ['integer', 'distinct', 'exists:services,id'],
            'date' => ['required', 'date_format:Y-m-d'],
            'start_time' => ['required', 'regex:/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/'],
            'status' => ['nullable', Rule::in(Appointment::STATUSES)],
            'discount_applied' => ['nullable', 'boolean'],
            'discount_amount' => ['nullable', 'numeric', 'min:0'],
            'discount_reason' => ['nullable', 'string', 'max:255'],
            'notes' => ['nullable', 'string', 'max:1000'],
        ];
    }
}
