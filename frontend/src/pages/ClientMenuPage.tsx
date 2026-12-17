import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { jsPDF } from 'jspdf';
import {
  Search,
  ShoppingBag,
  Plus,
  Minus,
  ClipboardList,
  Receipt,
  UtensilsCrossed,
  Loader2,
  CheckCircle2,
  Download,
  X,
  Pencil,
} from 'lucide-react';
import { apiRequest, ApiError, sanitizeUrl } from '../lib/api';
import { formatCurrency, formatTimeAgo, ORDER_STATUS_LABEL } from '../lib/format';
import { ClientMenuSkeleton, ShimmerBlock } from '../components/Skeleton';

interface Category {
  id: string;
  name: string;
}

interface Product {
  id: string;
  category_id: string | null;
  name: string;
  description: string | null;
  price: number;
  image_url: string | null;
}

interface OrderItem {
  id: string;
  product_id: string | null;
  product_name: string;
  quantity: number;
  unit_price: number;
  notes: string | null;
}

interface ClientOrder {
  id: string;
  folio: string;
  status: string;
  service_type: 'dine_in' | 'takeaway';
  total_amount: number;
  notes: string | null;
  created_at: string;
  items?: OrderItem[];
}

interface ClientBill {
  id: string;
  status: string;
  subtotal: number;
  tax_total: number;
  total_amount: number;
  amount_paid: number;
  amount_pending: number;
  items?: Array<{
    id: string;
    product_name: string;
    quantity: number;
    unit_price: number;
    subtotal: number;
  }>;
}

function loadReceiptLogo(url: string | null): Promise<{ data: string; width: number; height: number } | null> {
  if (!url) return Promise.resolve(null);
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        canvas.getContext('2d')?.drawImage(image, 0, 0);
        resolve({ data: canvas.toDataURL('image/png'), width: image.naturalWidth, height: image.naturalHeight });
      } catch {
        resolve(null);
      }
    };
    image.onerror = () => resolve(null);
    image.src = sanitizeUrl(url) || '';
  });
}

