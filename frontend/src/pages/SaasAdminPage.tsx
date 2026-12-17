import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, PauseCircle, PlayCircle } from 'lucide-react';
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
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = useCallback(async () => {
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
