<?php

namespace App\Http\Requests\Barber;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Validator;

class UpdateBarberScheduleRequest extends FormRequest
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
            'schedules' => ['required', 'array', 'min:1', 'max:7'],
            'schedules.*.day_of_week' => ['required', 'integer', 'between:0,6', 'distinct'],
            'schedules.*.is_working_day' => ['required', 'boolean'],
            'schedules.*.start_time' => ['nullable', 'regex:/^\d{2}:\d{2}(:\d{2})?$/'],
            'schedules.*.end_time' => ['nullable', 'regex:/^\d{2}:\d{2}(:\d{2})?$/'],
        ];
    }

    public function withValidator(Validator $validator): void
    {
        $validator->after(function (Validator $validator) {
            $schedules = $this->input('schedules', []);

            if (! is_array($schedules)) {
                return;
            }

            foreach ($schedules as $index => $item) {
                $isWorking = filter_var($item['is_working_day'] ?? false, FILTER_VALIDATE_BOOLEAN);

                if (! $isWorking) {
                    continue;
                }

                $start = $item['start_time'] ?? null;
                $end = $item['end_time'] ?? null;

                if (! $start) {
                    $validator->errors()->add("schedules.{$index}.start_time", 'La hora de entrada es obligatoria en días laborales.');
                }

                if (! $end) {
                    $validator->errors()->add("schedules.{$index}.end_time", 'La hora de salida es obligatoria en días laborales.');
                }

                if ($start && $end && strtotime($end) <= strtotime($start)) {
                    $validator->errors()->add("schedules.{$index}.end_time", 'La hora de salida debe ser posterior a la hora de entrada.');
                }
            }
        });
    }
}
