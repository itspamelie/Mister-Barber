<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('appointment_service', function (Blueprint $table) {
            $table->id();
            $table->foreignId('appointment_id')->constrained('appointments')->cascadeOnDelete();
            $table->foreignId('service_id')->constrained('services')->restrictOnDelete();
            $table->unsignedInteger('duration_minutes');
            $table->decimal('price', 10, 2)->nullable();
            $table->timestamps();

            $table->unique(['appointment_id', 'service_id']);
        });

        $services = DB::table('services')->get()->keyBy('id');
        $appointments = DB::table('appointments')->get(['id', 'service_id', 'created_at', 'updated_at']);

        foreach ($appointments as $appt) {
            $service = $services->get($appt->service_id);
            if (! $service) {
                continue;
            }

            DB::table('appointment_service')->insert([
                'appointment_id' => $appt->id,
                'service_id' => $appt->service_id,
                'duration_minutes' => (int) $service->duration_minutes,
                'price' => $service->price,
                'created_at' => $appt->created_at ?? now(),
                'updated_at' => $appt->updated_at ?? now(),
            ]);
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('appointment_service');
    }
};
