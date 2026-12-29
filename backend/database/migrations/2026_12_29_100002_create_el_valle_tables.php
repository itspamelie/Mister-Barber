<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->boolean('has_el_valle_access')->default(false)->after('is_walkin');
        });

        // Habilitar acceso a Barber El Valle para cuentas administradoras (Angélica y admin técnico)
        DB::table('users')
            ->where('role', 'admin')
            ->update(['has_el_valle_access' => true]);

        Schema::create('el_valle_clients', function (Blueprint $table) {
            $table->id();
            $table->string('name');
            $table->string('phone', 30)->unique();
            $table->string('email')->nullable();
            $table->text('notes')->nullable();
            $table->timestamps();
        });

        Schema::create('el_valle_services', function (Blueprint $table) {
            $table->id();
            $table->string('name');
            $table->unsignedSmallInteger('duration_minutes')->default(30);
            $table->decimal('price', 10, 2);
            $table->boolean('is_active')->default(true);
            $table->timestamps();
        });

        Schema::create('el_valle_appointments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('client_id')->constrained('el_valle_clients')->restrictOnDelete();
            $table->foreignId('service_id')->constrained('el_valle_services')->restrictOnDelete();
            $table->date('date');
            $table->time('start_time');
            $table->time('end_time');
            $table->enum('status', ['pendiente', 'confirmada', 'completada', 'cancelada'])->default('confirmada')->index();
            $table->boolean('discount_applied')->default(false);
            $table->decimal('discount_amount', 10, 2)->default(0);
            $table->string('discount_reason')->nullable();
            $table->text('notes')->nullable();
            $table->timestamps();

            $table->index(['date', 'start_time']);
        });

        Schema::create('el_valle_appointment_service', function (Blueprint $table) {
            $table->id();
            $table->foreignId('appointment_id')->constrained('el_valle_appointments')->cascadeOnDelete();
            $table->foreignId('service_id')->constrained('el_valle_services')->restrictOnDelete();
            $table->unsignedSmallInteger('duration_minutes');
            $table->decimal('price', 10, 2)->default(0);
            $table->timestamps();

            $table->unique(['appointment_id', 'service_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('el_valle_appointment_service');
        Schema::dropIfExists('el_valle_appointments');
        Schema::dropIfExists('el_valle_services');
        Schema::dropIfExists('el_valle_clients');

        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn('has_el_valle_access');
        });
    }
};