export function ClientMenuPage() {
  const { token } = useParams<{ token: string }>();

  const [booting, setBooting] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);
  const [bootErrorTitle, setBootErrorTitle] = useState('No se pudo abrir la mesa');
  const [tableName, setTableName] = useState('Mesa');
  const [tab, setTab] = useState<'menu' | 'orders' | 'bill'>('menu');

  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [search, setSearch] = useState('');

  const [cart, setCart] = useState<Record<string, number>>({});
  const [orderNotes, setOrderNotes] = useState('');
  const [cartOpen, setCartOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [orders, setOrders] = useState<ClientOrder[]>([]);
  const [editingOrder, setEditingOrder] = useState<ClientOrder | null>(null);
  const [editProductSearch, setEditProductSearch] = useState('');
  const [serviceType, setServiceType] = useState<'dine_in' | 'takeaway'>('dine_in');
  const [bill, setBill] = useState<ClientBill | null>(null);
  const [billMeta, setBillMeta] = useState<{
    restaurant_name: string;
    table_name: string;
    receipt_footer: string | null;
    logo_url: string | null;
  }>({ restaurant_name: 'Koma', table_name: 'Mesa', receipt_footer: null, logo_url: null });

  const loadMenu = useCallback(async () => {
    const data = await apiRequest<{ categories: Category[]; products: Product[] }>('/api/client/menu');
    setCategories(data.categories);
    setProducts(data.products);
  }, []);

  const loadOrders = useCallback(async () => {
    const data = await apiRequest<{ orders: ClientOrder[] }>('/api/client/orders');
    setOrders(data.orders);
  }, []);

  const loadBill = useCallback(async () => {
    const data = await apiRequest<{
      bill: ClientBill;
      restaurant_name?: string;
      table_name?: string;
      receipt_footer?: string | null;
      logo_url?: string | null;
    }>('/api/client/bill');
    setBill(data.bill);
    setBillMeta({
      restaurant_name: data.restaurant_name || 'Koma',
      table_name: data.table_name || tableName,
      receipt_footer: data.receipt_footer || null,
      logo_url: data.logo_url || null,
    });
  }, [tableName]);

  useEffect(() => {
    if (!token) {
      setBootError('Código QR no válido.');
      setBooting(false);
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const scan = await apiRequest<{ table: { name: string } }>(
          `/api/public/qr/${encodeURIComponent(token)}/scan`,
          { method: 'POST', body: JSON.stringify({}) }
        );
        if (cancelled) return;
        setTableName(scan.table.name);
        try {
          await loadMenu();
        } catch (err) {
          if (!cancelled) {
            setBootErrorTitle('No se pudo cargar el menú');
            setBootError(err instanceof ApiError ? err.message : 'No se pudo cargar el menú del restaurante.');
          }
          return;
        }

        try {
          await loadOrders();
        } catch {
          if (!cancelled) setToast('No se pudieron cargar tus pedidos anteriores. Actualiza la página para volver a intentarlo.');
        }
      } catch (err) {
        if (!cancelled) {
          setBootError(err instanceof ApiError ? err.message : 'No se pudo abrir la mesa.');
        }
      } finally {
        if (!cancelled) setBooting(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [token, loadMenu, loadOrders]);

  // SSE en tiempo real para cliente (D8)
  useEffect(() => {
    if (booting || bootError) return;

    const es = new EventSource('/api/client/events', { withCredentials: true });
    const onOrderEvent = () => {
      void loadOrders();
      if (tab === 'bill') void loadBill();
    };
    const onProductEvent = () => {
      void loadMenu();
    };
    const onBillEvent = () => {
      void loadBill();
    };

    // EventSource reconnects automatically after network loss or a Railway redeploy.
    // Refresh authoritative state on every open so missed events do not leave stale UI.
    es.onopen = () => {
      void loadMenu();
      void loadOrders();
      void loadBill();
    };

    es.addEventListener('order.created', onOrderEvent);
    es.addEventListener('order.updated', onOrderEvent);
    es.addEventListener('order.status_changed', onOrderEvent);
    es.addEventListener('product.availability_changed', onProductEvent);
    es.addEventListener('bill.status_changed', onBillEvent);

    return () => {
      es.close();
    };
  }, [booting, bootError, tab, loadOrders, loadMenu, loadBill]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3500);
  };

  // Evita categorías duplicadas visualmente y permite mostrar sus productos juntos.
  const categoryOptions = useMemo(() => {
    const groups = new Map<string, { label: string; ids: Set<string> }>();
    for (const category of categories) {
      const key = category.name.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      const group = groups.get(key) || { label: category.name.trim(), ids: new Set<string>() };
      group.ids.add(category.id);
      groups.set(key, group);
    }
    return Array.from(groups, ([key, group]) => ({ key, label: group.label, ids: [...group.ids] }));
  }, [categories]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (selectedCategory !== 'all' && !categoryOptions.find((option) => option.key === selectedCategory)?.ids.includes(p.category_id || '')) return false;
      if (q && !p.name.toLowerCase().includes(q) && !(p.description || '').toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [products, selectedCategory, search, categoryOptions]);

  const cartItems = useMemo(() => {
    return Object.entries(cart)
      .filter(([, qty]) => qty > 0)
      .map(([id, qty]) => {
        const product = products.find((p) => p.id === id);
        return product ? { product, qty } : null;
      })
      .filter((x): x is { product: Product; qty: number } => x !== null);
  }, [cart, products]);

  const cartCount = cartItems.reduce((acc, i) => acc + i.qty, 0);
  const cartTotal = cartItems.reduce((acc, i) => acc + Number(i.product.price) * i.qty, 0);

  const adjustQty = (productId: string, delta: number) => {
    setCart((prev) => {
      const next = Math.max(0, (prev[productId] || 0) + delta);
      if (next === 0) {
        const copy = { ...prev };
        delete copy[productId];
        return copy;
      }
      return { ...prev, [productId]: next };
    });
  };

  const handleSubmitOrder = async () => {
    if (cartItems.length === 0) return;
    setSubmitting(true);
    try {
      const res = await apiRequest<{ order: ClientOrder }>(editingOrder ? `/api/client/orders/${editingOrder.id}` : '/api/client/orders', {
        method: editingOrder ? 'PATCH' : 'POST',
        body: JSON.stringify({
          items: cartItems.map((i) => ({ product_id: i.product.id, quantity: i.qty })),
          service_type: serviceType,
          notes: orderNotes.trim() || undefined,
        }),
      });
      setCart({});
      setOrderNotes('');
      setServiceType('dine_in');
      const wasEditing = Boolean(editingOrder);
      setEditingOrder(null);
      setCartOpen(false);
      setTab('orders');
      await loadOrders();
      showToast(wasEditing ? `Pedido ${res.order.folio} actualizado y enviado a cocina` : `Pedido ${res.order.folio} enviado a cocina`);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'No se pudo enviar el pedido.');
    } finally {
      setSubmitting(false);
    }
  };

  const startEditingOrder = (order: ClientOrder) => {
    setEditingOrder(order);
    setEditProductSearch('');
    setServiceType(order.service_type || 'dine_in');
    setCart(Object.fromEntries((order.items || []).filter((item) => item.product_id).map((item) => [item.product_id as string, item.quantity])));
    setOrderNotes(order.notes || '');
    setTab('menu');
    setCartOpen(true);
  };

  const closeCart = () => {
    setCartOpen(false);
    if (editingOrder) {
      setEditingOrder(null);
      setEditProductSearch('');
      setCart({});
      setOrderNotes('');
      setServiceType('dine_in');
    }
  };

  const handleRequestBill = async () => {
    try {
      const res = await apiRequest<{ bill: ClientBill }>('/api/client/bill/request', {
        method: 'POST',
      });
      setBill(res.bill);
      showToast('Solicitud de cuenta enviada al mesero');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'No se pudo solicitar la cuenta.');
    }
  };

  const handleDownloadPdfReceipt = async () => {
    if (!bill) return;
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    let y = 50;

    const logo = await loadReceiptLogo(billMeta.logo_url);
    if (logo) {
      const scale = Math.min(54 / logo.width, 44 / logo.height);
      doc.addImage(logo.data, 'PNG', 45, 38, logo.width * scale, logo.height * scale, undefined, 'FAST');
      y = 94;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(18);
    doc.text(billMeta.restaurant_name, logo ? 112 : 45, y);
    y += 20;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.text(`Comprobante de consumo · ${billMeta.table_name}`, 45, y);
    y += 14;
    doc.text(`Fecha: ${new Date().toLocaleString('es-MX')}`, 45, y);
    y += 18;

    doc.setDrawColor(229, 228, 224);
    doc.line(45, y, 550, y);
    y += 18;

    doc.setFont('helvetica', 'bold');
    doc.text('Platillo', 45, y);
    doc.text('Cant.', 360, y);
    doc.text('Importe', 490, y);
    y += 14;

    doc.setFont('helvetica', 'normal');
    for (const item of bill.items || []) {
      doc.text(String(item.product_name).slice(0, 48), 45, y);
      doc.text(String(item.quantity), 368, y);
      doc.text(formatCurrency(item.subtotal), 490, y);
      y += 16;
      if (y > 740) {
        doc.addPage();
        y = 50;
      }
    }

    y += 6;
    doc.line(45, y, 550, y);
    y += 20;

    doc.text(`Subtotal: ${formatCurrency(bill.subtotal)}`, 390, y);
    y += 15;
    if (Number(bill.tax_total) > 0) {
      doc.text(`Impuestos: ${formatCurrency(bill.tax_total)}`, 390, y);
      y += 18;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text(`Total: ${formatCurrency(bill.total_amount)}`, 390, y);
    y += 16;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.text(`Pagado: ${formatCurrency(bill.amount_paid)}`, 390, y);
    y += 14;
    doc.text(`Saldo pendiente: ${formatCurrency(bill.amount_pending)}`, 390, y);

    if (billMeta.receipt_footer) {
      y += 28;
      doc.text(billMeta.receipt_footer, 45, y);
    }

    doc.save(`recibo-${billMeta.table_name.toLowerCase().replace(/\s+/g, '-')}.pdf`);
    showToast('Recibo PDF descargado');
  };

  if (booting) {
    return <ClientMenuSkeleton />;
  }

  if (bootError) {
    return (
      <div className="min-h-screen bg-[#F3F2F0] flex items-center justify-center p-6">
        <div className="koma-card max-w-sm w-full rounded-3xl p-6 text-center space-y-3">
          <img src="/brand/koma-black.webp" alt="Koma" className="mx-auto h-12 w-12 rounded-2xl object-cover" />
          <h1 className="font-display text-lg font-bold">{bootErrorTitle}</h1>
          <p className="text-sm text-[#5A5D62]">{bootError}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF9F7] pb-28 text-[#18181B]">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[#E5E4E0] bg-[#FFFFFF]/92 backdrop-blur-md">
        <div className="mx-auto max-w-5xl px-4 py-3 sm:px-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <img src="/brand/koma-orange.webp" alt="Koma" className="h-11 w-11 shrink-0 rounded-2xl object-cover" />
              <div className="min-w-0">
                <p className="font-display truncate text-sm font-bold leading-tight text-[#18181B]">{tableName}</p>
                <p className="text-xs text-[#71717A]">Menú digital Koma</p>
              </div>
            </div>
            <span className="hidden rounded-full bg-[#FFF1EA] px-3 py-1 text-xs font-semibold text-[#B9471E] sm:inline-flex">Pide desde tu mesa</span>
          </div>

          <nav aria-label="Secciones de la mesa" className="mt-3 grid grid-cols-3 gap-1 rounded-2xl border border-[#E8E5E1] bg-[#F3F1EE] p-1 sm:mt-4 sm:inline-flex sm:w-auto">
            <button
              type="button"
              onClick={() => setTab('menu')}
              aria-current={tab === 'menu' ? 'page' : undefined}
              className={`min-h-11 inline-flex items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-semibold cursor-pointer transition-colors sm:px-5 ${
                tab === 'menu' ? 'bg-[#E85D2A] text-white' : 'text-[#52525B]'
              }`}
            >
              <UtensilsCrossed className="h-3.5 w-3.5" />
              Menú
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('orders');
                void loadOrders();
              }}
              aria-current={tab === 'orders' ? 'page' : undefined}
              className={`min-h-11 inline-flex items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-semibold cursor-pointer transition-colors sm:px-5 ${
                tab === 'orders' ? 'bg-[#E85D2A] text-white' : 'text-[#52525B]'
              }`}
            >
              <ClipboardList className="h-3.5 w-3.5" />
              Pedidos {orders.length > 0 ? <span className="ml-0.5 rounded-full bg-black/10 px-1.5 py-0.5 text-[10px]">{orders.length}</span> : ''}
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('bill');
                void loadBill();
              }}
              aria-current={tab === 'bill' ? 'page' : undefined}
              className={`min-h-11 inline-flex items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-semibold cursor-pointer transition-colors sm:px-5 ${
                tab === 'bill' ? 'bg-[#E85D2A] text-white' : 'text-[#52525B]'
              }`}
            >
              <Receipt className="h-3.5 w-3.5" />
              Cuenta
            </button>
          </nav>
        </div>
      </header>

      {toast && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 rounded-2xl bg-[#1C1D1F] text-white px-4 py-2.5 text-xs font-semibold shadow-lg flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-[#E85D2A]" />
          <span>{toast}</span>
        </div>
      )}

      <main className="mx-auto max-w-5xl px-4 pt-6 sm:px-6 sm:pt-8">
        {tab === 'menu' && (
          <>
            <div className="mb-5 sm:mb-6">
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#C94A1C]">Menú de {tableName}</p>
              <h1 className="mt-1 font-display text-2xl font-bold tracking-tight sm:text-3xl">¿Qué se te antoja?</h1>
              <p className="mt-1 text-sm text-[#71717A]">Elige tus platillos y envía tu pedido cuando estés listo.</p>
            </div>
            <div className="relative mb-4">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#5A5D62]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar platillos o bebidas..."
                aria-label="Buscar productos"
                className="w-full min-h-[52px] rounded-2xl border border-[#E5E3DF] bg-white pl-11 pr-4 text-sm shadow-sm focus:border-[#E85D2A] focus:outline-none focus:ring-4 focus:ring-[#E85D2A]/10"
              />
            </div>

            {categories.length > 0 && (
              <section aria-label="Filtrar por categoría" className="mb-5">
                <p className="mb-2 px-0.5 text-[11px] font-semibold uppercase tracking-wider text-[#71717A]">Categorías</p>
                <div className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
                <button
                  type="button"
                  onClick={() => setSelectedCategory('all')}
                  className={`min-h-[38px] shrink-0 rounded-full px-4 text-xs font-semibold cursor-pointer ${
                    selectedCategory === 'all'
                      ? 'bg-[#E85D2A] text-white'
                      : 'bg-white border border-[#E5E3DF] text-[#5A5D62]'
                  }`}
                >
                  Todo
                </button>
                {categoryOptions.map((cat) => (
                  <button
                    key={cat.key}
                    type="button"
                    onClick={() => setSelectedCategory(cat.key)}
                    className={`min-h-[38px] shrink-0 rounded-full px-4 text-xs font-semibold cursor-pointer ${
                      selectedCategory === cat.key
                        ? 'bg-[#E85D2A] text-white'
                        : 'bg-white border border-[#E5E3DF] text-[#5A5D62]'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
                </div>
              </section>
            )}

            {filteredProducts.length === 0 ? (
              <div className="koma-card rounded-3xl p-8 text-center text-sm text-[#5A5D62]">
                No hay productos disponibles en esta categoría.
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-3">
                {filteredProducts.map((product) => {
                  const qty = cart[product.id] || 0;
                  const img = sanitizeUrl(product.image_url);
                  return (
                    <article
                      key={product.id}
                      className="koma-card flex min-w-0 items-center gap-3 rounded-3xl border border-[#EAE7E3] bg-white p-3 shadow-sm transition-shadow hover:shadow-md sm:items-start sm:gap-4 sm:p-4"
                    >
                      {img && (
                        <img
                          src={img}
                          alt={product.name}
                          className="h-20 w-20 shrink-0 rounded-2xl object-cover bg-[#F3F2F0] sm:h-24 sm:w-24"
                          loading="lazy"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <h2 className="font-display line-clamp-2 text-sm font-bold leading-snug sm:text-base">{product.name}</h2>
                        {product.description && (
                          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#71717A]">
                            {product.description}
                          </p>
                        )}
                        <p className="mt-2 text-base font-bold text-[#1C1D1F]">
                          {formatCurrency(product.price)}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5 self-center sm:self-end">
                        {qty > 0 && (
                          <>
                            <button
                              type="button"
                              aria-label={`Quitar ${product.name}`}
                              onClick={() => adjustQty(product.id, -1)}
                              className="h-10 w-10 inline-flex items-center justify-center rounded-xl border border-[#E5E3DF] bg-white cursor-pointer"
                            >
                              <Minus className="h-4 w-4" />
                            </button>
                            <span className="w-6 text-center text-sm font-bold">{qty}</span>
                          </>
                        )}
                        <button
                          type="button"
                          aria-label={`Agregar ${product.name}`}
                          onClick={() => adjustQty(product.id, 1)}
                          className="h-10 w-10 inline-flex items-center justify-center rounded-xl bg-[#E85D2A] text-white cursor-pointer hover:bg-[#D24E1E]"
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </>
        )}

        {tab === 'orders' && (
          <div className="space-y-3">
            {orders.length === 0 ? (
              <div className="koma-card rounded-3xl p-8 text-center text-sm text-[#5A5D62]">
                Aún no has enviado pedidos en esta sesión.
              </div>
            ) : (
              orders.map((order) => (
                <article key={order.id} className="koma-card rounded-2xl p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-display text-sm font-bold">{order.folio}</p>
                      <p className="text-xs text-[#5A5D62]">{formatTimeAgo(order.created_at)}</p>
                    </div>
                    <div className="flex flex-col items-end gap-1.5">
                    <span className="rounded-full bg-[#F3F2F0] px-2.5 py-1 text-[11px] font-semibold text-[#52525B]">
                      {order.service_type === 'takeaway' ? 'Para llevar' : 'Comer aquí'}
                    </span>
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-semibold ${
                        order.status === 'ready' || order.status === 'delivered'
                          ? 'bg-[#16A34A]/10 text-[#16A34A]'
                          : order.status === 'cancelled'
                            ? 'bg-[#DC2626]/10 text-[#DC2626]'
                            : order.status === 'in_preparing' || order.status === 'pending'
                              ? 'bg-[#D97706]/10 text-[#D97706]'
                              : 'bg-[#FFF3EE] text-[#C94A1C]'
                      }`}
                    >
                      {ORDER_STATUS_LABEL[order.status] || order.status}
                    </span>
                    </div>
                  </div>
                  {order.items && order.items.length > 0 && (
                    <ul className="border-t border-[#E5E3DF] pt-2 space-y-1 text-xs text-[#5A5D62]">
                      {order.items.map((it) => (
                        <li key={it.id} className="flex justify-between">
                          <span>
                            {it.quantity}× {it.product_name}
                          </span>
                          <span className="font-medium text-[#1C1D1F]">
                            {formatCurrency(Number(it.unit_price) * it.quantity)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {order.status === 'pending' && (
                    <button
                      type="button"
                      onClick={() => startEditingOrder(order)}
                      className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-[#E5E4E0] text-sm font-semibold text-[#C94A1C] hover:bg-[#FFF3EE]"
                    >
                      <Pencil className="h-4 w-4" /> Editar pedido antes de que cocina lo acepte
                    </button>
                  )}
                  <div className="flex justify-between border-t border-[#E5E3DF] pt-2 text-sm font-bold">
                    <span>Total</span>
                    <span>{formatCurrency(order.total_amount)}</span>
                  </div>
                </article>
              ))
            )}
          </div>
        )}

        {tab === 'bill' && (
          <div className="koma-card rounded-3xl p-5 space-y-4">
            <h2 className="font-display text-lg font-bold">Cuenta de la mesa</h2>
            {!bill ? (
              <div role="status" aria-label="Cargando resumen de cuenta" aria-busy="true" className="space-y-3 py-2">
                <span className="sr-only">Cargando resumen de cuenta…</span>
                <ShimmerBlock className="h-4 w-full rounded-md" />
                <ShimmerBlock className="h-4 w-4/5 rounded-md" />
                <ShimmerBlock className="h-10 w-full rounded-xl" />
                <ShimmerBlock className="h-4 w-3/5 rounded-md" />
              </div>
            ) : (
              <div className="space-y-2 text-sm">
                <div className="flex justify-between text-[#5A5D62]">
                  <span>Subtotal</span>
                  <span>{formatCurrency(bill.subtotal)}</span>
                </div>
                {Number(bill.tax_total) > 0 && (
                  <div className="flex justify-between text-[#5A5D62]">
                    <span>Impuestos</span>
                    <span>{formatCurrency(bill.tax_total)}</span>
                  </div>
                )}
                <div className="flex justify-between font-bold text-base border-t border-[#E5E3DF] pt-2">
                  <span>Total consumo</span>
                  <span>{formatCurrency(bill.total_amount)}</span>
                </div>
                <div className="flex justify-between text-emerald-700 font-medium">
                  <span>Pagado</span>
                  <span>{formatCurrency(bill.amount_paid)}</span>
                </div>
                <div className="flex justify-between text-[#E85D2A] font-bold">
                  <span>Saldo pendiente</span>
                  <span>{formatCurrency(bill.amount_pending)}</span>
                </div>
              </div>
            )}

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={handleRequestBill}
                className="w-full min-h-[48px] rounded-2xl bg-[#18181B] text-white text-sm font-semibold hover:bg-black cursor-pointer"
              >
                Solicitar cuenta al mesero
              </button>

              {bill && (
                <button
                  type="button"
                  onClick={handleDownloadPdfReceipt}
                  className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-2xl border border-[#E5E4E0] bg-[#F9F8F6] text-[#18181B] text-sm font-semibold hover:bg-[#FFF3EE] hover:border-[#E85D2A]/40 cursor-pointer transition-colors"
                >
                  <Download className="h-4 w-4 text-[#E85D2A]" />
                  Descargar recibo en PDF
                </button>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Floating Cart Bar */}
      {cartCount > 0 && tab === 'menu' && (
        <div className="fixed bottom-4 left-0 right-0 z-40 px-4">
          <div className="mx-auto max-w-lg">
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="w-full min-h-[54px] rounded-2xl bg-[#1C1D1F] text-white px-5 shadow-xl flex items-center justify-between cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 text-sm font-semibold">
                <ShoppingBag className="h-4 w-4 text-[#E85D2A]" />
                {cartCount} {cartCount === 1 ? 'producto' : 'productos'}
              </span>
              <span className="text-sm font-bold">{formatCurrency(cartTotal)} · Ver pedido</span>
            </button>
          </div>
        </div>
      )}

      {/* Cart Drawer */}
      {cartOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-end justify-center">
          <div className="w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-t-3xl bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-5 sm:rounded-3xl">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display text-lg font-bold">{editingOrder ? 'Editar pedido' : 'Tu pedido'}</h2>
                {editingOrder && <p className="mt-1 text-xs text-[#71717A]">Solo puedes editarlo mientras cocina no lo haya aceptado.</p>}
              </div>
              <button
                type="button"
                aria-label="Cerrar carrito"
                onClick={closeCart}
                className="h-10 w-10 inline-flex items-center justify-center rounded-xl hover:bg-[#F3F2F0] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-2.5">
              <fieldset>
                <legend className="mb-2 text-xs font-semibold text-[#52525B]">¿Dónde vas a consumir?</legend>
                <div className="grid grid-cols-2 gap-2">
                  {([
                    { value: 'dine_in', label: 'Comer aquí', icon: UtensilsCrossed },
                    { value: 'takeaway', label: 'Para llevar', icon: ShoppingBag },
                  ] as const).map((option) => {
                    const Icon = option.icon;
                    return (
                      <button key={option.value} type="button" aria-pressed={serviceType === option.value} onClick={() => setServiceType(option.value)} className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border px-3 text-sm font-semibold transition-colors ${serviceType === option.value ? 'border-[#E85D2A] bg-[#FFF3EE] text-[#C94A1C]' : 'border-[#E5E4E0] bg-white text-[#52525B]'}`}>
                        <Icon className="h-4 w-4" /> {option.label}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
              {editingOrder ? (
                <div className="space-y-3">
                  <div>
                    <h3 className="text-sm font-bold">Productos del pedido</h3>
                    <p className="mt-0.5 text-xs text-[#71717A]">Ajusta cantidades o quita productos antes de que cocina lo acepte.</p>
                  </div>
                  {cartItems.length === 0 ? (
                    <p className="rounded-xl bg-[#FFF3EE] p-3 text-xs text-[#9A3412]">Agrega al menos un producto para guardar el pedido.</p>
                  ) : cartItems.map(({ product, qty }) => (
                    <div key={product.id} className="flex min-w-0 items-center gap-3 rounded-2xl border border-[#EAE7E3] p-3">
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-2 text-sm font-semibold">{product.name}</p>
                        <p className="mt-0.5 text-xs text-[#71717A]">{formatCurrency(Number(product.price) * qty)}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <button type="button" aria-label={`Quitar una unidad de ${product.name}`} onClick={() => adjustQty(product.id, -1)} className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#E5E4E0] text-[#52525B] hover:bg-[#F9F8F6]"><Minus className="h-4 w-4" /></button>
                        <span className="w-5 text-center text-sm font-bold">{qty}</span>
                        <button type="button" aria-label={`Agregar una unidad de ${product.name}`} onClick={() => adjustQty(product.id, 1)} className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#E85D2A] text-white hover:bg-[#C94A1C]"><Plus className="h-4 w-4" /></button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : cartItems.map(({ product, qty }) => (
                <div key={product.id} className="flex items-center justify-between gap-3 text-sm">
                  <span className="min-w-0">{qty}× {product.name}</span>
                  <span className="shrink-0 font-semibold">{formatCurrency(Number(product.price) * qty)}</span>
                </div>
              ))}
            </div>

            {editingOrder && (
              <section className="space-y-2.5 border-t border-[#E5E4E0] pt-4">
                <div>
                  <h3 className="text-sm font-bold">Agregar productos</h3>
                  <p className="mt-0.5 text-xs text-[#71717A]">Busca y agrega platillos al mismo pedido.</p>
                </div>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#71717A]" />
                  <input id="edit-product-search" type="search" value={editProductSearch} onChange={(event) => setEditProductSearch(event.target.value)} placeholder="Buscar en el menú" className="min-h-11 w-full rounded-xl border border-[#E5E4E0] pl-9 pr-3 text-sm focus:border-[#E85D2A] focus:outline-none" />
                </div>
                <div className="max-h-52 space-y-2 overflow-y-auto overscroll-contain pr-1">
                  {products.filter((product) => `${product.name} ${product.description || ''}`.toLowerCase().includes(editProductSearch.trim().toLowerCase())).map((product) => (
                    <div key={product.id} className="flex min-w-0 items-center gap-3 rounded-xl bg-[#F9F8F6] px-3 py-2.5">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{product.name}</p>
                        <p className="text-xs text-[#71717A]">{formatCurrency(product.price)}</p>
                      </div>
                      <button type="button" onClick={() => adjustQty(product.id, 1)} aria-label={`Agregar ${product.name} al pedido`} className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E85D2A] text-white hover:bg-[#C94A1C]"><Plus className="h-4 w-4" /></button>
                    </div>
                  ))}
                  {products.filter((product) => `${product.name} ${product.description || ''}`.toLowerCase().includes(editProductSearch.trim().toLowerCase())).length === 0 && (
                    <p className="rounded-xl bg-[#F9F8F6] p-3 text-center text-xs text-[#71717A]">No encontramos productos con esa búsqueda.</p>
                  )}
                </div>
              </section>
            )}

            <div>
              <label htmlFor="orderNotes" className="block text-xs font-medium text-[#5A5D62] mb-1">
                Observaciones para cocina (opcional)
              </label>
              <textarea
                id="orderNotes"
                rows={2}
                value={orderNotes}
                onChange={(e) => setOrderNotes(e.target.value)}
                placeholder="Ej. Sin cebolla, salsa aparte..."
                className="w-full rounded-xl border border-[#E5E3DF] p-3 text-sm focus:border-[#E85D2A] focus:outline-none"
              />
            </div>

            <button
              type="button"
              disabled={submitting || cartItems.length === 0}
              onClick={handleSubmitOrder}
              className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-2xl bg-[#E85D2A] text-white text-sm font-bold hover:bg-[#D24E1E] disabled:opacity-60 cursor-pointer"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {editingOrder ? 'Guardar cambios' : 'Enviar a cocina'} · {formatCurrency(cartTotal)}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
