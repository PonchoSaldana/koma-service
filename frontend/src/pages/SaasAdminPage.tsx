import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, PauseCircle, PlayCircle, Mail, Phone, Building2, MessageSquareText, CircleCheck } from 'lucide-react';
import { StaffShell } from '../components/StaffShell';
import { StaffScreenSkeleton } from '../components/Skeleton';
import { apiRequest, ApiError } from '../lib/api';
import { formatCurrency } from '../lib/format';

interface PlatformMetrics {
  total_restaurants: number;
  active_restaurants: number;
  pending_restaurants: number;
  suspended_restaurants: number;
  total_users: number;
}

interface PlanRow {
  id: string;
  code: string;
  name: string;
  price_monthly_cents: number;
  max_tables: number | null;
  max_workers: number | null;
  max_products: number | null;
}

interface PlatformRestaurant {
  id: string;
  name: string;
  email: string;
  slug: string;
  status: 'pending' | 'active' | 'suspended' | 'cancelled';
  currency: string;
  plan_name: string;
  subscription_status: string;
  created_at: string;
}

interface ContactMessage {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  restaurant_name: string | null;
  message: string;
  status: 'new' | 'read' | 'closed';
  created_at: string;
}

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  pending: {
    label: 'Pendiente de alta',
    cls: 'bg-[#D97706]/10 text-[#D97706] border border-[#D97706]/25',
  },
  active: {
    label: 'Activo',
    cls: 'bg-[#16A34A]/10 text-[#16A34A] border border-[#16A34A]/25',
  },
  suspended: {
    label: 'Pausado (falta de pago)',
    cls: 'bg-[#DC2626]/10 text-[#DC2626] border border-[#DC2626]/25',
  },
  cancelled: {
    label: 'Cancelado',
    cls: 'bg-[#52525B]/10 text-[#52525B] border border-[#52525B]/25',
  },
};

