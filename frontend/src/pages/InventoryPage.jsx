import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Edit3,
  Image as ImageIcon,
  MessageCircle,
  Minus,
  Package,
  Plus,
  Receipt,
  ShoppingBag,
  ShoppingCart,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { api, extractErrorMessage } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { Modal } from '../components/Modal';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { formatCurrency, getTodayISO } from '../utils/formatters';

const PAYMENT_LABELS = {
  efectivo: 'Efectivo',
  tarjeta: 'Tarjeta',
  transferencia: 'Transferencia',
};

function buildWhatsAppUrlFromText(phone, text) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return null;
  const cleanPhone = digits.length === 10 ? `52${digits}` : digits;
  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`;
}

export function InventoryPage() {
  const { isAdmin } = useAuth();
  const canManageCatalog = isAdmin;

  const [activeTab, setActiveTab] = useState('pos'); // 'pos' | 'sales' | 'cut'
  const [selectedDate, setSelectedDate] = useState(getTodayISO);

  const [products, setProducts] = useState([]);
  const [salesList, setSalesList] = useState([]);
  const [loadingSales, setLoadingSales] = useState(false);
  const [cutReport, setCutReport] = useState(null);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [loadingCut, setLoadingCut] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', message: '' });

  // Carrito de venta rápida
  const [cart, setCart] = useState([]); // [{ product, quantity }]
  const [saleForm, setSaleForm] = useState({
    customer_name: '',
    customer_phone: '',
    payment_method: 'efectivo',
    notes: '',
  });
  const [submittingSale, setSubmittingSale] = useState(false);

  // Ticket digital modal
  const [ticketSale, setTicketSale] = useState(null);
  const [ticketPhone, setTicketPhone] = useState('');
  const [copiedTicket, setCopiedTicket] = useState(false);

  // Modal crear/editar producto
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [productForm, setProductForm] = useState({
    name: '',
    description: '',
    price: '',
    stock: '0',
    min_stock: '3',
    is_active: true,
    stock_note: '',
  });
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState(null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [productError, setProductError] = useState('');
  const [savingProduct, setSavingProduct] = useState(false);

  // Modal ajuste rápido de stock
  const [stockModalProduct, setStockModalProduct] = useState(null);
  const [stockForm, setStockForm] = useState({ type: 'entrada', quantity: '1', notes: '' });
  const [savingStock, setSavingStock] = useState(false);

  // Corte diario: conteo físico por producto
  const [countedMap, setCountedMap] = useState({});
  const [cutNotes, setCutNotes] = useState('');
  const [applyCutAdjustments, setApplyCutAdjustments] = useState(false);
  const [savingCut, setSavingCut] = useState(false);

  // Confirmaciones de eliminación
  const [deleteProductTarget, setDeleteProductTarget] = useState(null);
  const [deleteSaleTarget, setDeleteSaleTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadProducts = useCallback(async (fresh = false) => {
    setLoadingProducts(true);
    try {
      const res = await api.get('/products', null, { fresh });
      setProducts(res.data || []);
    } catch (err) {
      setFeedback({ type: 'error', message: extractErrorMessage(err) });
    } finally {
      setLoadingProducts(false);
    }
  }, []);

  const loadSales = useCallback(async (targetDate, fresh = false) => {
    setLoadingSales(true);
    try {
      const res = await api.get('/product-sales', { date: targetDate }, { fresh });
      setSalesList(res.data || []);
    } catch (err) {
      setFeedback({ type: 'error', message: extractErrorMessage(err) });
    } finally {
      setLoadingSales(false);
    }
  }, []);

  const loadDailyCut = useCallback(async (targetDate, fresh = false) => {
    if (!isAdmin) return;
    setLoadingCut(true);
    try {
      const res = await api.get('/inventory/daily-cut', { date: targetDate }, { fresh });
      const data = res.data || null;
      setCutReport(data);
      if (data?.products) {
        const nextMap = {};
        data.products.forEach((row) => {
          nextMap[row.product_id] = String(row.counted_stock ?? row.current_stock ?? 0);
        });
        setCountedMap(nextMap);
      }
      setCutNotes(data?.saved_cut?.notes || '');
    } catch (err) {
      setFeedback({ type: 'error', message: extractErrorMessage(err) });
    } finally {
      setLoadingCut(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  useEffect(() => {
    if (activeTab === 'sales') {
      loadSales(selectedDate);
    } else if (activeTab === 'cut' && isAdmin) {
      loadDailyCut(selectedDate);
    }
  }, [activeTab, selectedDate, isAdmin, loadSales, loadDailyCut]);

  useEffect(() => {
    if (!photoFile) {
      setPhotoPreview(null);
      return;
    }
    const url = URL.createObjectURL(photoFile);
    setPhotoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photoFile]);

  // === Carrito ===
  const addToCart = (product) => {
    if (product.stock <= 0) return;
    setCart((prev) => {
      const existing = prev.find((i) => i.product.id === product.id);
      if (existing) {
        if (existing.quantity >= product.stock) return prev;
        return prev.map((i) =>
          i.product.id === product.id ? { ...i, quantity: i.quantity + 1 } : i
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
  };

  const updateCartQty = (productId, delta) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.product.id !== productId) return item;
          const next = Math.min(item.product.stock, item.quantity + delta);
          return { ...item, quantity: next };
        })
        .filter((item) => item.quantity > 0)
    );
  };

  const cartTotal = useMemo(
    () => cart.reduce((acc, item) => acc + Number(item.product.price || 0) * item.quantity, 0),
    [cart]
  );

  const handleCheckout = async (e) => {
    e.preventDefault();
    if (cart.length === 0) return;
    setSubmittingSale(true);
    setFeedback({ type: '', message: '' });

    try {
      const res = await api.post('/product-sales', {
        items: cart.map((item) => ({
          product_id: item.product.id,
          quantity: item.quantity,
        })),
        payment_method: saleForm.payment_method,
        customer_name: saleForm.customer_name.trim() || null,
        customer_phone: saleForm.customer_phone.trim() || null,
        notes: saleForm.notes.trim() || null,
      });

      const createdSale = res.data;
      // Actualización inmediata del stock en pantalla y recarga fresca desde el servidor
      const soldQtyByProduct = new Map(cart.map((item) => [item.product.id, item.quantity]));
      setProducts((prev) =>
        prev.map((p) => {
          const soldQty = soldQtyByProduct.get(p.id) || 0;
          if (!soldQty) return p;
          const nextStock = Math.max(0, Number(p.stock) - soldQty);
          return { ...p, stock: nextStock, is_low_stock: nextStock <= Number(p.min_stock ?? 3) };
        })
      );
      setCart([]);
      setSaleForm({ customer_name: '', customer_phone: '', payment_method: 'efectivo', notes: '' });
      setFeedback({
        type: 'success',
        message: `Venta ${createdSale.ticket_number} registrada e inventario descontado.`,
      });
      openTicketModal(createdSale);
      loadProducts(true);
      if (activeTab === 'sales') {
        loadSales(selectedDate, true);
      }
      if (isAdmin && cutReport) {
        loadDailyCut(selectedDate, true);
      }
    } catch (err) {
      setFeedback({ type: 'error', message: extractErrorMessage(err, 'No se pudo registrar la venta.') });
    } finally {
      setSubmittingSale(false);
    }
  };

  const openTicketModal = (sale) => {
    setTicketSale(sale);
    setTicketPhone(sale.display_customer_phone || sale.customer_phone || '');
    setCopiedTicket(false);
  };

  const handleCopyTicket = async () => {
    if (!ticketSale?.whatsapp_ticket_text) return;
    try {
      await navigator.clipboard.writeText(ticketSale.whatsapp_ticket_text);
      setCopiedTicket(true);
      setTimeout(() => setCopiedTicket(false), 2000);
    } catch {
      // ignore
    }
  };

  // === CRUD Productos ===
  const openCreateProduct = () => {
    setEditingProduct(null);
    setProductForm({
      name: '',
      description: '',
      price: '',
      stock: '10',
      min_stock: '3',
      is_active: true,
      stock_note: '',
    });
    setPhotoFile(null);
    setRemovePhoto(false);
    setProductError('');
    setProductModalOpen(true);
  };

  const openEditProduct = (product) => {
    setEditingProduct(product);
    setProductForm({
      name: product.name || '',
      description: product.description || '',
      price: String(product.price ?? ''),
      stock: String(product.stock ?? 0),
      min_stock: String(product.min_stock ?? 3),
      is_active: Boolean(product.is_active),
      stock_note: '',
    });
    setPhotoFile(null);
    setRemovePhoto(false);
    setProductError('');
    setProductModalOpen(true);
  };

  const handleSaveProduct = async (e) => {
    e.preventDefault();
    setProductError('');
    setSavingProduct(true);

    try {
      const fd = new FormData();
      fd.append('name', productForm.name.trim());
      fd.append('description', productForm.description.trim());
      fd.append('price', String(Number(productForm.price)));
      fd.append('stock', String(Number(productForm.stock)));
      fd.append('min_stock', String(Number(productForm.min_stock || 0)));
      fd.append('is_active', productForm.is_active ? '1' : '0');
      if (productForm.stock_note.trim()) {
        fd.append('stock_note', productForm.stock_note.trim());
      }
      if (photoFile) {
        fd.append('photo', photoFile);
      } else if (editingProduct && removePhoto) {
        fd.append('remove_photo', '1');
      }

      if (editingProduct) {
        fd.append('_method', 'PATCH');
        await api.postForm(`/products/${editingProduct.id}`, fd);
        setFeedback({ type: 'success', message: 'Producto actualizado correctamente.' });
      } else {
        await api.postForm('/products', fd);
        setFeedback({ type: 'success', message: 'Producto creado correctamente.' });
      }

      setProductModalOpen(false);
      loadProducts();
      if (cutReport) loadDailyCut(selectedDate);
    } catch (err) {
      setProductError(extractErrorMessage(err, 'No se pudo guardar el producto.'));
    } finally {
      setSavingProduct(false);
    }
  };

  const handleAdjustStock = async (e) => {
    e.preventDefault();
    if (!stockModalProduct) return;
    setSavingStock(true);
    try {
      await api.post(`/products/${stockModalProduct.id}/adjust-stock`, {
        type: stockForm.type,
        quantity: Number(stockForm.quantity),
        notes: stockForm.notes.trim() || null,
      });
      setStockModalProduct(null);
      setFeedback({ type: 'success', message: `Inventario de "${stockModalProduct.name}" actualizado.` });
      loadProducts();
      if (cutReport) loadDailyCut(selectedDate);
    } catch (err) {
      setFeedback({ type: 'error', message: extractErrorMessage(err) });
    } finally {
      setSavingStock(false);
    }
  };

  const confirmDeleteProduct = async () => {
    if (!deleteProductTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/products/${deleteProductTarget.id}`);
      setFeedback({ type: 'success', message: `Producto "${deleteProductTarget.name}" eliminado.` });
      setDeleteProductTarget(null);
      loadProducts();
    } catch (err) {
      setDeleteProductTarget(null);
      setFeedback({ type: 'error', message: extractErrorMessage(err) });
    } finally {
      setDeleting(false);
    }
  };

  const confirmDeleteSale = async () => {
    if (!deleteSaleTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/product-sales/${deleteSaleTarget.id}`);
      setFeedback({
        type: 'success',
        message: `Venta ${deleteSaleTarget.ticket_number} anulada e inventario restaurado.`,
      });
      setDeleteSaleTarget(null);
      loadProducts(true);
      loadSales(selectedDate, true);
      if (isAdmin && cutReport) {
        loadDailyCut(selectedDate, true);
      }
    } catch (err) {
      setDeleteSaleTarget(null);
      setFeedback({ type: 'error', message: extractErrorMessage(err) });
    } finally {
      setDeleting(false);
    }
  };

  const handleSaveDailyCut = async (e) => {
    e.preventDefault();
    if (!cutReport?.products) return;
    setSavingCut(true);
    setFeedback({ type: '', message: '' });

    try {
      const countedStocks = cutReport.products.map((row) => ({
        product_id: row.product_id,
        counted_stock: Math.max(0, Number(countedMap[row.product_id] ?? row.current_stock ?? 0)),
      }));

      const res = await api.post('/inventory/daily-cut', {
        date: selectedDate,
        counted_stocks: countedStocks,
        apply_stock_adjustments: applyCutAdjustments,
        notes: cutNotes.trim() || null,
      });

      setCutReport(res.data);
      setApplyCutAdjustments(false);
      setFeedback({ type: 'success', message: `Corte diario del ${selectedDate} guardado correctamente.` });
      loadProducts();
    } catch (err) {
      setFeedback({ type: 'error', message: extractErrorMessage(err, 'No se pudo guardar el corte diario.') });
    } finally {
      setSavingCut(false);
    }
  };

  const activeTicketWhatsappUrl = ticketSale
    ? buildWhatsAppUrlFromText(ticketPhone, ticketSale.whatsapp_ticket_text)
    : null;

  const lowStockProducts = useMemo(
    () => products.filter((p) => p.is_active && p.is_low_stock),
    [products]
  );

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold text-obsidian">
            {isAdmin ? 'Inventario y Ventas' : 'Venta de Productos'}
          </h1>
          <p className="text-xs text-muted">
            {isAdmin
              ? 'Catálogo de productos, ventas rápidas con ticket digital por WhatsApp y corte diario de existencias.'
              : 'Registra ventas de productos y genera el ticket digital para enviar al cliente por WhatsApp.'}
          </p>
        </div>
        {canManageCatalog && (
          <button type="button" onClick={openCreateProduct} className="btn-gold">
            <Plus className="h-4 w-4" />
            Nuevo producto
          </button>
        )}
      </div>

      {/* Feedback */}
      {feedback.message && (
        <div
          className={`flex items-center justify-between rounded-xl border px-4 py-2.5 text-sm ${
            feedback.type === 'error'
              ? 'border-red-200 bg-red-50 text-red-700'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800'
          }`}
        >
          <span>{feedback.message}</span>
          <button
            type="button"
            onClick={() => setFeedback({ type: '', message: '' })}
            className="text-xs font-semibold underline"
          >
            Cerrar
          </button>
        </div>
      )}

      {/* Low stock alert */}
      {lowStockProducts.length > 0 && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-2.5 text-xs text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <p>
            <strong>Stock bajo:</strong>{' '}
            {lowStockProducts.map((p) => `${p.name} (${p.stock} disp.)`).join(' · ')}
          </p>
        </div>
      )}

      {/* Navigation Tabs + Date selector */}
      <div className="flex flex-col gap-3 border-b border-sand pb-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'pos', label: 'Productos y Venta', icon: ShoppingBag },
            { id: 'sales', label: 'Ventas del Día', icon: Receipt },
            ...(isAdmin ? [{ id: 'cut', label: 'Corte Diario', icon: ClipboardCheck }] : []),
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                  active
                    ? 'bg-obsidian text-gold shadow-sm'
                    : 'border border-sand bg-white text-muted hover:text-obsidian'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {(activeTab === 'sales' || activeTab === 'cut') && (
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-muted">Fecha:</span>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
              className="input-field w-auto py-1.5 text-xs"
            />
            <button
              type="button"
              onClick={() => setSelectedDate(getTodayISO())}
              className="btn-secondary py-1.5 text-xs"
            >
              Hoy
            </button>
          </div>
        )}
      </div>

      {/* ==================== TAB 1: PRODUCTOS Y VENTA RÁPIDA ==================== */}
      {activeTab === 'pos' && (
        <div className="grid items-start gap-6 lg:grid-cols-12">
          {/* Product Cards */}
          <div className="lg:col-span-8">
            {loadingProducts && products.length === 0 ? (
              <div className="card p-10 text-center text-sm text-muted">Cargando productos...</div>
            ) : products.length === 0 ? (
              <div className="card p-10 text-center">
                <Package className="mx-auto h-9 w-9 text-gold-soft" />
                <p className="mt-2 text-sm font-semibold text-obsidian">Sin productos registrados</p>
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {products.map((product) => {
                  const inCart = cart.find((i) => i.product.id === product.id);
                  const outOfStock = product.stock <= 0;

                  return (
                    <div
                      key={product.id}
                      className={`card flex flex-col justify-between overflow-hidden ${
                        !product.is_active ? 'opacity-60' : ''
                      }`}
                    >
                      <div>
                        <div className="relative h-40 w-full overflow-hidden bg-obsidian">
                          {product.photo_url ? (
                            <img
                              src={product.photo_url}
                              alt={product.name}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-obsidian to-charcoal text-gold/70">
                              <Package className="h-10 w-10" />
                              <span className="mt-1.5 text-[10px] font-semibold uppercase tracking-widest text-white/50">
                                Mister Barber
                              </span>
                            </div>
                          )}

                          <span
                            className={`absolute right-2.5 top-2.5 rounded-full border px-2.5 py-0.5 text-[10px] font-bold shadow-sm ${
                              outOfStock
                                ? 'border-red-300 bg-red-600 text-white'
                                : product.is_low_stock
                                  ? 'border-amber-300 bg-amber-100 text-amber-900'
                                  : 'border-emerald-200 bg-white/95 text-emerald-800'
                            }`}
                          >
                            {outOfStock ? 'Agotado' : `${product.stock} en stock`}
                          </span>
                        </div>

                        <div className="p-4">
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="font-semibold text-obsidian">{product.name}</h3>
                            <span className="shrink-0 font-display text-base font-bold text-gold-dark">
                              {formatCurrency(product.price)}
                            </span>
                          </div>
                          {product.description && (
                            <p className="mt-1 line-clamp-2 text-xs text-muted">
                              {product.description}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="space-y-2 border-t border-sand bg-ivory/50 p-3">
                        <button
                          type="button"
                          disabled={outOfStock || !product.is_active}
                          onClick={() => addToCart(product)}
                          className="btn-gold w-full justify-center py-2 text-xs disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <ShoppingCart className="h-3.5 w-3.5" />
                          {inCart
                            ? `En carrito (${inCart.quantity}) · Agregar +1`
                            : 'Agregar a la venta'}
                        </button>

                        {canManageCatalog && (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setStockModalProduct(product);
                                setStockForm({ type: 'entrada', quantity: '5', notes: '' });
                              }}
                              className="btn-secondary flex-1 justify-center py-1.5 text-[11px]"
                            >
                              +/- Stock
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditProduct(product)}
                              className="btn-secondary px-2.5 py-1.5 text-[11px]"
                              title="Editar producto e imagen"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            {isAdmin && (
                              <button
                                type="button"
                                onClick={() => setDeleteProductTarget(product)}
                                className="btn-danger px-2.5 py-1.5 text-[11px]"
                                title="Eliminar producto"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Mobile quick jump bar to Cart when items added */}
          {cart.length > 0 && (
            <div className="fixed inset-x-3 bottom-3 z-30 lg:hidden">
              <button
                type="button"
                onClick={() =>
                  document.getElementById('pos-checkout-panel')?.scrollIntoView({ behavior: 'smooth' })
                }
                className="flex w-full items-center justify-between rounded-xl border border-gold bg-obsidian px-4 py-3 text-xs font-semibold text-white shadow-2xl"
              >
                <span className="inline-flex items-center gap-2">
                  <ShoppingCart className="h-4 w-4 text-gold" />
                  {cart.reduce((a, i) => a + i.quantity, 0)} producto(s) en carrito
                </span>
                <span className="text-gold">{formatCurrency(cartTotal)} · Cobrar ↓</span>
              </button>
            </div>
          )}

          {/* Sticky POS / Cart Panel */}
          <div id="pos-checkout-panel" className="card p-5 lg:sticky lg:top-20 lg:col-span-4">
            <div className="flex items-center justify-between border-b border-sand pb-3">
              <div className="flex items-center gap-2">
                <Receipt className="h-4 w-4 text-gold-dark" />
                <h2 className="text-sm font-semibold text-obsidian">Registrar Venta</h2>
              </div>
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCart([])}
                  className="text-[11px] font-medium text-red-600 hover:underline"
                >
                  Vaciar
                </button>
              )}
            </div>

            {cart.length === 0 ? (
              <div className="py-10 text-center">
                <ShoppingBag className="mx-auto h-8 w-8 text-gold-soft" />
                <p className="mt-2 text-xs font-medium text-obsidian">Carrito vacío</p>
                <p className="mt-0.5 text-[11px] text-muted">
                  Selecciona productos para registrar una venta y generar el ticket digital.
                </p>
              </div>
            ) : (
              <form onSubmit={handleCheckout} className="mt-4 space-y-4">
                <div className="max-h-56 divide-y divide-sand overflow-y-auto rounded-lg border border-sand">
                  {cart.map((item) => (
                    <div
                      key={item.product.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-obsidian">{item.product.name}</p>
                        <p className="text-[11px] text-muted">
                          {formatCurrency(item.product.price)} c/u
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => updateCartQty(item.product.id, -1)}
                          className="flex h-6 w-6 items-center justify-center rounded border border-sand bg-white text-obsidian hover:bg-cream"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="w-6 text-center font-bold text-obsidian">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateCartQty(item.product.id, 1)}
                          disabled={item.quantity >= item.product.stock}
                          className="flex h-6 w-6 items-center justify-center rounded border border-sand bg-white text-obsidian hover:bg-cream disabled:opacity-40"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-between rounded-lg bg-obsidian px-3.5 py-2.5 text-white">
                  <span className="text-xs font-medium uppercase tracking-wider text-gold">
                    Total a cobrar
                  </span>
                  <span className="font-display text-lg font-bold">
                    {formatCurrency(cartTotal)}
                  </span>
                </div>

                <div className="space-y-3 text-xs">
                  <div>
                    <label className="mb-1 block font-semibold text-muted">Método de pago</label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {Object.entries(PAYMENT_LABELS).map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setSaleForm((p) => ({ ...p, payment_method: key }))}
                          className={`rounded-lg border py-1.5 text-[11px] font-semibold transition ${
                            saleForm.payment_method === key
                              ? 'border-obsidian bg-obsidian text-gold'
                              : 'border-sand bg-white text-obsidian hover:bg-cream'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block font-semibold text-muted">
                      Nombre del cliente (opcional)
                    </label>
                    <input
                      type="text"
                      value={saleForm.customer_name}
                      onChange={(e) => setSaleForm((p) => ({ ...p, customer_name: e.target.value }))}
                      placeholder="Ej. Carlos Ramírez"
                      className="input-field py-1.5 text-xs"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block font-semibold text-muted">
                      WhatsApp del cliente (para enviar ticket)
                    </label>
                    <input
                      type="text"
                      value={saleForm.customer_phone}
                      onChange={(e) =>
                        setSaleForm((p) => ({ ...p, customer_phone: e.target.value }))
                      }
                      placeholder="Ej. 6361234567"
                      className="input-field py-1.5 text-xs"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submittingSale}
                  className="btn-gold w-full justify-center py-2.5"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {submittingSale ? 'Registrando...' : 'Cobrar y generar ticket'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 2: VENTAS DEL DÍA ==================== */}
      {activeTab === 'sales' && (
        <div className="space-y-4">
          {loadingSales && salesList.length === 0 ? (
            <div className="card p-10 text-center text-sm text-muted">Cargando ventas...</div>
          ) : salesList.length === 0 ? (
            <div className="card p-10 text-center">
              <Receipt className="mx-auto h-9 w-9 text-gold-soft" />
              <p className="mt-2 text-sm font-semibold text-obsidian">
                Sin ventas registradas el {selectedDate}
              </p>
            </div>
          ) : (
            <div className="card overflow-hidden">
              <div className="divide-y divide-sand">
                {salesList.map((sale) => (
                  <div
                    key={sale.id}
                    className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded bg-obsidian px-2 py-0.5 font-mono text-[11px] font-bold text-gold">
                          {sale.ticket_number}
                        </span>
                        <span className="text-xs font-semibold text-obsidian">
                          {sale.display_customer_name}
                        </span>
                        <span className="rounded-full border border-sand bg-ivory px-2 py-0.5 text-[10px] font-medium text-muted">
                          {PAYMENT_LABELS[sale.payment_method] || sale.payment_method}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-muted">
                        {(sale.items || [])
                          .map((i) => `${i.quantity}x ${i.product_name}`)
                          .join(' · ')}{' '}
                        · Vendió: <strong className="text-obsidian">{sale.seller?.name}</strong>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-base font-bold text-emerald-800">
                        {formatCurrency(sale.total_amount)}
                      </span>
                      <button
                        type="button"
                        onClick={() => openTicketModal(sale)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        Ticket / WA
                      </button>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => setDeleteSaleTarget(sale)}
                          className="btn-danger px-2.5 py-1.5 text-xs"
                          title="Anular venta y devolver stock"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 3: CORTE DIARIO DE INVENTARIO (SOLO ADMIN) ==================== */}
      {isAdmin && activeTab === 'cut' && (
        <div className="space-y-5">
          {loadingCut && !cutReport ? (
            <div className="card p-10 text-center text-sm text-muted">Cargando corte diario...</div>
          ) : cutReport ? (
            <>
              {/* KPIs */}
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="card bg-obsidian p-4 text-ivory">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-gold">
                    Ventas del Día
                  </p>
                  <p className="mt-1.5 font-display text-2xl font-bold">
                    {formatCurrency(cutReport.summary.total_revenue)}
                  </p>
                  <p className="mt-0.5 text-xs text-ivory/75">
                    {cutReport.summary.sales_count} tickets · {cutReport.summary.total_units_sold}{' '}
                    unidades vendidas
                  </p>
                </div>

                <div className="card border-emerald-200 p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
                    Efectivo
                  </p>
                  <p className="mt-1.5 font-display text-2xl font-bold text-emerald-800">
                    {formatCurrency(cutReport.summary.efectivo_total)}
                  </p>
                  <p className="mt-0.5 text-xs text-muted">En caja física</p>
                </div>

                <div className="card p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                    Tarjeta / Transferencia
                  </p>
                  <p className="mt-1.5 font-display text-2xl font-bold text-obsidian">
                    {formatCurrency(
                      Number(cutReport.summary.tarjeta_total || 0) +
                        Number(cutReport.summary.transferencia_total || 0)
                    )}
                  </p>
                  <p className="mt-0.5 text-xs text-muted">
                    Tarj: {formatCurrency(cutReport.summary.tarjeta_total)} · Transf:{' '}
                    {formatCurrency(cutReport.summary.transferencia_total)}
                  </p>
                </div>

                <div className="card border-amber-200 p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-800">
                    Estado del Corte
                  </p>
                  <p className="mt-1.5 font-display text-lg font-bold text-obsidian">
                    {cutReport.saved_cut ? 'Corte guardado' : 'Pendiente de cierre'}
                  </p>
                  <p className="mt-0.5 text-xs text-muted">
                    {cutReport.saved_cut
                      ? `Por ${cutReport.saved_cut.closed_by}`
                      : 'Revisa el conteo físico y guarda'}
                  </p>
                </div>
              </div>

              {/* Reconciliation Table */}
              <form onSubmit={handleSaveDailyCut} className="card overflow-hidden">
                <div className="border-b border-sand bg-ivory/70 px-4 py-3">
                  <h2 className="text-sm font-semibold text-obsidian">
                    Revisión de Inventario y Ventas ({selectedDate})
                  </h2>
                  <p className="text-xs text-muted">
                    Verifica las unidades vendidas hoy y captura el conteo físico en estante para
                    detectar diferencias.
                  </p>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-sand bg-ivory/50 text-[10px] uppercase tracking-wider text-muted">
                      <tr>
                        <th className="px-4 py-2.5">Producto</th>
                        <th className="px-3 py-2.5 text-center">Inicial</th>
                        <th className="px-3 py-2.5 text-center">Entradas</th>
                        <th className="px-3 py-2.5 text-center">Vendidos hoy</th>
                        <th className="px-3 py-2.5 text-center">Stock sistema</th>
                        <th className="px-3 py-2.5 text-center">Conteo físico</th>
                        <th className="px-3 py-2.5 text-center">Diferencia</th>
                        <th className="px-4 py-2.5 text-right">Ingresos hoy</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-sand">
                      {(cutReport.products || []).map((row) => {
                        const counted = Number(countedMap[row.product_id] ?? row.current_stock);
                        const diff = counted - Number(row.current_stock);
                        return (
                          <tr key={row.product_id} className="hover:bg-ivory/40">
                            <td className="px-4 py-2.5 font-semibold text-obsidian">
                              {row.name}
                              <span className="ml-1.5 text-[11px] font-normal text-muted">
                                ({formatCurrency(row.price)})
                              </span>
                            </td>
                            <td className="px-3 py-2.5 text-center text-muted">
                              {row.opening_stock}
                            </td>
                            <td className="px-3 py-2.5 text-center font-medium text-emerald-700">
                              {row.entries_today > 0 ? `+${row.entries_today}` : '0'}
                            </td>
                            <td className="px-3 py-2.5 text-center font-bold text-obsidian">
                              {row.units_sold}
                            </td>
                            <td className="px-3 py-2.5 text-center font-semibold text-obsidian">
                              {row.current_stock}
                            </td>
                            <td className="px-3 py-2.5 text-center">
                              <input
                                type="number"
                                min="0"
                                value={countedMap[row.product_id] ?? row.current_stock}
                                onChange={(e) =>
                                  setCountedMap((prev) => ({
                                    ...prev,
                                    [row.product_id]: e.target.value,
                                  }))
                                }
                                className="w-20 rounded border border-sand bg-white px-2 py-1 text-center text-xs font-semibold text-obsidian focus:border-gold-dark focus:outline-none"
                              />
                            </td>
                            <td className="px-3 py-2.5 text-center">
                              <span
                                className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                  diff === 0
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : diff < 0
                                      ? 'bg-red-50 text-red-700'
                                      : 'bg-amber-50 text-amber-800'
                                }`}
                              >
                                {diff === 0 ? 'OK (0)' : diff > 0 ? `+${diff}` : diff}
                              </span>
                            </td>
                            <td className="px-4 py-2.5 text-right font-bold text-gold-dark">
                              {formatCurrency(row.revenue)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="space-y-3 border-t border-sand bg-ivory/40 p-4">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-muted">
                      Observaciones del corte diario
                    </label>
                    <textarea
                      rows={2}
                      value={cutNotes}
                      onChange={(e) => setCutNotes(e.target.value)}
                      placeholder="Ej. Todo cuadró correctamente en estante y caja..."
                      className="input-field bg-white text-xs"
                    />
                  </div>

                  {selectedDate === getTodayISO() && canManageCatalog && (
                    <label className="flex items-center gap-2 text-xs font-medium text-obsidian">
                      <input
                        type="checkbox"
                        checked={applyCutAdjustments}
                        onChange={(e) => setApplyCutAdjustments(e.target.checked)}
                        className="h-4 w-4 accent-obsidian"
                      />
                      Actualizar automáticamente el stock del sistema según el conteo físico
                    </label>
                  )}

                  <div className="flex justify-end">
                    <button type="submit" disabled={savingCut} className="btn-gold">
                      <ClipboardCheck className="h-4 w-4" />
                      {savingCut ? 'Guardando corte...' : 'Guardar Corte Diario'}
                    </button>
                  </div>
                </div>
              </form>
            </>
          ) : null}
        </div>
      )}

      {/* ==================== MODAL: TICKET DIGITAL & WHATSAPP ==================== */}
      <Modal
        open={Boolean(ticketSale)}
        onClose={() => setTicketSale(null)}
        title="Ticket Digital de Compra"
        subtitle={ticketSale ? `Folio ${ticketSale.ticket_number}` : ''}
        maxWidth="max-w-md"
      >
        {ticketSale && (
          <div className="space-y-4">
            {/* Thermal receipt visual */}
            <div className="rounded-xl border border-dashed border-obsidian/30 bg-ivory p-5 font-mono text-xs text-obsidian">
              <div className="text-center">
                <img
                  src="/logo.jpg"
                  alt="Mister Barber"
                  className="mx-auto h-14 w-14 rounded-lg border border-gold/60 object-cover"
                />
                <p className="mt-2 font-sans text-sm font-bold uppercase tracking-widest text-obsidian">
                  Mister Barber
                </p>
                <p className="text-[10px] text-muted">Plaza Nogales · Nuevo Casas Grandes</p>
              </div>

              <div className="my-3 border-t border-dashed border-obsidian/25 pt-2.5 text-[11px]">
                <div className="flex justify-between">
                  <span className="text-muted">Folio:</span>
                  <strong>{ticketSale.ticket_number}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted">Fecha:</span>
                  <span>
                    {new Date(ticketSale.sold_at).toLocaleString('es-MX', {
                      dateStyle: 'short',
                      timeStyle: 'short',
                    })}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted">Cliente:</span>
                  <span>{ticketSale.display_customer_name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted">Atendió:</span>
                  <span>{ticketSale.seller?.name}</span>
                </div>
              </div>

              <div className="space-y-1.5 border-t border-dashed border-obsidian/25 py-2.5">
                {(ticketSale.items || []).map((item) => (
                  <div key={item.id} className="flex justify-between gap-2">
                    <span>
                      {item.quantity}x {item.product_name}
                    </span>
                    <span className="font-semibold">{formatCurrency(item.subtotal)}</span>
                  </div>
                ))}
              </div>

              <div className="border-t border-dashed border-obsidian/25 pt-2.5">
                <div className="flex justify-between text-sm font-bold">
                  <span>TOTAL</span>
                  <span>{formatCurrency(ticketSale.total_amount)}</span>
                </div>
                <div className="mt-1 flex justify-between text-[11px] text-muted">
                  <span>Método de pago:</span>
                  <span>{PAYMENT_LABELS[ticketSale.payment_method] || ticketSale.payment_method}</span>
                </div>
              </div>

              <p className="mt-3 text-center font-sans text-[11px] text-muted">
                ¡Gracias por tu compra en Mister Barber!
              </p>
            </div>

            {/* Enviar por WhatsApp */}
            <div className="space-y-2.5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-muted">
                  WhatsApp del cliente para enviar el ticket
                </label>
                <input
                  type="text"
                  value={ticketPhone}
                  onChange={(e) => setTicketPhone(e.target.value)}
                  placeholder="Ej. 6361234567"
                  className="input-field text-xs"
                />
              </div>

              <div className="flex flex-col gap-2 sm:flex-row">
                {activeTicketWhatsappUrl ? (
                  <a
                    href={activeTicketWhatsappUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-emerald-700"
                  >
                    <MessageCircle className="h-4 w-4" />
                    Enviar ticket por WhatsApp
                  </a>
                ) : (
                  <button
                    type="button"
                    disabled
                    className="inline-flex flex-1 cursor-not-allowed items-center justify-center gap-2 rounded-lg bg-emerald-600/40 px-4 py-2.5 text-xs font-semibold text-white"
                  >
                    <MessageCircle className="h-4 w-4" />
                    Ingresa teléfono para WhatsApp
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleCopyTicket}
                  className="btn-secondary justify-center text-xs"
                >
                  {copiedTicket ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
                  {copiedTicket ? 'Copiado' : 'Copiar'}
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* ==================== MODAL: CREAR / EDITAR PRODUCTO ==================== */}
      <Modal
        open={productModalOpen}
        onClose={() => setProductModalOpen(false)}
        title={editingProduct ? 'Editar Producto' : 'Nuevo Producto'}
        subtitle="Configura nombre, precio, existencias e imagen visible en el sitio público."
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSaveProduct} className="space-y-4">
          {productError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
              {productError}
            </div>
          )}

          {/* Foto del producto */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">
              Imagen del producto
            </label>
            <div className="flex items-center gap-3">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-sand bg-obsidian">
                {photoPreview || (!removePhoto && editingProduct?.photo_url) ? (
                  <img
                    src={photoPreview || editingProduct?.photo_url}
                    alt="Vista previa"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <ImageIcon className="h-6 w-6 text-gold/70" />
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <label className="btn-secondary cursor-pointer py-1.5 text-xs">
                  <Upload className="h-3.5 w-3.5" />
                  Subir foto
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0] || null;
                      setPhotoFile(file);
                      if (file) setRemovePhoto(false);
                    }}
                  />
                </label>
                {(photoFile || (!removePhoto && editingProduct?.photo_url)) && (
                  <button
                    type="button"
                    onClick={() => {
                      setPhotoFile(null);
                      setRemovePhoto(true);
                    }}
                    className="btn-danger py-1.5 text-xs"
                  >
                    <X className="h-3.5 w-3.5" />
                    Quitar
                  </button>
                )}
              </div>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-muted">
              Nombre *
            </label>
            <input
              type="text"
              required
              value={productForm.name}
              onChange={(e) => setProductForm((p) => ({ ...p, name: e.target.value }))}
              placeholder="Ej. Gel fijador"
              className="input-field"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-muted">
              Descripción (opcional)
            </label>
            <textarea
              rows={2}
              value={productForm.description}
              onChange={(e) => setProductForm((p) => ({ ...p, description: e.target.value }))}
              placeholder="Breve descripción para el sitio público..."
              className="input-field text-xs"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-muted">
                Precio *
              </label>
              <input
                type="number"
                required
                min="0"
                step="0.01"
                value={productForm.price}
                onChange={(e) => setProductForm((p) => ({ ...p, price: e.target.value }))}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-muted">
                Stock *
              </label>
              <input
                type="number"
                required
                min="0"
                value={productForm.stock}
                onChange={(e) => setProductForm((p) => ({ ...p, stock: e.target.value }))}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-muted">
                Stock mín.
              </label>
              <input
                type="number"
                min="0"
                value={productForm.min_stock}
                onChange={(e) => setProductForm((p) => ({ ...p, min_stock: e.target.value }))}
                className="input-field"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-obsidian">
            <input
              type="checkbox"
              checked={productForm.is_active}
              onChange={(e) => setProductForm((p) => ({ ...p, is_active: e.target.checked }))}
              className="h-4 w-4 accent-obsidian"
            />
            Visible y activo para venta y página principal
          </label>

          <div className="flex justify-end gap-2 border-t border-sand pt-4">
            <button
              type="button"
              onClick={() => setProductModalOpen(false)}
              className="btn-secondary"
            >
              Cancelar
            </button>
            <button type="submit" disabled={savingProduct} className="btn-gold">
              {savingProduct ? 'Guardando...' : editingProduct ? 'Actualizar' : 'Crear producto'}
            </button>
          </div>
        </form>
      </Modal>

      {/* ==================== MODAL: AJUSTAR STOCK ==================== */}
      <Modal
        open={Boolean(stockModalProduct)}
        onClose={() => setStockModalProduct(null)}
        title={`Inventario — ${stockModalProduct?.name || ''}`}
        subtitle={`Existencia actual: ${stockModalProduct?.stock ?? 0} unidades`}
        maxWidth="max-w-sm"
      >
        <form onSubmit={handleAdjustStock} className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setStockForm((p) => ({ ...p, type: 'entrada' }))}
              className={`rounded-lg border py-2 text-xs font-semibold transition ${
                stockForm.type === 'entrada'
                  ? 'border-obsidian bg-obsidian text-gold'
                  : 'border-sand bg-white text-obsidian'
              }`}
            >
              + Entrada / Surtido
            </button>
            <button
              type="button"
              onClick={() => setStockForm((p) => ({ ...p, type: 'ajuste' }))}
              className={`rounded-lg border py-2 text-xs font-semibold transition ${
                stockForm.type === 'ajuste'
                  ? 'border-obsidian bg-obsidian text-gold'
                  : 'border-sand bg-white text-obsidian'
              }`}
            >
              Ajuste (+/-)
            </button>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-muted">
              {stockForm.type === 'entrada'
                ? 'Cantidad a sumar'
                : 'Diferencia (ej. -2 para restar o +2 para sumar)'}
            </label>
            <input
              type="number"
              required
              value={stockForm.quantity}
              onChange={(e) => setStockForm((p) => ({ ...p, quantity: e.target.value }))}
              className="input-field"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-muted">Motivo (opcional)</label>
            <input
              type="text"
              value={stockForm.notes}
              onChange={(e) => setStockForm((p) => ({ ...p, notes: e.target.value }))}
              placeholder="Ej. Llegó pedido de proveedor..."
              className="input-field text-xs"
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-sand pt-3">
            <button
              type="button"
              onClick={() => setStockModalProduct(null)}
              className="btn-secondary"
            >
              Cancelar
            </button>
            <button type="submit" disabled={savingStock} className="btn-gold">
              {savingStock ? 'Aplicando...' : 'Aplicar'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteProductTarget)}
        title="Eliminar producto"
        description={
          deleteProductTarget
            ? `¿Eliminar "${deleteProductTarget.name}" del catálogo? Esta acción no se puede deshacer.`
            : ''
        }
        confirmLabel="Eliminar producto"
        loading={deleting}
        onConfirm={confirmDeleteProduct}
        onClose={() => setDeleteProductTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(deleteSaleTarget)}
        title="Anular venta"
        description={
          deleteSaleTarget
            ? `¿Anular el ticket ${deleteSaleTarget.ticket_number}? Las unidades vendidas se devolverán automáticamente al inventario.`
            : ''
        }
        confirmLabel="Anular venta"
        loading={deleting}
        onConfirm={confirmDeleteSale}
        onClose={() => setDeleteSaleTarget(null)}
      />
    </div>
  );
}
