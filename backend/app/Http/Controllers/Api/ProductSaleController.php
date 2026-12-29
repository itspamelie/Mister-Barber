<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\InventoryDailyCut;
use App\Models\InventoryMovement;
use App\Models\Product;
use App\Models\ProductSale;
use App\Models\ProductSaleItem;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\Response;

class ProductSaleController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = ProductSale::query()
            ->with(['items', 'seller:id,name,role', 'client:id,name,phone'])
            ->orderByDesc('sold_at')
            ->orderByDesc('id');

        if ($request->filled('date')) {
            $date = Carbon::parse((string) $request->query('date'))->toDateString();
            $query->whereDate('sold_at', $date);
        }

        if ($request->filled('date_from')) {
            $query->whereDate('sold_at', '>=', (string) $request->query('date_from'));
        }

        if ($request->filled('date_to')) {
            $query->whereDate('sold_at', '<=', (string) $request->query('date_to'));
        }

        return response()->json([
            'data' => $query->limit(100)->get(),
        ]);
    }

    /**
     * Todos los barberos, recepcionista y administrador pueden registrar ventas
     * y generar su ticket digital listo para enviar por WhatsApp.
     */
    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'items' => ['required', 'array', 'min:1'],
            'items.*.product_id' => ['required', 'integer', 'exists:products,id'],
            'items.*.quantity' => ['required', 'integer', 'min:1', 'max:999'],
            'payment_method' => ['nullable', Rule::in(ProductSale::PAYMENT_METHODS)],
            'client_id' => ['nullable', 'integer', 'exists:users,id'],
            'customer_name' => ['nullable', 'string', 'max:255'],
            'customer_phone' => ['nullable', 'string', 'max:30'],
            'notes' => ['nullable', 'string', 'max:500'],
        ]);

        /** @var User $seller */
        $seller = $request->user();

        // Consolidar cantidades por product_id si se repitió un producto en el carrito
        $qtyByProduct = [];
        foreach ($validated['items'] as $row) {
            $pid = (int) $row['product_id'];
            $qtyByProduct[$pid] = ($qtyByProduct[$pid] ?? 0) + (int) $row['quantity'];
        }

        $sale = DB::transaction(function () use ($qtyByProduct, $validated, $seller) {
            $products = Product::query()
                ->whereIn('id', array_keys($qtyByProduct))
                ->lockForUpdate()
                ->get()
                ->keyBy('id');

            $totalAmount = 0.0;
            $preparedItems = [];

            foreach ($qtyByProduct as $pid => $qty) {
                /** @var Product|null $product */
                $product = $products->get($pid);
                if (! $product || ! $product->is_active) {
                    throw ValidationException::withMessages([
                        'items' => ['Uno de los productos seleccionados no está disponible.'],
                    ]);
                }

                if ($product->stock < $qty) {
                    throw ValidationException::withMessages([
                        'items' => [
                            sprintf(
                                'Stock insuficiente para "%s" (disponibles: %d, solicitados: %d).',
                                $product->name,
                                $product->stock,
                                $qty
                            ),
                        ],
                    ]);
                }

                $unitPrice = round((float) $product->price, 2);
                $subtotal = round($unitPrice * $qty, 2);
                $totalAmount += $subtotal;

                $preparedItems[] = [
                    'product' => $product,
                    'quantity' => $qty,
                    'unit_price' => $unitPrice,
                    'subtotal' => $subtotal,
                ];
            }

            $soldAt = now();
            $datePrefix = $soldAt->format('Ymd');
            $daySeq = ProductSale::query()->whereDate('sold_at', $soldAt->toDateString())->count() + 1;
            $ticketNumber = sprintf('MB-%s-%04d', $datePrefix, $daySeq);
            while (ProductSale::where('ticket_number', $ticketNumber)->exists()) {
                $daySeq++;
                $ticketNumber = sprintf('MB-%s-%04d', $datePrefix, $daySeq);
            }

            $clientId = $validated['client_id'] ?? null;
            $customerName = isset($validated['customer_name']) && trim((string) $validated['customer_name']) !== ''
                ? trim((string) $validated['customer_name'])
                : null;
            $customerPhone = isset($validated['customer_phone']) && trim((string) $validated['customer_phone']) !== ''
                ? trim((string) $validated['customer_phone'])
                : null;

            if ($clientId) {
                $client = User::find($clientId);
                if ($client) {
                    $customerName = $customerName ?: $client->name;
                    $customerPhone = $customerPhone ?: $client->phone;
                }
            }

            $createdSale = ProductSale::create([
                'ticket_number' => $ticketNumber,
                'client_id' => $clientId,
                'customer_name' => $customerName,
                'customer_phone' => $customerPhone,
                'payment_method' => $validated['payment_method'] ?? ProductSale::PAYMENT_EFECTIVO,
                'total_amount' => round($totalAmount, 2),
                'sold_by' => $seller->id,
                'sold_at' => $soldAt,
                'notes' => isset($validated['notes']) && trim((string) $validated['notes']) !== ''
                    ? trim((string) $validated['notes'])
                    : null,
            ]);

            foreach ($preparedItems as $item) {
                /** @var Product $product */
                $product = $item['product'];
                $before = (int) $product->stock;
                $after = $before - $item['quantity'];

                $product->update(['stock' => $after]);

                ProductSaleItem::create([
                    'product_sale_id' => $createdSale->id,
                    'product_id' => $product->id,
                    'product_name' => $product->name,
                    'quantity' => $item['quantity'],
                    'unit_price' => $item['unit_price'],
                    'subtotal' => $item['subtotal'],
                ]);

                InventoryMovement::create([
                    'product_id' => $product->id,
                    'type' => InventoryMovement::TYPE_VENTA,
                    'quantity_change' => -$item['quantity'],
                    'stock_before' => $before,
                    'stock_after' => $after,
                    'reference_sale_id' => $createdSale->id,
                    'user_id' => $seller->id,
                    'notes' => "Venta ticket {$ticketNumber}",
                ]);
            }

            return $createdSale;
        });

        $sale->load(['items', 'seller:id,name,role', 'client:id,name,phone']);

        return response()->json([
            'message' => 'Venta registrada y ticket digital generado correctamente.',
            'data' => $sale,
        ], Response::HTTP_CREATED);
    }

    public function destroy(Request $request, ProductSale $productSale): JsonResponse
    {
        $productSale->load('items');

        DB::transaction(function () use ($productSale, $request) {
            foreach ($productSale->items as $item) {
                $product = Product::whereKey($item->product_id)->lockForUpdate()->first();
                if ($product) {
                    $before = (int) $product->stock;
                    $after = $before + (int) $item->quantity;
                    $product->update(['stock' => $after]);

                    InventoryMovement::create([
                        'product_id' => $product->id,
                        'type' => InventoryMovement::TYPE_ANULACION,
                        'quantity_change' => (int) $item->quantity,
                        'stock_before' => $before,
                        'stock_after' => $after,
                        'user_id' => $request->user()->id,
                        'notes' => "Anulación de venta ticket {$productSale->ticket_number}",
                    ]);
                }
            }

            $productSale->delete();
        });

        return response()->json([
            'message' => 'Venta anulada e inventario restaurado correctamente.',
        ]);
    }

    public function dailyCut(Request $request): JsonResponse
    {
        $date = $request->filled('date')
            ? Carbon::parse((string) $request->query('date'))->toDateString()
            : now()->toDateString();

        return response()->json([
            'data' => $this->buildDailyCutReport($date),
        ]);
    }

    public function storeDailyCut(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'date' => ['nullable', 'date_format:Y-m-d'],
            'counted_stocks' => ['nullable', 'array'],
            'counted_stocks.*.product_id' => ['required', 'integer', 'exists:products,id'],
            'counted_stocks.*.counted_stock' => ['required', 'integer', 'min:0'],
            'apply_stock_adjustments' => ['nullable', 'boolean'],
            'notes' => ['nullable', 'string', 'max:1000'],
        ]);

        $date = $validated['date'] ?? now()->toDateString();
        $countedMap = [];
        foreach ($validated['counted_stocks'] ?? [] as $row) {
            $countedMap[(int) $row['product_id']] = (int) $row['counted_stock'];
        }
        $applyAdjustments = filter_var($validated['apply_stock_adjustments'] ?? false, FILTER_VALIDATE_BOOLEAN);

        /** @var User $authUser */
        $authUser = $request->user();

        $report = DB::transaction(function () use ($date, $countedMap, $applyAdjustments, $validated, $authUser) {
            $live = $this->buildDailyCutReport($date);
            $snapshot = [];

            foreach ($live['products'] as $row) {
                $pid = (int) $row['product_id'];
                $expected = (int) $row['current_stock'];
                $counted = array_key_exists($pid, $countedMap) ? $countedMap[$pid] : $expected;
                $difference = $counted - $expected;

                if ($applyAdjustments && $difference !== 0 && $date === now()->toDateString()) {
                    $product = Product::whereKey($pid)->lockForUpdate()->first();
                    if ($product) {
                        $before = (int) $product->stock;
                        $product->update(['stock' => $counted]);
                        InventoryMovement::create([
                            'product_id' => $product->id,
                            'type' => InventoryMovement::TYPE_AJUSTE,
                            'quantity_change' => $counted - $before,
                            'stock_before' => $before,
                            'stock_after' => $counted,
                            'user_id' => $authUser->id,
                            'notes' => "Ajuste por corte diario ({$date})",
                        ]);
                    }
                }

                $snapshot[] = array_merge($row, [
                    'expected_stock' => $expected,
                    'counted_stock' => $counted,
                    'difference' => $difference,
                ]);
            }

            InventoryDailyCut::updateOrCreate(
                ['date' => $date],
                [
                    'sales_count' => $live['summary']['sales_count'],
                    'total_units_sold' => $live['summary']['total_units_sold'],
                    'total_revenue' => $live['summary']['total_revenue'],
                    'items_snapshot' => $snapshot,
                    'notes' => isset($validated['notes']) && trim((string) $validated['notes']) !== ''
                        ? trim((string) $validated['notes'])
                        : null,
                    'closed_by' => $authUser->id,
                    'closed_at' => now(),
                ]
            );

            return $this->buildDailyCutReport($date);
        });

        return response()->json([
            'message' => 'Corte diario de inventario guardado correctamente.',
            'data' => $report,
        ], Response::HTTP_CREATED);
    }

    /**
     * @return array<string, mixed>
     */
    private function buildDailyCutReport(string $date): array
    {
        $products = Product::query()->orderBy('name')->get();

        $sales = ProductSale::query()
            ->with(['items', 'seller:id,name,role', 'client:id,name,phone'])
            ->whereDate('sold_at', $date)
            ->orderByDesc('sold_at')
            ->get();

        $movementsDay = InventoryMovement::query()
            ->whereDate('created_at', $date)
            ->get()
            ->groupBy('product_id');

        $soldByProduct = [];
        $revenueByProduct = [];
        $paymentBreakdown = [
            ProductSale::PAYMENT_EFECTIVO => 0.0,
            ProductSale::PAYMENT_TARJETA => 0.0,
            ProductSale::PAYMENT_TRANSFERENCIA => 0.0,
        ];

        $totalUnitsSold = 0;
        $totalRevenue = 0.0;

        foreach ($sales as $sale) {
            $method = $sale->payment_method ?: ProductSale::PAYMENT_EFECTIVO;
            $paymentBreakdown[$method] = ($paymentBreakdown[$method] ?? 0.0) + (float) $sale->total_amount;
            $totalRevenue += (float) $sale->total_amount;

            foreach ($sale->items as $item) {
                $pid = (int) $item->product_id;
                $soldByProduct[$pid] = ($soldByProduct[$pid] ?? 0) + (int) $item->quantity;
                $revenueByProduct[$pid] = ($revenueByProduct[$pid] ?? 0.0) + (float) $item->subtotal;
                $totalUnitsSold += (int) $item->quantity;
            }
        }

        $savedCut = InventoryDailyCut::query()
            ->with('closedByUser:id,name')
            ->whereDate('date', $date)
            ->first();

        $savedSnapshotByProduct = collect($savedCut?->items_snapshot ?? [])->keyBy('product_id');

        $productRows = $products->map(function (Product $product) use ($movementsDay, $soldByProduct, $revenueByProduct, $savedSnapshotByProduct) {
            $dayMovs = $movementsDay->get($product->id, collect());
            $entriesToday = (int) $dayMovs
                ->where('type', InventoryMovement::TYPE_ENTRADA)
                ->sum('quantity_change');
            $adjustmentsToday = (int) $dayMovs
                ->whereIn('type', [InventoryMovement::TYPE_AJUSTE, InventoryMovement::TYPE_ANULACION])
                ->sum('quantity_change');
            $unitsSold = (int) ($soldByProduct[$product->id] ?? 0);
            $revenue = round((float) ($revenueByProduct[$product->id] ?? 0.0), 2);
            $currentStock = (int) $product->stock;

            $firstMov = $dayMovs->sortBy('id')->first();
            $openingStock = $firstMov ? (int) $firstMov->stock_before : $currentStock;

            $savedRow = $savedSnapshotByProduct->get($product->id);

            return [
                'product_id' => $product->id,
                'name' => $product->name,
                'price' => number_format((float) $product->price, 2, '.', ''),
                'photo_url' => $product->photo_url,
                'is_active' => (bool) $product->is_active,
                'min_stock' => (int) $product->min_stock,
                'opening_stock' => $openingStock,
                'entries_today' => $entriesToday,
                'adjustments_today' => $adjustmentsToday,
                'units_sold' => $unitsSold,
                'current_stock' => $currentStock,
                'counted_stock' => $savedRow['counted_stock'] ?? $currentStock,
                'difference' => $savedRow['difference'] ?? 0,
                'revenue' => number_format($revenue, 2, '.', ''),
            ];
        })->values()->all();

        return [
            'date' => $date,
            'summary' => [
                'sales_count' => $sales->count(),
                'total_units_sold' => $totalUnitsSold,
                'total_revenue' => number_format($totalRevenue, 2, '.', ''),
                'efectivo_total' => number_format($paymentBreakdown[ProductSale::PAYMENT_EFECTIVO] ?? 0, 2, '.', ''),
                'tarjeta_total' => number_format($paymentBreakdown[ProductSale::PAYMENT_TARJETA] ?? 0, 2, '.', ''),
                'transferencia_total' => number_format($paymentBreakdown[ProductSale::PAYMENT_TRANSFERENCIA] ?? 0, 2, '.', ''),
                'low_stock_count' => $products->where('is_active', true)->filter(fn (Product $p) => $p->stock <= $p->min_stock)->count(),
            ],
            'products' => $productRows,
            'sales' => $sales,
            'saved_cut' => $savedCut ? [
                'id' => $savedCut->id,
                'date' => $savedCut->date->toDateString(),
                'notes' => $savedCut->notes,
                'closed_by' => $savedCut->closedByUser?->name,
                'closed_at' => $savedCut->closed_at?->toISOString(),
            ] : null,
        ];
    }
}
