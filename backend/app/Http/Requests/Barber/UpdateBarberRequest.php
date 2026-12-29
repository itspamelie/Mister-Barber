<?php

namespace App\Http\Requests\Barber;

use App\Models\Barber;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateBarberRequest extends FormRequest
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
        /** @var Barber $barber */
        $barber = $this->route('barber');

        return [
            'user_id' => [
                'sometimes',
                'nullable',
                'integer',
                'exists:users,id',
                Rule::unique('barbers', 'user_id')->ignore($barber->id),
            ],
            'name' => ['sometimes', 'required', 'string', 'max:255'],
            'phone' => ['sometimes', 'required', 'string', 'max:30'],
            'photo' => ['nullable', 'image', 'max:4096'],
            'photo_path' => ['sometimes', 'nullable', 'string', 'max:255'],
            'daily_rent_amount' => ['sometimes', 'numeric', 'min:0'],
            'pays_rent' => ['sometimes', 'boolean'],
            'is_active' => ['sometimes', 'boolean'],
        ];
    }
}
