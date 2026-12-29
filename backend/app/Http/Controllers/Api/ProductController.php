<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\InventoryMovement;
use App\Models\Product;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\Response;

class ProductController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = Product::query()->orderBy('name');

        if ($request->has('is_active')) {
            $query->where('is_active', filter_var($request->query('is_active'), FILTER_VALIDATE_BOOLEAN));
        }

        return response()->json([
            'data' => $query->get(),
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'description' => ['nullable', 'string', 'max:1000'],
            'price' => ['required', 'numeric', 'min:0'],
            'stock' => ['required', 'integer', 'min:0'],
            'min_stock' => ['nullable', 'integer', 'min:0'],
            'is_active' => ['nullable', 'boolean'],
            'photo' => ['nullable', 'image', 'max:4096'],
        ]);

        $photoPath = null;
        if ($request->hasFile('photo')) {
            $photoPath = $request->file('photo')->store('products', 'public');
        }

        $product = DB::transaction(function () use ($validated, $photoPath, $request) {
            $created = Product::create([
                'name' => trim($validated['name']),
                'description' => isset($validated['description']) && trim((string) $validated['description']) !== ''
                    ? trim((string) $validated['description'])
                    : null,
                'price' => round((float) $validated['price'], 2),
                'stock' => (int) $validated['stock'],
                'min_stock' => (int) ($validated['min_stock'] ?? 3),
                'photo_path' => $photoPath,
                'is_active' => array_key_exists('is_active', $validated)
                    ? filter_var($validated['is_active'], FILTER_VALIDATE_BOOLEAN)
                    : true,
            ]);

            if ($created->stock > 0) {
                InventoryMovement::create([
                    'product_id' => $created->id,
                    'type' => InventoryMovement::TYPE_ENTRADA,
                    'quantity_change' => $created->stock,
                    'stock_before' => 0,
                    'stock_after' => $created->stock,
                    'user_id' => $request->user()->id,
                    'notes' => 'Inventario inicial del producto',
                ]);
            }

            return $created;
        });

        return response()->json([
            'message' => 'Producto creado correctamente.',
            'data' => $product,
        ], Response::HTTP_CREATED);
    }

    public function update(Request $request, Product $product): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['sometimes', 'required', 'string', 'max:255'],
            'description' => ['nullable', 'string', 'max:1000'],
            'price' => ['sometimes', 'required', 'numeric', 'min:0'],
            'stock' => ['sometimes', 'required', 'integer', 'min:0'],
            'min_stock' => ['nullable', 'integer', 'min:0'],
            'is_active' => ['nullable', 'boolean'],
            'photo' => ['nullable', 'image', 'max:4096'],
            'remove_photo' => ['nullable', 'boolean'],
            'stock_note' => ['nullable', 'string', 'max:255'],
        ]);

        $photoPath = $product->photo_path;

        if ($request->hasFile('photo')) {
            if ($photoPath && Storage::disk('public')->exists($photoPath)) {
                Storage::disk('public')->delete($photoPath);
            }
            $photoPath = $request->file('photo')->store('products', 'public');
        } elseif (filter_var($request->input('remove_photo', false), FILTER_VALIDATE_BOOLEAN)) {
            if ($photoPath && Storage::disk('public')->exists($photoPath)) {
                Storage::disk('public')->delete($photoPath);
            }
            $photoPath = null;
        }

        $updated = DB::transaction(function () use ($product, $validated, $photoPath, $request) {
            $oldStock = (int) $product->stock;
            $newStock = array_key_exists('stock', $validated) ? (int) $validated['stock'] : $oldStock;

            $product->update([
                'name' => array_key_exists('name', $validated) ? trim($validated['name']) : $product->name,
                'description' => array_key_exists('description', $validated)
                    ? (trim((string) $validated['description']) !== '' ? trim((string) $validated['description']) : null)
                    : $product->description,
                'price' => array_key_exists('price', $validated) ? round((float) $validated['price'], 2) : $product->price,
                'stock' => $newStock,
                'min_stock' => array_key_exists('min_stock', $validated) && $validated['min_stock'] !== null
                    ? (int) $validated['min_stock']
                    : $product->min_stock,
                'photo_path' => $photoPath,
                'is_active' => array_key_exists('is_active', $validated)
                    ? filter_var($validated['is_active'], FILTER_VALIDATE_BOOLEAN)
                    : $product->is_active,
            ]);

            if ($newStock !== $oldStock) {
                $diff = $newStock - $oldStock;
                InventoryMovement::create([
                    'product_id' => $product->id,
                    'type' => $diff > 0 ? InventoryMovement::TYPE_ENTRADA : InventoryMovement::TYPE_AJUSTE,
                    'quantity_change' => $diff,
                    'stock_before' => $oldStock,
                    'stock_after' => $newStock,
                    'user_id' => $request->user()->id,
                    'notes' => trim((string) ($validated['stock_note'] ?? '')) ?: 'Actualización manual de inventario',
                ]);
            }

            return $product->fresh();
        });

        return response()->json([
            'message' => 'Producto actualizado correctamente.',
            'data' => $updated,
        ]);
    }

    public function adjustStock(Request $request, Product $product): JsonResponse
    {
        $validated = $request->validate([
            'type' => ['required', 'in:entrada,ajuste'],
            'quantity' => ['required', 'integer'],
            'notes' => ['nullable', 'string', 'max:255'],
        ]);

        $type = $validated['type'];
        $qty = (int) $validated['quantity'];

        $updated = DB::transaction(function () use ($product, $type, $qty, $validated, $request) {
            /** @var Product $locked */
            $locked = Product::whereKey($product->id)->lockForUpdate()->firstOrFail();
            $before = (int) $locked->stock;

            if ($type === InventoryMovement::TYPE_ENTRADA) {
                $delta = abs($qty);
                $after = $before + $delta;
            } else {
                // En ajuste el valor recibido es el nuevo stock exacto o delta; usamos delta firmado si es ajuste relativo o stock exacto si viene positivo
                $after = max(0, $before + $qty);
                $delta = $after - $before;
            }

            $locked->update(['stock' => $after]);

            if ($delta !== 0) {
                InventoryMovement::create([
                    'product_id' => $locked->id,
                    'type' => $type,
                    'quantity_change' => $delta,
                    'stock_before' => $before,
                    'stock_after' => $after,
                    'user_id' => $request->user()->id,
                    'notes' => trim((string) ($validated['notes'] ?? '')) ?: ($type === 'entrada' ? 'Reabastecimiento de inventario' : 'Ajuste manual de inventario'),
                ]);
            }

            return $locked->fresh();
        });

        return response()->json([
            'message' => 'Inventario actualizado correctamente.',
            'data' => $updated,
        ]);
    }

    public function destroy(Product $product): JsonResponse
    {
        if ($product->saleItems()->exists()) {
            return response()->json([
                'message' => 'No se puede eliminar un producto que ya tiene ventas registradas. Puedes desactivarlo en su lugar.',
            ], Response::HTTP_CONFLICT);
        }

        if ($product->photo_path && Storage::disk('public')->exists($product->photo_path)) {
            Storage::disk('public')->delete($product->photo_path);
        }

        $product->delete();

        return response()->json([
            'message' => 'Producto eliminado correctamente.',
        ]);
    }
}
