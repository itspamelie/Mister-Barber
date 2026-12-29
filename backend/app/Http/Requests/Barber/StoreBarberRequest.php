<?php

namespace App\Http\Requests\Barber;

use Illuminate\Foundation\Http\FormRequest;

class StoreBarberRequest extends FormRequest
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
            'user_id' => ['nullable', 'integer', 'exists:users,id', 'unique:barbers,user_id'],
            'name' => ['required', 'string', 'max:255'],
            'phone' => ['required', 'string', 'max:30'],
            'photo' => ['nullable', 'image', 'max:4096'],
            'photo_path' => ['nullable', 'string', 'max:255'],
            'daily_rent_amount' => ['nullable', 'numeric', 'min:0'],
            'pays_rent' => ['nullable', 'boolean'],
            'is_active' => ['nullable', 'boolean'],
            'create_account' => ['nullable', 'boolean'],
            'email' => ['required_if:create_account,true', 'nullable', 'email', 'max:255', 'unique:users,email'],
            'password' => ['required_if:create_account,true', 'nullable', 'string', 'min:6'],
            'schedules' => ['nullable', 'array'],
            'schedules.*.day_of_week' => ['required_with:schedules', 'integer', 'between:0,6', 'distinct'],
            'schedules.*.is_working_day' => ['required_with:schedules', 'boolean'],
            'schedules.*.start_time' => ['nullable', 'date_format:H:i,H:i:s'],
            'schedules.*.end_time' => ['nullable', 'date_format:H:i,H:i:s', 'after:schedules.*.start_time'],
        ];
    }
}
