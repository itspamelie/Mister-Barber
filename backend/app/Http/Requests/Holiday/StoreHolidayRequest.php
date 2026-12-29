<?php

namespace App\Http\Requests\Holiday;

use Carbon\Carbon;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

class StoreHolidayRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        if ((! $this->filled('month') || ! $this->filled('day')) && $this->filled('date')) {
            try {
                $parsed = Carbon::createFromFormat('Y-m-d', (string) $this->input('date'));
                $this->merge([
                    'month' => $parsed->month,
                    'day' => $parsed->day,
                ]);
            } catch (\Throwable) {
                // La validación estándar reportará el formato inválido
            }
        }
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'month' => ['required', 'integer', 'between:1,12'],
            'day' => [
                'required',
                'integer',
                'between:1,31',
                Rule::unique('holidays', 'day')->where(fn ($query) => $query->where('month', (int) $this->input('month'))),
            ],
            'date' => ['nullable', 'date_format:Y-m-d'],
            'reason' => ['required', 'string', 'max:255'],
        ];
    }

    public function messages(): array
    {
        return [
            'day.unique' => 'Ya existe un día inhábil registrado para esa fecha (día y mes).',
        ];
    }

    public function withValidator(Validator $validator): void
    {
        $validator->after(function (Validator $validator) {
            $month = (int) $this->input('month');
            $day = (int) $this->input('day');

            if ($month >= 1 && $month <= 12 && $day >= 1 && $day <= 31 && ! checkdate($month, $day, 2000)) {
                $validator->errors()->add('day', 'La combinación de día y mes no es una fecha válida.');
            }
        });
    }
}
