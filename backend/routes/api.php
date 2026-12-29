<?php

use App\Http\Controllers\Api\AppointmentController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\AvailabilityController;
use App\Http\Controllers\Api\BarberController;
use App\Http\Controllers\Api\BarberStatsController;
use App\Http\Controllers\Api\ClientController;
use App\Http\Controllers\Api\ElValleController;
use App\Http\Controllers\Api\HolidayController;
use App\Http\Controllers\Api\NotificationController;
use App\Http\Controllers\Api\ProductController;
use App\Http\Controllers\Api\ProductSaleController;
use App\Http\Controllers\Api\ProfileController;
use App\Http\Controllers\Api\PublicShowcaseController;
use App\Http\Controllers\Api\RentPaymentController;
use App\Http\Controllers\Api\ServiceController;
use Illuminate\Support\Facades\Route;

Route::get('/public/showcase', [PublicShowcaseController::class, 'index']);
Route::post('/notifications/dispatch-daily', [NotificationController::class, 'dispatchDaily']);

Route::prefix('auth')->group(function () {
    Route::post('/login', [AuthController::class, 'login']);

    Route::middleware('auth:sanctum')->group(function () {
        Route::get('/me', [AuthController::class, 'me']);
        Route::post('/logout', [AuthController::class, 'logout']);
    });
});

Route::middleware(['auth:sanctum', 'role:admin,recepcionista,barbero'])->group(function () {
    // Consulta general para todos los roles internos
    Route::get('/services', [ServiceController::class, 'index']);
    Route::get('/services/{service}', [ServiceController::class, 'show']);

    Route::get('/holidays', [HolidayController::class, 'index']);
    Route::get('/holidays/{holiday}', [HolidayController::class, 'show']);

    Route::get('/barbers', [BarberController::class, 'index']);
    Route::get('/barbers/{barber}', [BarberController::class, 'show']);
    Route::get('/barbers/{barber}/schedules', [BarberController::class, 'schedules']);

    // Disponibilidad de horarios
    Route::get('/availability', [AvailabilityController::class, 'index']);

    // Notificaciones del usuario (citas próximas, agenda diaria y clientes inactivos)
    Route::get('/notifications', [NotificationController::class, 'index']);
    Route::patch('/notifications/{notification}/read', [NotificationController::class, 'markAsRead']);
    Route::post('/notifications/read-all', [NotificationController::class, 'markAllAsRead']);

    // Configuración de perfil del usuario (foto, teléfono, correo y contraseña)
    Route::match(['post', 'put', 'patch'], '/profile', [ProfileController::class, 'update']);
    Route::put('/profile/password', [ProfileController::class, 'updatePassword']);

    // Estadísticas del barbero (propio barbero o administrador)
    Route::get('/barber-stats', [BarberStatsController::class, 'index']);

    // Clientes (lectura, alta y edición por personal interno)
    Route::get('/clients', [ClientController::class, 'index']);
    Route::post('/clients', [ClientController::class, 'store']);
    Route::get('/clients/{client}', [ClientController::class, 'show']);
    Route::match(['put', 'patch'], '/clients/{client}', [ClientController::class, 'update']);

    // Citas (barbero restringido a su propia agenda en el controlador)
    Route::get('/appointments', [AppointmentController::class, 'index']);
    Route::post('/appointments', [AppointmentController::class, 'store']);
    Route::get('/appointments/{appointment}', [AppointmentController::class, 'show']);
    Route::match(['put', 'patch'], '/appointments/{appointment}', [AppointmentController::class, 'update']);
    Route::patch('/appointments/{appointment}/cancel', [AppointmentController::class, 'cancel']);
    Route::delete('/appointments/{appointment}', [AppointmentController::class, 'destroy']);

    // Inventario y ventas: barberos y recepcionista solo consultan productos y registran ventas
    Route::get('/products', [ProductController::class, 'index']);
    Route::get('/product-sales', [ProductSaleController::class, 'index']);
    Route::post('/product-sales', [ProductSaleController::class, 'store']);

    // Módulos exclusivos de Administrador
    Route::middleware('role:admin')->group(function () {
        Route::post('/products', [ProductController::class, 'store']);
        Route::match(['post', 'put', 'patch'], '/products/{product}', [ProductController::class, 'update']);
        Route::post('/products/{product}/adjust-stock', [ProductController::class, 'adjustStock']);
        Route::delete('/products/{product}', [ProductController::class, 'destroy']);
        Route::get('/inventory/daily-cut', [ProductSaleController::class, 'dailyCut']);
        Route::post('/inventory/daily-cut', [ProductSaleController::class, 'storeDailyCut']);
        Route::delete('/product-sales/{productSale}', [ProductSaleController::class, 'destroy']);

        // Barber El Valle (exclusivo para Angélica / admin con acceso — operación de sábados)
        Route::prefix('el-valle')->group(function () {
            Route::get('/dashboard', [ElValleController::class, 'dashboard']);
            Route::get('/availability', [ElValleController::class, 'availability']);

            Route::get('/appointments', [ElValleController::class, 'appointmentsIndex']);
            Route::post('/appointments', [ElValleController::class, 'appointmentsStore']);
            Route::match(['put', 'patch'], '/appointments/{appointment}', [ElValleController::class, 'appointmentsUpdate']);
            Route::delete('/appointments/{appointment}', [ElValleController::class, 'appointmentsDestroy']);

            Route::get('/clients', [ElValleController::class, 'clientsIndex']);
            Route::post('/clients', [ElValleController::class, 'clientsStore']);
            Route::get('/clients/{client}', [ElValleController::class, 'clientsShow']);
            Route::match(['put', 'patch'], '/clients/{client}', [ElValleController::class, 'clientsUpdate']);
            Route::delete('/clients/{client}', [ElValleController::class, 'clientsDestroy']);

            Route::get('/services', [ElValleController::class, 'servicesIndex']);
            Route::post('/services', [ElValleController::class, 'servicesStore']);
            Route::match(['put', 'patch'], '/services/{service}', [ElValleController::class, 'servicesUpdate']);
            Route::delete('/services/{service}', [ElValleController::class, 'servicesDestroy']);
        });
        Route::post('/services', [ServiceController::class, 'store']);
        Route::match(['put', 'patch'], '/services/{service}', [ServiceController::class, 'update']);
        Route::delete('/services/{service}', [ServiceController::class, 'destroy']);

        Route::post('/holidays', [HolidayController::class, 'store']);
        Route::match(['put', 'patch'], '/holidays/{holiday}', [HolidayController::class, 'update']);
        Route::delete('/holidays/{holiday}', [HolidayController::class, 'destroy']);

        Route::post('/barbers', [BarberController::class, 'store']);
        Route::match(['put', 'patch'], '/barbers/{barber}', [BarberController::class, 'update']);
        Route::delete('/barbers/{barber}', [BarberController::class, 'destroy']);
        Route::put('/barbers/{barber}/schedules', [BarberController::class, 'updateSchedules']);

        Route::delete('/clients/{client}', [ClientController::class, 'destroy']);

        Route::get('/rent-payments/daily', [RentPaymentController::class, 'dailySummary']);
        Route::get('/rent-payments', [RentPaymentController::class, 'index']);
        Route::post('/rent-payments', [RentPaymentController::class, 'store']);
        Route::get('/rent-payments/{rentPayment}', [RentPaymentController::class, 'show']);
        Route::match(['put', 'patch'], '/rent-payments/{rentPayment}', [RentPaymentController::class, 'update']);
        Route::delete('/rent-payments/{rentPayment}', [RentPaymentController::class, 'destroy']);
    });
});
