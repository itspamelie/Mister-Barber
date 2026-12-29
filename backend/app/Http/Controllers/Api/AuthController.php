<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Auth\LoginRequest;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Symfony\Component\HttpFoundation\Response;

class AuthController extends Controller
{
    public function login(LoginRequest $request): JsonResponse
    {
        $identifier = trim((string) ($request->validated('login') ?? $request->validated('email')));
        $lowerIdentifier = strtolower($identifier);
        $digitsOnly = preg_replace('/\D+/', '', $identifier);
        $password = (string) $request->validated('password');

        $user = User::query()
            ->where(function ($query) use ($identifier, $lowerIdentifier, $digitsOnly) {
                $query->whereRaw('LOWER(email) = ?', [$lowerIdentifier])
                    ->orWhere('phone', $identifier);

                if ($digitsOnly !== '' && $digitsOnly !== $identifier) {
                    $query->orWhere('phone', $digitsOnly);
                }
            })
            ->first();

        if (! $user || ! $user->password || ! Hash::check($password, $user->password)) {
            return response()->json([
                'message' => 'Credenciales inválidas.',
            ], Response::HTTP_UNAUTHORIZED);
        }

        if ($user->isCliente()) {
            return response()->json([
                'message' => 'El inicio de sesión para clientes aún no está habilitado.',
            ], Response::HTTP_FORBIDDEN);
        }

        $deviceName = $request->validated('device_name') ?: 'web-client';
        $token = $user->createToken($deviceName)->plainTextToken;

        $user->load('barber.schedules');

        return response()->json([
            'token' => $token,
            'token_type' => 'Bearer',
            'user' => $user,
        ]);
    }

    public function me(Request $request): JsonResponse
    {
        $user = $request->user();
        $user?->load('barber.schedules');

        return response()->json([
            'user' => $user,
        ]);
    }

    public function logout(Request $request): JsonResponse
    {
        $request->user()?->currentAccessToken()?->delete();

        return response()->json([
            'message' => 'Sesión cerrada correctamente.',
        ]);
    }
}
