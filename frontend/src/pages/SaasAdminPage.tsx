import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, ArrowUpRight, CheckCircle2, CircleCheck, Mail, MessageSquareText, PauseCircle, Phone, PlayCircle, RefreshCw, Search, Store, UsersRound, Building2 } from 'lucide-react';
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
  const [contactUnavailable, setContactUnavailable] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [restaurantSearch, setRestaurantSearch] = useState('');

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const [mRes, pRes, rRes] = await Promise.all([
        apiRequest<{ metrics: PlatformMetrics }>('/api/platform/metrics'),
        apiRequest<{ plans: PlanRow[] }>('/api/platform/plans'),
        apiRequest<{ restaurants: PlatformRestaurant[] }>('/api/platform/restaurants'),
      ]);
      setMetrics(mRes.metrics);
      setPlans(pRes.plans);
      setRestaurants(rRes.restaurants);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Error cargando panel SaaS.');
    }

    try {
      const cRes = await apiRequest<{ messages: ContactMessage[] }>('/api/platform/contact-messages');
      setContactMessages(cRes.messages);
      setContactUnavailable(false);
    } catch {
      setContactMessages([]);
      setContactUnavailable(true);
    }

    setInitialLoading(false);
    setRefreshing(false);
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

  const filteredRestaurants = restaurants.filter((restaurant) => {
    const search = restaurantSearch.trim().toLocaleLowerCase('es-MX');
    return !search || `${restaurant.name} ${restaurant.email} ${restaurant.slug}`.toLocaleLowerCase('es-MX').includes(search);
  });

  if (initialLoading) {
    return (
      <StaffShell>
        <StaffScreenSkeleton title="Cargando el panel SaaS" />
      </StaffShell>
    );
  }

  return (
    <StaffShell>
      <div className="space-y-7 pb-8">
        <section className="relative isolate overflow-hidden rounded-[1.75rem] bg-[#18181B] px-5 py-6 text-white shadow-[0_24px_70px_rgba(24,24,27,0.12)] sm:px-8 sm:py-8">
          <div aria-hidden="true" className="absolute -right-20 -top-28 -z-10 h-72 w-72 rounded-full bg-[#E85D2A]/35 blur-3xl" />
          <div aria-hidden="true" className="absolute bottom-[-7rem] right-[26%] -z-10 h-56 w-56 rounded-full bg-[#F08A4B]/15 blur-3xl" />
          <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
            <div className="max-w-2xl">
              <p className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-[#FFD7C7]">
                <Store className="h-3.5 w-3.5" /> Centro de operaciones
              </p>
              <h1 className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">Panel Superadmin</h1>
              <p className="mt-2 max-w-xl text-sm leading-6 text-white/70 sm:text-base">
                Administra altas, suscripciones y solicitudes desde un solo lugar.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {feedback && <div role="status" className="rounded-xl bg-white/10 px-4 py-2.5 text-xs font-semibold text-white">{feedback}</div>}
              <button
                type="button"
                onClick={() => void load()}
                disabled={refreshing}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 text-sm font-semibold text-white transition hover:bg-white/15 disabled:opacity-60"
              >
                <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
                Actualizar
              </button>
            </div>
          </div>
        </section>

        {error && (
          <div className="rounded-2xl border border-[#DC2626]/25 bg-[#DC2626]/10 px-4 py-3 text-sm text-[#DC2626]">
            {error}
          </div>
        )}

        {metrics && (
          <section aria-label="Resumen de restaurantes" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <article className="group rounded-2xl border border-[#E9E5E1] bg-white p-4 shadow-[0_8px_28px_rgba(24,24,27,0.035)] transition hover:-translate-y-0.5 hover:shadow-[0_14px_34px_rgba(24,24,27,0.07)] sm:p-5">
              <div className="flex items-start justify-between"><span className="text-xs font-semibold text-[#71717A]">Restaurantes totales</span><span className="rounded-xl bg-[#F5F4F2] p-2 text-[#52525B]"><Store className="h-4 w-4" /></span></div>
              <p className="mt-4 font-display text-3xl font-extrabold tracking-tight">{metrics.total_restaurants}</p>
              <p className="mt-1 text-[11px] text-[#71717A]">Cuentas registradas en Koma</p>
            </article>
            <article className="group rounded-2xl border border-emerald-100 bg-white p-4 shadow-[0_8px_28px_rgba(24,24,27,0.035)] transition hover:-translate-y-0.5 hover:shadow-[0_14px_34px_rgba(24,24,27,0.07)] sm:p-5">
              <div className="flex items-start justify-between"><span className="text-xs font-semibold text-[#71717A]">Activos</span><span className="rounded-xl bg-emerald-50 p-2 text-emerald-700"><CheckCircle2 className="h-4 w-4" /></span></div>
              <p className="mt-4 font-display text-3xl font-extrabold tracking-tight text-emerald-700">{metrics.active_restaurants}</p>
              <p className="mt-1 text-[11px] text-[#71717A]">Operación habilitada</p>
            </article>
            <article className="group rounded-2xl border border-amber-100 bg-white p-4 shadow-[0_8px_28px_rgba(24,24,27,0.035)] transition hover:-translate-y-0.5 hover:shadow-[0_14px_34px_rgba(24,24,27,0.07)] sm:p-5">
              <div className="flex items-start justify-between"><span className="text-xs font-semibold text-[#71717A]">Pendientes</span><span className="rounded-xl bg-amber-50 p-2 text-amber-700"><UsersRound className="h-4 w-4" /></span></div>
              <p className="mt-4 font-display text-3xl font-extrabold tracking-tight text-amber-700">{metrics.pending_restaurants}</p>
              <p className="mt-1 text-[11px] text-[#71717A]">Necesitan revisión de alta</p>
            </article>
            <article className="group rounded-2xl border border-rose-100 bg-white p-4 shadow-[0_8px_28px_rgba(24,24,27,0.035)] transition hover:-translate-y-0.5 hover:shadow-[0_14px_34px_rgba(24,24,27,0.07)] sm:p-5">
              <div className="flex items-start justify-between"><span className="text-xs font-semibold text-[#71717A]">Pausados</span><span className="rounded-xl bg-rose-50 p-2 text-rose-700"><PauseCircle className="h-4 w-4" /></span></div>
              <p className="mt-4 font-display text-3xl font-extrabold tracking-tight text-rose-700">{metrics.suspended_restaurants}</p>
              <p className="mt-1 text-[11px] text-[#71717A]">Cuentas sin operación</p>
            </article>
          </section>
        )}

        <section aria-labelledby="contact-inbox-title" className="rounded-3xl border border-[#E9E5E1] bg-white p-5 shadow-[0_10px_36px_rgba(24,24,27,0.04)] sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#FFF3EE] text-[#E85D2A]"><MessageSquareText className="h-5 w-5" /></span>
              <div>
                <h2 id="contact-inbox-title" className="font-display text-base font-bold">Mensajes de contacto</h2>
                <p className="mt-0.5 text-xs text-[#71717A]">Consultas recibidas desde la página pública</p>
              </div>
            </div>
            <span className="rounded-full bg-[#FFF3EE] px-3 py-1.5 text-xs font-bold text-[#C94A1C]">
              {contactUnavailable ? 'No disponible' : `${contactMessages.filter((message) => message.status === 'new').length} nuevos`}
            </span>
          </div>

          {contactUnavailable ? (
            <div role="status" className="flex flex-col gap-4 rounded-2xl border border-amber-200 bg-amber-50/80 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5">
              <div className="flex gap-3">
                <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-amber-700 shadow-sm"><AlertTriangle className="h-4 w-4" /></span>
                <div>
                  <p className="text-sm font-bold text-amber-950">La bandeja aún no está configurada en la base de datos</p>
                  <p className="mt-1 max-w-3xl text-xs leading-5 text-amber-900/80">
                    Aplica una sola vez <code className="rounded bg-white/80 px-1.5 py-0.5 font-semibold">migrations/014_platform_contact_messages.sql</code> en PostgreSQL para guardar y mostrar las consultas. El resto del panel y el alta de restaurantes siguen disponibles.
                  </p>
                </div>
              </div>
              <button type="button" onClick={() => void load()} disabled={refreshing} className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-xl border border-amber-300 bg-white px-3.5 text-xs font-bold text-amber-900 transition hover:bg-amber-100 disabled:opacity-60">
                <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />Revisar de nuevo
              </button>
            </div>
          ) : contactMessages.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#E5E4E0] bg-[#FAF9F7] px-4 py-8 text-center">
              <MessageSquareText className="mx-auto h-6 w-6 text-[#A1A1AA]" />
              <p className="mt-2 text-sm font-semibold text-[#3F3F46]">Aún no hay mensajes</p>
              <p className="mt-1 text-xs text-[#71717A]">Las consultas del formulario de contacto aparecerán aquí.</p>
            </div>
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
        <section className="overflow-hidden rounded-3xl border border-[#E9E5E1] bg-white shadow-[0_10px_36px_rgba(24,24,27,0.04)]">
          <div className="flex flex-col gap-4 border-b border-[#F0EEEB] px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div>
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#F5F4F2] text-[#3F3F46]"><Store className="h-5 w-5" /></span>
                <div>
                  <h2 className="font-display text-base font-bold">Restaurantes</h2>
                  <p className="mt-0.5 text-xs text-[#71717A]">Revisa solicitudes y administra el acceso a Koma.</p>
                </div>
              </div>
            </div>
            <div className="flex flex-col gap-2 min-[440px]:flex-row">
              <div className="relative min-w-0 flex-1 sm:w-64 sm:flex-none">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A1A1AA]" />
                <input value={restaurantSearch} onChange={(event) => setRestaurantSearch(event.target.value)} placeholder="Buscar restaurante…" aria-label="Buscar restaurante" className="min-h-10 w-full rounded-xl border border-[#E9E5E1] bg-[#FAF9F7] pl-9 pr-3 text-xs outline-none transition focus:border-[#E85D2A] focus:bg-white" />
              </div>
              <span className="inline-flex min-h-10 items-center justify-center rounded-xl bg-[#F5F4F2] px-3.5 text-xs font-bold text-[#52525B]">{restaurants.length} cuentas</span>
            </div>
          </div>

          {restaurants.length === 0 ? (
            <div className="px-5 py-10 text-center sm:px-6">
              <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FAF9F7] text-[#A1A1AA]"><Store className="h-5 w-5" /></span>
              <p className="mt-3 text-sm font-semibold text-[#3F3F46]">Todavía no hay restaurantes</p>
              <p className="mt-1 text-xs text-[#71717A]">Cuando alguien complete el registro, su solicitud aparecerá aquí.</p>
            </div>
          ) : filteredRestaurants.length === 0 ? (
            <p className="px-6 py-8 text-center text-sm text-[#71717A]">No encontramos restaurantes con esa búsqueda.</p>
          ) : (
            <div className="divide-y divide-[#F0EEEB] px-5 sm:px-6">
              {filteredRestaurants.map((r) => {
                const badge = STATUS_BADGE[r.status] || STATUS_BADGE.pending;
                return (
                  <div
                    key={r.id}
                    className="flex flex-wrap items-center justify-between gap-4 py-4"
                  >
                    <div className="min-w-[min(100%,18rem)] flex-1">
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
                      <p className="mt-1 text-[11px] text-[#A1A1AA]">Suscripción: {r.subscription_status} · Identificador: {r.slug}</p>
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
        </section>

        <section className="rounded-3xl border border-[#E9E5E1] bg-white p-5 shadow-[0_10px_36px_rgba(24,24,27,0.04)] sm:p-6">
          <div className="mb-4 flex items-center gap-2.5">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#FFF3EE] text-[#E85D2A]"><ArrowUpRight className="h-5 w-5" /></span>
            <div>
              <h2 className="font-display text-base font-bold">Planes de suscripción</h2>
              <p className="mt-0.5 text-xs text-[#71717A]">Precios y límites configurados en la plataforma.</p>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {plans.map((p) => (
              <div key={p.id} className="rounded-2xl border border-[#E9E5E1] bg-[#FAF9F7] p-4 transition hover:border-[#E85D2A]/30 hover:bg-white">
                <div className="flex items-start justify-between gap-2"><p className="font-bold text-sm">{p.name}</p><span className="rounded-full bg-white px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-[#71717A]">{p.code}</span></div>
                <p className="mt-3 font-display text-xl font-extrabold">{formatCurrency(p.price_monthly_cents / 100)}<span className="ml-1 text-xs font-medium text-[#71717A]">/ mes</span></p>
                <p className="text-xs text-[#52525B]">
                  Mesas: {p.max_tables ?? '∞'} ·
                  Equipo: {p.max_workers ?? '∞'}
                </p>
              </div>
            ))}
          </div>
          {plans.length === 0 && <p className="rounded-2xl border border-dashed border-[#E5E4E0] px-4 py-6 text-center text-sm text-[#71717A]">No se encontraron planes disponibles.</p>}
        </section>
      </div>
    </StaffShell>
  );
}
