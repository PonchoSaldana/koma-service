import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, X, Truck, CreditCard, Lock, Plus, Minus, Search } from 'lucide-react';
import { StaffShell } from '../components/StaffShell';
import { ActionModal } from '../components/ActionModal';
import { StaffScreenSkeleton } from '../components/Skeleton';
import { apiRequest, ApiError } from '../lib/api';
import { formatCurrency, formatTimeAgo, ORDER_STATUS_LABEL } from '../lib/format';

interface StaffTable {
  id: string;
  name: string;
  code: string;
  status: string;
  current_session_id: string | null;
}

interface StaffOrder {
  id: string;
  session_id: string;
  folio: string;
  status: string;
  service_type: 'dine_in' | 'takeaway';
  total_amount: number;
  created_at: string;
  items?: Array<{ id: string; product_name: string; quantity: number }>;
}

interface BillDetail {
  id: string;
  session_id: string;
  status: string;
  total_amount: number;
  amount_paid: number;
  amount_pending: number;
}

interface WaiterProduct {
  id: string;
  name: string;
  price: number;
  is_available: boolean;
}

export function WaiterPage() {
  const [initialLoading, setInitialLoading] = useState(true);
  const [tables, setTables] = useState<StaffTable[]>([]);
  const [billRequestSessionIds, setBillRequestSessionIds] = useState<Set<string>>(() => new Set());
  const [products, setProducts] = useState<WaiterProduct[]>([]);
  const [orders, setOrders] = useState<StaffOrder[]>([]);
  const [activeBill, setActiveBill] = useState<BillDetail | null>(null);
  const [selectedTable, setSelectedTable] = useState<StaffTable | null>(null);
  const [orderQuantities, setOrderQuantities] = useState<Record<string, number>>({});
  const [orderNotes, setOrderNotes] = useState('');
  const [serviceType, setServiceType] = useState<'dine_in' | 'takeaway'>('dine_in');
  const [productSearch, setProductSearch] = useState('');
  const [sendingOrder, setSendingOrder] = useState(false);
  const [payAmount, setPayAmount] = useState('');
  const [paymentMode, setPaymentMode] = useState<'full' | 'partial'>('full');
  const [tipEnabled, setTipEnabled] = useState(false);
  const [tipAmount, setTipAmount] = useState('0');
  const [payMethod, setPayMethod] = useState<'cash' | 'card' | 'transfer' | 'other'>('cash');
  const [cancelTargetId, setCancelTargetId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const activeBillIdRef = useRef<string | null>(null);

  useEffect(() => {
    activeBillIdRef.current = activeBill?.id || null;
  }, [activeBill?.id]);

  const loadAll = useCallback(async () => {
    try {
      const [tRes, oRes, pRes] = await Promise.all([
        apiRequest<{ tables: StaffTable[] }>('/api/staff/tables'),
        apiRequest<{ orders: StaffOrder[] }>('/api/staff/orders'),
        apiRequest<{ products: WaiterProduct[] }>('/api/admin/products'),
      ]);
      setTables(tRes.tables);
      setOrders(oRes.orders);
      setProducts(pRes.products);
    } catch (err) {
      setFeedback(err instanceof ApiError ? err.message : 'Error cargando operación.');
    } finally {
      setInitialLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
    const es = new EventSource('/api/staff/events', { withCredentials: true });
    const reload = () => {
      void loadAll();
    };
    const reloadBill = () => {
      reload();
      const billId = activeBillIdRef.current;
      if (billId) {
        void apiRequest<{ bill: BillDetail }>(`/api/staff/bills/${billId}`)
          .then(({ bill }) => setActiveBill(bill))
          .catch(() => setFeedback('No se pudo actualizar la cuenta abierta.'));
      }
    };
    const receiveBillRequest = (event: Event) => {
      reload();
      try {
        const message = event as MessageEvent<string>;
        const data = JSON.parse(message.data) as {
          session_id?: string;
          payload?: { session_id?: string };
        };
        const sessionId = data.session_id || data.payload?.session_id;
        if (!sessionId) {
          setFeedback('Una mesa solicitó la cuenta. Revisa las mesas ocupadas.');
          return;
        }

        setBillRequestSessionIds((current) => new Set(current).add(sessionId));
        setFeedback('Solicitud de cuenta recibida. Abriendo opciones de cobro…');
        if (!activeBillIdRef.current) {
          void apiRequest<{ bill: BillDetail }>(`/api/staff/sessions/${sessionId}/bill`, {
            method: 'POST',
          })
            .then(({ bill }) => {
              setActiveBill(bill);
              setPayAmount(String(bill.amount_pending));
              setPaymentMode('full');
              setTipEnabled(false);
              setTipAmount('0');
              setFeedback('Solicitud de cuenta recibida. Elige si cobrar todo junto o por partes.');
            })
            .catch((err) => {
              setFeedback(err instanceof ApiError ? err.message : 'Llegó la solicitud, pero no se pudo abrir la cuenta.');
            });
        }
      } catch {
        setFeedback('Una mesa solicitó la cuenta. Revisa las mesas ocupadas.');
      }
    };
    es.onopen = reload;
    es.addEventListener('order.created', reload);
    es.addEventListener('order.status_changed', reload);
    es.addEventListener('bill.requested', receiveBillRequest);
    es.addEventListener('bill.status_changed', reloadBill);
    es.addEventListener('order.updated', reload);
    es.addEventListener('table.session_changed', reload);
    return () => es.close();
  }, [loadAll]);

  const approve = async (orderId: string) => {
    try {
      await apiRequest(`/api/staff/orders/${orderId}/approve`, { method: 'POST' });
      await loadAll();
      setFeedback('Pedido aprobado y enviado a cocina.');
    } catch (err) {
      setFeedback(err instanceof ApiError ? err.message : 'No se pudo aprobar.');
    }
  };

  const deliver = async (orderId: string) => {
    try {
      await apiRequest(`/api/staff/orders/${orderId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'delivered' }),
      });
      await loadAll();
    } catch (err) {
      setFeedback(err instanceof ApiError ? err.message : 'No se pudo marcar entregado.');
    }
  };

  const confirmCancelOrder = async (reason?: string) => {
    if (!cancelTargetId || !reason || reason.trim().length < 3) return;
    try {
      await apiRequest(`/api/staff/orders/${cancelTargetId}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: reason.trim() }),
      });
      setCancelTargetId(null);
      await loadAll();
      setFeedback('Pedido cancelado.');
    } catch (err) {
      setCancelTargetId(null);
      setFeedback(err instanceof ApiError ? err.message : 'No se pudo cancelar.');
    }
  };

  const openBillForSession = async (sessionId: string) => {
    try {
      const res = await apiRequest<{ bill: BillDetail }>(`/api/staff/sessions/${sessionId}/bill`, {
        method: 'POST',
      });
      setActiveBill(res.bill);
      setPayAmount(String(res.bill.amount_pending));
      setPaymentMode('full');
      setTipEnabled(false);
      setTipAmount('0');
      setBillRequestSessionIds((current) => {
        const next = new Set(current);
        next.delete(sessionId);
        return next;
      });
    } catch (err) {
      setFeedback(err instanceof ApiError ? err.message : 'No se pudo abrir la cuenta.');
    }
  };

  const adjustOrderQty = (productId: string, delta: number) => {
    setOrderQuantities((current) => {
      const next = Math.max(0, (current[productId] || 0) + delta);
      if (!next) {
        const copy = { ...current };
        delete copy[productId];
        return copy;
      }
      return { ...current, [productId]: next };
    });
  };

  const createWaiterOrder = async () => {
    if (!selectedTable || sendingOrder) return;
    const items = Object.entries(orderQuantities)
      .filter(([, quantity]) => quantity > 0)
      .map(([product_id, quantity]) => ({ product_id, quantity }));
    if (!items.length) {
      setFeedback('Agrega al menos un producto al pedido.');
      return;
    }
    setSendingOrder(true);
    try {
      const { order } = await apiRequest<{ order: StaffOrder }>(`/api/staff/tables/${selectedTable.id}/orders`, {
        method: 'POST',
        body: JSON.stringify({ items, notes: orderNotes.trim() || undefined, service_type: serviceType }),
      });
      setSelectedTable(null);
      setOrderQuantities({});
      setOrderNotes('');
      setServiceType('dine_in');
      setProductSearch('');
      setFeedback(`Pedido ${order.folio} enviado a cocina.`);
      await loadAll();
    } catch (err) {
      setFeedback(err instanceof ApiError ? err.message : 'No se pudo enviar el pedido a cocina.');
    } finally {
      setSendingOrder(false);
    }
  };

  const selectedOrderTotal = Object.entries(orderQuantities).reduce((sum, [productId, quantity]) => {
    const product = products.find((item) => item.id === productId);
    return sum + Number(product?.price || 0) * quantity;
  }, 0);
  const selectedOrderCount = Object.values(orderQuantities).reduce((sum, quantity) => sum + quantity, 0);
  const selectedPaymentAmount = paymentMode === 'full'
    ? Number(activeBill?.amount_pending || 0)
    : Number.parseFloat(payAmount) || 0;
  const selectedTipAmount = tipEnabled ? Number.parseFloat(tipAmount) || 0 : 0;

  const handleRecordPayment = async () => {
    if (!activeBill) return;
    const amount = paymentMode === 'full' ? Number(activeBill.amount_pending) : parseFloat(payAmount);
    const tip = tipEnabled ? parseFloat(tipAmount || '0') : 0;
    if (!Number.isFinite(amount) || amount <= 0 || amount > Number(activeBill.amount_pending)) {
      setFeedback('Indica un importe válido que no supere el saldo pendiente.');
      return;
    }
    if (tipEnabled && (!Number.isFinite(tip) || tip <= 0)) {
      setFeedback('Indica un importe de propina válido.');
      return;
    }

    try {
      const res = await apiRequest<{ bill: BillDetail }>(
        `/api/staff/bills/${activeBill.id}/payments`,
        {
          method: 'POST',
          body: JSON.stringify({
            amount,
            tip_amount: Number.isFinite(tip) ? tip : 0,
            method: payMethod,
            idempotency_key: crypto.randomUUID(),
          }),
        }
      );
      setActiveBill(res.bill);
      setPayAmount(String(res.bill.amount_pending));
      setPaymentMode('full');
      setTipEnabled(false);
      setTipAmount('0');
      setBillRequestSessionIds((current) => {
        const next = new Set(current);
        next.delete(activeBill.session_id);
        return next;
      });
      setFeedback('Pago registrado.');
      await loadAll();
    } catch (err) {
      setFeedback(err instanceof ApiError ? err.message : 'No se pudo registrar el pago.');
    }
  };

  const handleCloseBill = async () => {
    if (!activeBill) return;
    try {
      await apiRequest(`/api/staff/bills/${activeBill.id}/close`, { method: 'POST' });
      setBillRequestSessionIds((current) => {
        const next = new Set(current);
        next.delete(activeBill.session_id);
        return next;
      });
      setActiveBill(null);
      setFeedback('Cuenta cerrada y mesa liberada.');
      await loadAll();
    } catch (err) {
      setFeedback(err instanceof ApiError ? err.message : 'No se pudo cerrar la cuenta.');
    }
  };

  const pendingApproval = orders.filter((o) => o.status === 'pending');
  const readyToDeliver = orders.filter((o) => o.status === 'ready');

  if (initialLoading) {
    return (
      <StaffShell>
        <StaffScreenSkeleton title="Cargando el panel de mesero" />
      </StaffShell>
    );
  }

  return (
    <StaffShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="font-display text-2xl font-bold">Panel de mesero</h1>
            <p className="text-xs text-[#5A5D62]">
              Pedidos de sala y QR, entregas, mesas y cobros en caja
            </p>
          </div>
          {feedback && (
            <div className="rounded-xl bg-[#1C1D1F] text-white px-4 py-2 text-xs font-semibold">
              {feedback}
            </div>
          )}
        </div>

        {/* Mesas */}
        <section className="space-y-3">
          <h2 className="font-display text-sm font-bold text-[#5A5D62]">Mesas del salón</h2>
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {tables.map((t) => (
              <div key={t.id} className="koma-card rounded-2xl p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-display font-bold text-sm">{t.name}</span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      t.current_session_id
                        ? 'bg-[#2563EB]/10 text-[#2563EB]'
                        : 'bg-[#16A34A]/10 text-[#16A34A]'
                    }`}
                  >
                    {t.current_session_id ? 'Mesa Ocupada' : 'Libre'}
                  </span>
                </div>
                {t.current_session_id && billRequestSessionIds.has(t.current_session_id) && (
                  <p className="rounded-lg bg-[#FFF3EE] px-2.5 py-1.5 text-[11px] font-bold text-[#C94A1C]" role="status">
                    Solicitud de cuenta recibida
                  </p>
                )}
                {t.current_session_id && (
                  <button
                    type="button"
                    onClick={() => openBillForSession(t.current_session_id!)}
                    className="w-full min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#1C1D1F] text-white text-xs font-semibold cursor-pointer"
                  >
                    <CreditCard className="h-3.5 w-3.5" />
                    {t.current_session_id && billRequestSessionIds.has(t.current_session_id)
                      ? 'Cobrar cuenta solicitada'
                      : 'Ver cuenta / Cobrar'}
                  </button>
                )}
                <button
                  type="button"
                  disabled={t.status !== 'active'}
                  onClick={() => {
                    setSelectedTable(t);
                    setOrderQuantities({});
                    setOrderNotes('');
                    setServiceType('dine_in');
                    setProductSearch('');
                  }}
                  className="w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#E85D2A]/30 bg-[#FFF3EE] text-[#C94A1C] text-xs font-semibold hover:bg-[#FFE7DC] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" /> Tomar pedido
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* Pedidos por aprobar y listos */}
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="space-y-3">
            <h2 className="font-display text-sm font-bold text-[#5A5D62]">
              Pedidos por aprobar ({pendingApproval.length})
            </h2>
            {pendingApproval.length === 0 ? (
              <div className="koma-card rounded-2xl p-6 text-sm text-[#5A5D62]">
                Sin pedidos esperando aprobación.
              </div>
            ) : (
              pendingApproval.map((o) => (
                <article key={o.id} className="koma-card rounded-2xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-display font-bold">{o.folio}</span>
                    <span className="text-xs text-[#5A5D62]">{formatTimeAgo(o.created_at)}</span>
                  </div>
                  <span className="inline-flex rounded-full bg-[#F3F2F0] px-2.5 py-1 text-[11px] font-semibold text-[#52525B]">
                    {o.service_type === 'takeaway' ? 'Para llevar' : 'Comer aquí'}
                  </span>
                  <ul className="text-xs text-[#5A5D62] space-y-1">
                    {o.items?.map((i) => (
                      <li key={i.id}>
                        {i.quantity}× {i.product_name}
                      </li>
                    ))}
                  </ul>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => approve(o.id)}
                      className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#E85D2A] hover:bg-[#C94A1C] text-white text-xs font-semibold cursor-pointer transition-colors"
                    >
                      <Check className="h-4 w-4" />
                      Aprobar a cocina
                    </button>
                    <button
                      type="button"
                      onClick={() => setCancelTargetId(o.id)}
                      className="min-h-[42px] inline-flex items-center justify-center rounded-xl border border-[#E5E4E0] px-3 text-xs font-semibold text-[#DC2626] hover:bg-[#DC2626]/10 cursor-pointer transition-colors"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </article>
              ))
            )}
          </section>

          <section className="space-y-3">
            <h2 className="font-display text-sm font-bold text-[#5A5D62]">
              Listos para entregar ({readyToDeliver.length})
            </h2>
            {readyToDeliver.length === 0 ? (
              <div className="koma-card rounded-2xl p-6 text-sm text-[#5A5D62]">
                Sin platos listos en barra.
              </div>
            ) : (
              readyToDeliver.map((o) => (
                <article key={o.id} className="koma-card rounded-2xl p-4 flex items-center justify-between">
                  <div>
                    <p className="font-display font-bold text-sm">{o.folio}</p>
                    <p className="text-[11px] font-semibold text-[#71717A]">{o.service_type === 'takeaway' ? 'Para llevar' : 'Comer aquí'}</p>
                    <p className="text-xs text-[#5A5D62]">{ORDER_STATUS_LABEL[o.status]}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => deliver(o.id)}
                    className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white px-4 text-xs font-semibold cursor-pointer transition-colors"
                  >
                    <Truck className="h-4 w-4" />
                    Entregar
                  </button>
                </article>
              ))
            )}
          </section>
        </div>
      </div>

      {/* Modal para crear un pedido desde sala */}
      {selectedTable && (
        <div role="dialog" aria-modal="true" aria-labelledby="waiter-order-title" className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-4">
          <div className="koma-card flex max-h-[94dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl bg-white sm:max-h-[88dvh] sm:rounded-3xl">
            <div className="flex items-start justify-between gap-3 border-b border-[#E5E4E0] p-4 sm:p-5">
              <div>
                <h2 id="waiter-order-title" className="font-display text-lg font-bold">Nuevo pedido · {selectedTable.name}</h2>
                <p className="mt-1 text-xs text-[#71717A]">Se enviará directamente a la cola de cocina.</p>
              </div>
              <button type="button" aria-label="Cerrar pedido" onClick={() => setSelectedTable(null)} className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl hover:bg-[#F3F2F0]">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 sm:p-5">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#71717A]" />
                <input value={productSearch} onChange={(event) => setProductSearch(event.target.value)} placeholder="Buscar platillo o bebida" aria-label="Buscar productos" className="min-h-11 w-full rounded-xl border border-[#E5E4E0] pl-9 pr-3 text-sm" />
              </div>
              <div className="space-y-2">
                {products.filter((product) => product.is_available && product.name.toLowerCase().includes(productSearch.trim().toLowerCase())).map((product) => {
                  const quantity = orderQuantities[product.id] || 0;
                  return (
                    <div key={product.id} className="flex min-w-0 items-center gap-3 rounded-2xl border border-[#EAE7E3] p-3">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">{product.name}</p>
                        <p className="mt-0.5 text-sm font-bold text-[#C94A1C]">{formatCurrency(product.price)}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {quantity > 0 && <>
                          <button type="button" aria-label={`Quitar ${product.name}`} onClick={() => adjustOrderQty(product.id, -1)} className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#E5E4E0]"><Minus className="h-4 w-4" /></button>
                          <span className="w-6 text-center text-sm font-bold">{quantity}</span>
                        </>}
                        <button type="button" aria-label={`Agregar ${product.name}`} onClick={() => adjustOrderQty(product.id, 1)} className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[#E85D2A] text-white"><Plus className="h-4 w-4" /></button>
                      </div>
                    </div>
                  );
                })}
                {products.filter((product) => product.is_available && product.name.toLowerCase().includes(productSearch.trim().toLowerCase())).length === 0 && (
                  <p className="rounded-xl bg-[#F9F8F6] p-4 text-center text-sm text-[#71717A]">No hay productos disponibles con esa búsqueda.</p>
                )}
              </div>
              <fieldset>
                <legend className="mb-2 text-xs font-semibold text-[#52525B]">Modalidad del pedido</legend>
                <div className="grid grid-cols-2 gap-2">
                  {([
                    { value: 'dine_in', label: 'Comer aquí' },
                    { value: 'takeaway', label: 'Para llevar' },
                  ] as const).map((option) => (
                    <button key={option.value} type="button" aria-pressed={serviceType === option.value} onClick={() => setServiceType(option.value)} className={`min-h-11 rounded-xl border px-3 text-sm font-semibold ${serviceType === option.value ? 'border-[#E85D2A] bg-[#FFF3EE] text-[#C94A1C]' : 'border-[#E5E4E0] text-[#52525B]'}`}>
                      {option.label}
                    </button>
                  ))}
                </div>
              </fieldset>
              <label className="block text-xs font-semibold text-[#52525B]">
                Nota para cocina (opcional)
                <textarea value={orderNotes} onChange={(event) => setOrderNotes(event.target.value)} maxLength={1000} rows={2} placeholder="Ej. Sin cebolla, salsa aparte" className="mt-1.5 w-full rounded-xl border border-[#E5E4E0] p-3 text-sm font-normal" />
              </label>
            </div>

            <div className="border-t border-[#E5E4E0] bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-5">
                <button type="button" disabled={sendingOrder || selectedOrderCount === 0} onClick={() => void createWaiterOrder()} className="inline-flex min-h-12 w-full items-center justify-between rounded-2xl bg-[#E85D2A] px-4 text-sm font-bold text-white hover:bg-[#C94A1C] disabled:cursor-not-allowed disabled:opacity-50">
                <span>{sendingOrder ? 'Enviando…' : 'Enviar a cocina'}</span>
                <span>{formatCurrency(selectedOrderTotal)}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Cobro */}
      {activeBill && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="koma-card max-w-md w-full rounded-3xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold">Cuenta de mesa</h2>
              <button
                type="button"
                aria-label="Cerrar"
                onClick={() => setActiveBill(null)}
                className="h-9 w-9 inline-flex items-center justify-center rounded-xl hover:bg-[#F3F2F0] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-2xl bg-[#F3F2F0] p-4 space-y-1 text-sm">
              <div className="flex justify-between">
                <span>Total consumo</span>
                <span className="font-bold">{formatCurrency(activeBill.total_amount)}</span>
              </div>
              <div className="flex justify-between text-emerald-700">
                <span>Pagado</span>
                <span className="font-semibold">{formatCurrency(activeBill.amount_paid)}</span>
              </div>
              <div className="flex justify-between text-[#E85D2A] font-bold">
                <span>Saldo pendiente</span>
                <span>{formatCurrency(activeBill.amount_pending)}</span>
              </div>
            </div>

            {Number(activeBill.amount_pending) > 0 && (
              <div className="space-y-3">
                <fieldset>
                  <legend className="mb-2 text-xs font-semibold text-[#52525B]">¿Cómo pagarán la cuenta?</legend>
                  <div className="grid grid-cols-2 gap-2 rounded-2xl bg-[#F3F2F0] p-1">
                    <button
                      type="button"
                      aria-pressed={paymentMode === 'full'}
                      onClick={() => {
                        setPaymentMode('full');
                        setPayAmount(String(activeBill.amount_pending));
                      }}
                      className={`min-h-10 rounded-xl px-2 text-xs font-semibold transition-colors ${paymentMode === 'full' ? 'bg-white text-[#18181B] shadow-sm' : 'text-[#52525B]'}`}
                    >
                      Todo junto
                    </button>
                    <button
                      type="button"
                      aria-pressed={paymentMode === 'partial'}
                      onClick={() => {
                        setPaymentMode('partial');
                        setPayAmount('');
                      }}
                      className={`min-h-10 rounded-xl px-2 text-xs font-semibold transition-colors ${paymentMode === 'partial' ? 'bg-white text-[#18181B] shadow-sm' : 'text-[#52525B]'}`}
                    >
                      Pago por partes
                    </button>
                  </div>
                </fieldset>

                {paymentMode === 'full' ? (
                  <div className="rounded-xl border border-[#E5E3DF] bg-white px-3 py-2.5 text-sm">
                    <span className="text-[#52525B]">Se cobrará el saldo completo: </span>
                    <strong>{formatCurrency(activeBill.amount_pending)}</strong>
                  </div>
                ) : (
                  <div>
                    <label htmlFor="partial-payment-amount" className="mb-1 block text-xs font-medium">Importe de este pago</label>
                    <input
                      id="partial-payment-amount"
                      type="number"
                      min="0.01"
                      max={activeBill.amount_pending}
                      step="0.01"
                      inputMode="decimal"
                      value={payAmount}
                      onChange={(e) => setPayAmount(e.target.value)}
                      placeholder={`Máximo ${formatCurrency(activeBill.amount_pending)}`}
                      className="min-h-[42px] w-full rounded-xl border border-[#E5E3DF] px-3 text-sm"
                    />
                  </div>
                )}

                <div className="rounded-2xl border border-[#E5E3DF] p-3">
                  <label className="flex min-h-8 cursor-pointer items-center gap-2 text-sm font-semibold">
                    <input
                      type="checkbox"
                      checked={tipEnabled}
                      onChange={(e) => setTipEnabled(e.target.checked)}
                      className="h-4 w-4 accent-[#E85D2A]"
                    />
                    ¿Dejarán propina?
                  </label>
                  {tipEnabled && (
                    <div className="mt-2">
                      <label htmlFor="payment-tip-amount" className="mb-1 block text-xs font-medium text-[#52525B]">Importe de propina</label>
                      <div className="relative">
                        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-[#71717A]">$</span>
                        <input
                          id="payment-tip-amount"
                          type="number"
                          min="0"
                          step="0.01"
                          inputMode="decimal"
                          value={tipAmount}
                          onChange={(e) => setTipAmount(e.target.value)}
                          className="min-h-[42px] w-full rounded-xl border border-[#E5E3DF] pl-7 pr-3 text-sm"
                        />
                      </div>
                      <p className="mt-1 text-[11px] text-[#71717A]">La propina se registra aparte del consumo.</p>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium mb-1">Método de pago</label>
                  <select
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value as typeof payMethod)}
                    className="w-full min-h-[42px] rounded-xl border border-[#E5E3DF] px-3 text-sm"
                  >
                    <option value="cash">Efectivo</option>
                    <option value="card">Tarjeta (terminal física)</option>
                    <option value="transfer">Transferencia</option>
                    <option value="other">Otro</option>
                  </select>
                </div>

                <div className="flex items-center justify-between rounded-xl bg-[#FFF3EE] px-3 py-2.5 text-sm">
                  <span className="text-[#52525B]">Total a recibir</span>
                  <strong>{formatCurrency(selectedPaymentAmount + selectedTipAmount)}</strong>
                </div>

                <button
                  type="button"
                  onClick={handleRecordPayment}
                  className="w-full min-h-[44px] rounded-2xl bg-[#E85D2A] text-white text-sm font-semibold cursor-pointer"
                >
                  Registrar {paymentMode === 'full' ? 'pago completo' : 'pago parcial'}
                </button>
              </div>
            )}

            <button
              type="button"
              disabled={Number(activeBill.amount_pending) > 0}
              onClick={handleCloseBill}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-2xl bg-[#1C1D1F] text-white text-sm font-semibold disabled:opacity-40 cursor-pointer"
            >
              <Lock className="h-4 w-4" />
              Cerrar cuenta y liberar mesa
            </button>
          </div>
        </div>
      )}
      <ActionModal
        open={Boolean(cancelTargetId)}
        title="Cancelar pedido"
        description="Indica el motivo de la cancelación. Esta acción quedará registrada en la bitácora."
        confirmLabel="Confirmar cancelación"
        tone="danger"
        inputLabel="Motivo de cancelación (mín. 3 caracteres)"
        inputPlaceholder="Ej. Cliente cambió de opinión"
        inputRequired
        onConfirm={confirmCancelOrder}
        onCancel={() => setCancelTargetId(null)}
      />
    </StaffShell>
  );
}
