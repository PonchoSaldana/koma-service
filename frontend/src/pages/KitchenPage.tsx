import { useCallback, useEffect, useState } from 'react';
import { ChefHat, Clock, CheckCircle2, Flame } from 'lucide-react';
import { StaffShell } from '../components/StaffShell';
import { StaffScreenSkeleton } from '../components/Skeleton';
import { apiRequest, ApiError } from '../lib/api';
import { formatTimeAgo, ORDER_STATUS_LABEL } from '../lib/format';

interface KitchenOrder {
  id: string;
  folio: string;
  service_type: 'dine_in' | 'takeaway';
  status: 'pending' | 'accepted' | 'in_preparing' | 'ready';
  notes: string | null;
  created_at: string;
  items?: Array<{ id: string; product_name: string; quantity: number; notes: string | null }>;
}

export function KitchenPage() {
  const [initialLoading, setInitialLoading] = useState(true);
  const [orders, setOrders] = useState<KitchenOrder[]>([]);
  const [filter, setFilter] = useState<'all' | 'pending' | 'accepted' | 'in_preparing' | 'ready'>('all');
  const [error, setError] = useState<string | null>(null);

  const loadQueue = useCallback(async () => {
    try {
      const data = await apiRequest<{ orders: KitchenOrder[] }>('/api/kitchen/queue');
      setOrders(data.orders);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo cargar la cola de cocina.');
    } finally {
      setInitialLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadQueue();
    const es = new EventSource('/api/staff/events', { withCredentials: true });
    const reload = () => {
      void loadQueue();
    };
    es.onopen = reload;
    es.addEventListener('order.created', reload);
    es.addEventListener('order.updated', reload);
    es.addEventListener('order.status_changed', reload);
    return () => es.close();
  }, [loadQueue]);

  const updateStatus = async (orderId: string, status: 'in_preparing' | 'ready') => {
    try {
      await apiRequest(`/api/staff/orders/${orderId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await loadQueue();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo actualizar el pedido.');
    }
  };

  const acceptOrder = async (orderId: string) => {
    try {
      await apiRequest(`/api/kitchen/orders/${orderId}/accept`, { method: 'POST' });
      await loadQueue();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo aceptar el pedido.');
    }
  };

  const visible = orders.filter((o) => filter === 'all' || o.status === filter);

  if (initialLoading) {
    return (
      <StaffShell>
        <StaffScreenSkeleton title="Cargando la cola de cocina" />
      </StaffShell>
    );
  }

  return (
    <StaffShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="h-11 w-11 rounded-2xl bg-[#FFF3EE] text-[#E85D2A] inline-flex items-center justify-center">
              <ChefHat className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-2xl font-bold">Cola de cocina</h1>
              <p className="text-xs text-[#5A5D62]">
                Los pedidos llegan aquí directamente · Actualización en tiempo real
              </p>
            </div>
          </div>

          <div className="flex max-w-full gap-1.5 overflow-x-auto rounded-2xl border border-[#E5E3DF] bg-white p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {(['all', 'pending', 'accepted', 'in_preparing', 'ready'] as const).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`min-h-[42px] shrink-0 rounded-xl px-3 text-xs font-semibold cursor-pointer ${
                  filter === key ? 'bg-[#1C1D1F] text-white' : 'text-[#5A5D62]'
                }`}
              >
                {key === 'all' ? 'Todos' : ORDER_STATUS_LABEL[key]}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {error}
          </div>
        )}

        {visible.length === 0 ? (
          <div className="koma-card rounded-3xl p-10 text-center text-sm text-[#5A5D62]">
            No hay comandas pendientes en esta vista.
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {visible.map((order) => (
              <article key={order.id} className="koma-card rounded-3xl p-5 flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-display text-base font-bold">{order.folio}</span>
                    <span className="inline-flex items-center gap-1 text-xs text-[#5A5D62]">
                      <Clock className="h-3.5 w-3.5" />
                      {formatTimeAgo(order.created_at)}
                    </span>
                  </div>

                  <span className="inline-flex rounded-full bg-[#F3F2F0] px-2.5 py-1 text-[11px] font-semibold text-[#52525B]">
                    {order.service_type === 'takeaway' ? 'PARA LLEVAR' : 'COMER AQUÍ'}
                  </span>

                  <span
                    className={`inline-block rounded-full px-3 py-1 text-xs font-semibold ${
                      order.status === 'pending'
                        ? 'bg-[#FFF3EE] text-[#C94A1C]'
                        : order.status === 'accepted'
                        ? 'bg-[#FFF3EE] text-[#C94A1C]'
                        : order.status === 'in_preparing'
                          ? 'bg-[#D97706]/10 text-[#D97706]'
                          : 'bg-[#16A34A]/10 text-[#16A34A]'
                    }`}
                  >
                      {order.status === 'pending' ? 'Nuevo · por aceptar' : ORDER_STATUS_LABEL[order.status]}
                  </span>

                  <ul className="space-y-1.5 border-t border-[#E5E3DF] pt-3 text-sm">
                    {order.items?.map((item) => (
                      <li key={item.id}>
                        <span className="font-bold">{item.quantity}×</span> {item.product_name}
                        {item.notes && (
                          <p className="text-xs text-[#E85D2A] ml-5">Nota: {item.notes}</p>
                        )}
                      </li>
                    ))}
                  </ul>

                  {order.notes && (
                    <p className="rounded-xl bg-[#F3F2F0] p-2.5 text-xs text-[#1C1D1F]">
                      Obs: {order.notes}
                    </p>
                  )}
                </div>

                {order.status === 'pending' && (
                  <button
                    type="button"
                    onClick={() => void acceptOrder(order.id)}
                    className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-2xl bg-[#E85D2A] text-white text-sm font-semibold hover:bg-[#D24E1E] cursor-pointer"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Aceptar pedido
                  </button>
                )}

                {order.status === 'accepted' && (
                  <button
                    type="button"
                    onClick={() => updateStatus(order.id, 'in_preparing')}
                    className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-2xl bg-[#E85D2A] text-white text-sm font-semibold hover:bg-[#D24E1E] cursor-pointer"
                  >
                    <Flame className="h-4 w-4" />
                    Iniciar preparación
                  </button>
                )}

                {order.status === 'in_preparing' && (
                  <button
                    type="button"
                    onClick={() => updateStatus(order.id, 'ready')}
                    className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-2xl bg-[#16A34A] text-white text-sm font-semibold hover:bg-[#15803D] cursor-pointer transition-colors"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Marcar listo
                  </button>
                )}
              </article>
            ))}
          </div>
        )}
      </div>
    </StaffShell>
  );
}