export function SaasAdminPage() {
  const [initialLoading, setInitialLoading] = useState(true);
  const [metrics, setMetrics] = useState<PlatformMetrics | null>(null);
  const [plans, setPlans] = useState<PlanRow[]>([]);
  const [restaurants, setRestaurants] = useState<PlatformRestaurant[]>([]);
  const [contactMessages, setContactMessages] = useState<ContactMessage[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [mRes, pRes, rRes, cRes] = await Promise.all([
        apiRequest<{ metrics: PlatformMetrics }>('/api/platform/metrics'),
        apiRequest<{ plans: PlanRow[] }>('/api/platform/plans'),
        apiRequest<{ restaurants: PlatformRestaurant[] }>('/api/platform/restaurants'),
        apiRequest<{ messages: ContactMessage[] }>('/api/platform/contact-messages'),
      ]);
      setMetrics(mRes.metrics);
      setPlans(pRes.plans);
      setRestaurants(rRes.restaurants);
      setContactMessages(cRes.messages);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Error cargando panel SaaS.');
    } finally {
      setInitialLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const changeStatus = async (id: string, status: 'active' | 'suspended') => {
    try {
      await apiRequest(`/api/platform/restaurants/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setFeedback(
        status === 'active'
          ? 'Cuenta activada correctamente.'
          : 'Cuenta pausada por falta de pago.'
      );
      window.setTimeout(() => setFeedback(null), 3500);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo cambiar el estado.');
    }
  };

  const updateContactMessage = async (id: string, status: ContactMessage['status']) => {
    try {
      await apiRequest(`/api/platform/contact-messages/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setFeedback(status === 'closed' ? 'Consulta cerrada.' : 'Consulta marcada como leída.');
      window.setTimeout(() => setFeedback(null), 3500);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo actualizar la consulta.');
    }
  };

  if (initialLoading) {
    return (
      <StaffShell>
        <StaffScreenSkeleton title="Cargando el panel SaaS" />
      </StaffShell>
    );
  }

  return (
    <StaffShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-bold">Panel Superadmin Koma</h1>
            <p className="text-xs text-[#52525B]">
              Alta de restaurantes registrados y control de cuentas por pago
            </p>
          </div>
          {feedback && (
            <div className="rounded-xl bg-[#18181B] text-white px-4 py-2 text-xs font-semibold">
              {feedback}
            </div>
          )}
        </div>

        {error && (
          <div className="rounded-2xl border border-[#DC2626]/25 bg-[#DC2626]/10 px-4 py-3 text-sm text-[#DC2626]">
            {error}
          </div>
        )}

        {metrics && (
          <div className="grid gap-4 sm:grid-cols-4">
            <div className="koma-surface-card rounded-2xl p-4">
              <p className="text-xs text-[#52525B]">Restaurantes totales</p>
              <p className="font-display text-2xl font-bold mt-1">{metrics.total_restaurants}</p>
            </div>
            <div className="koma-surface-card rounded-2xl p-4">
              <p className="text-xs text-[#52525B]">Activos</p>
              <p className="font-display text-2xl font-bold mt-1 text-[#16A34A]">
                {metrics.active_restaurants}
              </p>
            </div>
            <div className="koma-surface-card rounded-2xl p-4">
              <p className="text-xs text-[#52525B]">Pendientes de alta</p>
              <p className="font-display text-2xl font-bold mt-1 text-[#D97706]">
                {metrics.pending_restaurants}
              </p>
            </div>
            <div className="koma-surface-card rounded-2xl p-4">
              <p className="text-xs text-[#52525B]">Pausados</p>
              <p className="font-display text-2xl font-bold mt-1 text-[#DC2626]">
                {metrics.suspended_restaurants}
              </p>
            </div>
          </div>
        )}

        <section aria-labelledby="contact-inbox-title" className="koma-card space-y-4 rounded-3xl p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MessageSquareText className="h-5 w-5 text-[#E85D2A]" />
              <h2 id="contact-inbox-title" className="font-display text-base font-bold">Mensajes de contacto</h2>
            </div>
            <span className="rounded-full bg-[#FFF3EE] px-3 py-1 text-xs font-bold text-[#C94A1C]">
              {contactMessages.filter((message) => message.status === 'new').length} nuevos
            </span>
          </div>

          {contactMessages.length === 0 ? (
            <p className="rounded-2xl bg-[#F9F8F6] px-4 py-6 text-center text-sm text-[#71717A]">Aún no hay mensajes. Las consultas del formulario aparecerán aquí.</p>
          ) : (
            <div className="grid gap-3 lg:grid-cols-2">
              {contactMessages.map((message) => (
                <article key={message.id} className={`space-y-3 rounded-2xl border p-4 ${message.status === 'new' ? 'border-[#E85D2A]/35 bg-[#FFF9F6]' : 'border-[#E5E4E0] bg-white'}`}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-bold text-sm">{message.full_name}</p>
                      <p className="mt-0.5 text-[11px] text-[#71717A]">{new Date(message.created_at).toLocaleString('es-MX')}</p>
                    </div>
                    <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase ${message.status === 'new' ? 'bg-[#FFF3EE] text-[#C94A1C]' : message.status === 'read' ? 'bg-blue-50 text-blue-700' : 'bg-emerald-50 text-emerald-700'}`}>
                      {message.status === 'new' ? 'Nuevo' : message.status === 'read' ? 'Leído' : 'Cerrado'}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#52525B]">
                    <a className="inline-flex items-center gap-1 hover:text-[#C94A1C]" href={`mailto:${message.email}`}><Mail className="h-3.5 w-3.5" />{message.email}</a>
                    {message.phone && <a className="inline-flex items-center gap-1 hover:text-[#C94A1C]" href={`tel:${message.phone}`}><Phone className="h-3.5 w-3.5" />{message.phone}</a>}
                    {message.restaurant_name && <span className="inline-flex items-center gap-1"><Building2 className="h-3.5 w-3.5" />{message.restaurant_name}</span>}
                  </div>
                  <p className="whitespace-pre-wrap break-words rounded-xl bg-[#F9F8F6] p-3 text-sm leading-6 text-[#3F3F46]">{message.message}</p>
                  <div className="flex flex-wrap gap-2">
                    {message.status === 'new' && (
                      <button type="button" onClick={() => void updateContactMessage(message.id, 'read')} className="min-h-9 rounded-lg border border-[#E5E4E0] px-3 text-xs font-semibold hover:bg-[#F9F8F6]">Marcar como leído</button>
                    )}
                    {message.status !== 'closed' && (
                      <button type="button" onClick={() => void updateContactMessage(message.id, 'closed')} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#18181B] px-3 text-xs font-semibold text-white hover:bg-black"><CircleCheck className="h-3.5 w-3.5" />Cerrar consulta</button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        {/* Listado de restaurantes para dar de alta o pausar */}
        <div className="koma-card rounded-3xl p-5 space-y-4">
          <h2 className="font-display text-base font-bold">
            Restaurantes ({restaurants.length})
          </h2>

          {restaurants.length === 0 ? (
            <p className="text-sm text-[#52525B]">No hay restaurantes registrados todavía.</p>
          ) : (
            <div className="divide-y divide-[#E5E4E0]">
              {restaurants.map((r) => {
                const badge = STATUS_BADGE[r.status] || STATUS_BADGE.pending;
                return (
                  <div
                    key={r.id}
                    className="py-3.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-bold text-sm text-[#18181B]">{r.name}</p>
                        <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badge.cls}`}>
                          {badge.label}
                        </span>
                      </div>
                      <p className="text-xs text-[#52525B] mt-0.5">
                        {r.email} · Plan {r.plan_name} · Registro:{' '}
                        {new Date(r.created_at).toLocaleDateString('es-MX')}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      {r.status === 'pending' && (
                        <button
                          type="button"
                          onClick={() => changeStatus(r.id, 'active')}
                          className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white px-3.5 text-xs font-semibold cursor-pointer"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Dar de alta
                        </button>
                      )}
                      {r.status === 'active' && (
                        <button
                          type="button"
                          onClick={() => changeStatus(r.id, 'suspended')}
                          className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-[#DC2626]/30 text-[#DC2626] hover:bg-[#DC2626]/10 px-3.5 text-xs font-semibold cursor-pointer"
                        >
                          <PauseCircle className="h-3.5 w-3.5" />
                          Pausar por falta de pago
                        </button>
                      )}
                      {r.status === 'suspended' && (
                        <button
                          type="button"
                          onClick={() => changeStatus(r.id, 'active')}
                          className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white px-3.5 text-xs font-semibold cursor-pointer"
                        >
                          <PlayCircle className="h-3.5 w-3.5" />
                          Reactivar cuenta
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="koma-card rounded-3xl p-5 space-y-3">
          <h2 className="font-display text-base font-bold">Planes de suscripción</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {plans.map((p) => (
              <div key={p.id} className="rounded-2xl border border-[#E5E4E0] p-4 space-y-1">
                <p className="font-bold text-sm">{p.name}</p>
                <p className="text-xs text-[#52525B]">
                  {formatCurrency(p.price_monthly_cents / 100)} / mes · Mesas: {p.max_tables ?? '∞'} ·
                  Equipo: {p.max_workers ?? '∞'}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </StaffShell>
  );
}
