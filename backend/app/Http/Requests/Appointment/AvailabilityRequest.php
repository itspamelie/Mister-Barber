<?php

namespace App\Http\Requests\Appointment;

use Illuminate\Foundation\Http\FormRequest;

class AvailabilityRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        $rawIds = $this->input('service_ids');

        if (is_string($rawIds) && trim($rawIds) !== '') {
            $parsed = array_values(array_unique(array_filter(
                array_map('intval', explode(',', $rawIds)),
                fn (int $id) => $id > 0
            )));
            $this->merge([
                'service_ids' => $parsed,
                'service_id' => $this->input('service_id') ?: ($parsed[0] ?? null),
            ]);
        } elseif (is_array($rawIds) && count($rawIds) > 0) {
            $parsed = array_values(array_unique(array_map('intval', $rawIds)));
            $this->merge([
                'service_ids' => $parsed,
                'service_id' => $this->input('service_id') ?: $parsed[0],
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
            'barber_id' => ['required', 'integer', 'exists:barbers,id'],
            'date' => ['required', 'date_format:Y-m-d'],
            'service_id' => ['required_without:service_ids', 'integer', 'exists:services,id'],
            'service_ids' => ['required_without:service_id', 'array', 'min:1'],
            'service_ids.*' => ['integer', 'exists:services,id'],
            'step_minutes' => ['nullable', 'integer', 'min:5', 'max:60'],
            'ignore_appointment_id' => ['nullable', 'integer', 'exists:appointments,id'],
        ];
    }
}
