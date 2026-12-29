<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class ProfileController extends Controller
{
    private const SEEDED_BARBER_PHOTOS = [
        'barbers/angelica.jpg',
        'barbers/chino1.jpg',
        'barbers/coby.jpg',
        'barbers/rauldelarosa.jpg',
    ];

    public function update(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        $user->load('barber');

        $validated = $request->validate([
            'name' => ['sometimes', 'required', 'string', 'max:255'],
            'phone' => [
                'sometimes',
                'required',
                'string',
                'max:30',
                Rule::unique('users', 'phone')->ignore($user->id),
            ],
            'email' => [
                'sometimes',
                'nullable',
                'email',
                'max:255',
                Rule::unique('users', 'email')->ignore($user->id),
            ],
            'photo' => ['nullable', 'image', 'max:4096'],
        ], [
            'phone.unique' => 'Ese número de teléfono ya está registrado en otra cuenta.',
            'email.unique' => 'Ese correo electrónico ya está registrado en otra cuenta.',
        ]);

        $updates = [];
        if (array_key_exists('name', $validated)) {
            $updates['name'] = trim($validated['name']);
        }
        if (array_key_exists('phone', $validated)) {
            $updates['phone'] = trim($validated['phone']);
        }
        if (array_key_exists('email', $validated)) {
            $email = trim((string) ($validated['email'] ?? ''));
            $updates['email'] = $email !== '' ? strtolower($email) : null;
        }

        if ($request->hasFile('photo')) {
            $folder = $user->barber ? 'barbers' : 'avatars';
            $oldPath = $user->photo_path ?: $user->barber?->photo_path;
            $newPath = $request->file('photo')->store($folder, 'public');

            if (
                $oldPath
                && ! in_array($oldPath, self::SEEDED_BARBER_PHOTOS, true)
                && Storage::disk('public')->exists($oldPath)
            ) {
                Storage::disk('public')->delete($oldPath);
            }

            $updates['photo_path'] = $newPath;
        }

        if ($updates !== []) {
            $user->update($updates);
        }

        if ($user->barber) {
            $barberUpdates = [];
            if (array_key_exists('name', $updates)) {
                $barberUpdates['name'] = $updates['name'];
            }
            if (array_key_exists('phone', $updates)) {
                $barberUpdates['phone'] = $updates['phone'];
            }
            if (array_key_exists('photo_path', $updates)) {
                $barberUpdates['photo_path'] = $updates['photo_path'];
            }
            if ($barberUpdates !== []) {
                $user->barber->update($barberUpdates);
            }
        }

        $freshUser = $user->fresh()->load('barber.schedules');

        return response()->json([
            'message' => 'Perfil actualizado correctamente.',
            'user' => $freshUser,
        ]);
    }

    public function updatePassword(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        $validated = $request->validate([
            'current_password' => ['required', 'string'],
            'password' => ['required', 'string', 'min:6', 'confirmed'],
        ], [
            'password.confirmed' => 'La confirmación de la nueva contraseña no coincide.',
            'password.min' => 'La nueva contraseña debe tener al menos 6 caracteres.',
        ]);

        if (! $user->password || ! Hash::check($validated['current_password'], $user->password)) {
            throw ValidationException::withMessages([
                'current_password' => ['La contraseña actual es incorrecta.'],
            ]);
        }

        $user->update([
            'password' => Hash::make($validated['password']),
        ]);

        return response()->json([
            'message' => 'Contraseña actualizada correctamente.',
        ]);
    }
}
