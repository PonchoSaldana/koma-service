import { useCallback, useEffect, useState } from 'react';
import { Check, X, Truck, CreditCard, Lock } from 'lucide-react';
import { StaffShell } from '../components/StaffShell';
import { ActionModal } from '../components/ActionModal';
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

export function WaiterPage() {
  const [tables, setTables] = useState<StaffTable[]>([]);
  const [orders, setOrders] = useState<StaffOrder[]>([]);
  const [activeBill, setActiveBill] = useState<BillDetail | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [tipAmount, setTipAmount] = useState('0');
  const [payMethod, setPayMethod] = useState<'cash' | 'card' | 'transfer' | 'other'>('cash');
  const [cancelTargetId, setCancelTargetId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [tRes, oRes] = await Promise.all([
        apiRequest<{ tables: StaffTable[] }>('/api/staff/tables'),
        apiRequest<{ orders: StaffOrder[] }>('/api/staff/orders'),
      ]);
      setTables(tRes.tables);
      setOrders(oRes.orders);
    } catch (err) {
      setFeedback(err instanceof ApiError ? err.message : 'Error cargando operación.');
    }
  }, []);

  useEffect(() => {
    void loadAll();
    const es = new EventSource('/api/staff/events', { withCredentials: true });
    const reload = () => {
      void loadAll();
    };
    es.onopen = reload;
    es.addEventListener('order.created', reload);
    es.addEventListener('order.status_changed', reload);
    es.addEventListener('bill.requested', reload);
    es.addEventListener('bill.status_changed', reload);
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
    } catch (err) {
      setFeedback(err instanceof ApiError ? err.message : 'No se pudo abrir la cuenta.');
    }
  };

  const handleRecordPayment = async () => {
    if (!activeBill) return;
    const amount = parseFloat(payAmount);
    const tip = parseFloat(tipAmount || '0');
    if (!Number.isFinite(amount) || amount <= 0) return;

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
      setActiveBill(null);
      setFeedback('Cuenta cerrada y mesa liberada.');
      await loadAll();
    } catch (err) {
      setFeedback(err instanceof ApiError ? err.message : 'No se pudo cerrar la cuenta.');
    }
  };

  const pendingApproval = orders.filter((o) => o.status === 'pending');
  const readyToDeliver = orders.filter((o) => o.status === 'ready');

  return (
    <StaffShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="font-display text-2xl font-bold">Panel de mesero</h1>
            <p className="text-xs text-[#5A5D62]">
              Aprobación de pedidos QR, entregas, mesas y cobros en caja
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
                {t.current_session_id && (
                  <button
                    type="button"
                    onClick={() => openBillForSession(t.current_session_id!)}
                    className="w-full min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#1C1D1F] text-white text-xs font-semibold cursor-pointer"
                  >
                    <CreditCard className="h-3.5 w-3.5" />
                    Ver cuenta / Cobrar
                  </button>
                )}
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
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium mb-1">Monto a cobrar</label>
                    <input
                      type="number"
                      step="0.01"
                      value={payAmount}
                      onChange={(e) => setPayAmount(e.target.value)}
                      className="w-full min-h-[42px] rounded-xl border border-[#E5E3DF] px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Propina (opcional)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={tipAmount}
                      onChange={(e) => setTipAmount(e.target.value)}
                      className="w-full min-h-[42px] rounded-xl border border-[#E5E3DF] px-3 text-sm"
                    />
                  </div>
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

                <button
                  type="button"
                  onClick={handleRecordPayment}
                  className="w-full min-h-[44px] rounded-2xl bg-[#E85D2A] text-white text-sm font-semibold cursor-pointer"
                >
                  Registrar pago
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
