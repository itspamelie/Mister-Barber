<?php

namespace App\Http\Requests\Service;

use App\Models\Service;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateServiceRequest extends FormRequest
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
        /** @var Service $service */
        $service = $this->route('service');

        return [
            'name' => [
                'sometimes',
                'required',
                'string',
                'max:255',
                Rule::unique('services', 'name')->ignore($service->id),
            ],
            'duration_minutes' => ['sometimes', 'required', 'integer', 'min:5', 'max:480'],
            'price' => ['sometimes', 'nullable', 'numeric', 'min:0'],
            'photo' => ['nullable', 'image', 'max:4096'],
            'photo_path' => ['sometimes', 'nullable', 'string', 'max:255'],
            'remove_photo' => ['nullable', 'boolean'],
            'is_active' => ['sometimes', 'boolean'],
        ];
    }
}
