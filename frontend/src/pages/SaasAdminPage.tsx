import { useCallback, useEffect, useState } from 'react';
import { StaffShell } from '../components/StaffShell';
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

export function SaasAdminPage() {
  const [metrics, setMetrics] = useState<PlatformMetrics | null>(null);
  const [plans, setPlans] = useState<PlanRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [mRes, pRes] = await Promise.all([
        apiRequest<{ metrics: PlatformMetrics }>('/api/platform/metrics'),
        apiRequest<{ plans: PlanRow[] }>('/api/platform/plans'),
      ]);
      setMetrics(mRes.metrics);
      setPlans(pRes.plans);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Error cargando panel SaaS.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <StaffShell>
      <div className="space-y-6">
        <h1 className="font-display text-2xl font-bold">Panel SaaS Koma</h1>
        {error && (
          <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {error}
          </div>
        )}

        {metrics && (
          <div className="grid gap-4 sm:grid-cols-4">
            <div className="koma-card rounded-2xl p-4">
              <p className="text-xs text-[#5A5D62]">Restaurantes totales</p>
              <p className="font-display text-2xl font-bold mt-1">{metrics.total_restaurants}</p>
            </div>
            <div className="koma-surface-card rounded-2xl p-4">
              <p className="text-xs text-[#52525B]">Activos</p>
              <p className="font-display text-2xl font-bold mt-1 text-[#16A34A]">
                {metrics.active_restaurants}
              </p>
            </div>
            <div className="koma-card rounded-2xl p-4">
              <p className="text-xs text-[#5A5D62]">Pendientes</p>
              <p className="font-display text-2xl font-bold mt-1">{metrics.pending_restaurants}</p>
            </div>
            <div className="koma-card rounded-2xl p-4">
              <p className="text-xs text-[#5A5D62]">Usuarios</p>
              <p className="font-display text-2xl font-bold mt-1">{metrics.total_users}</p>
            </div>
          </div>
        )}

        <div className="koma-card rounded-3xl p-5 space-y-3">
          <h2 className="font-display text-base font-bold">Planes de suscripción</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {plans.map((p) => (
              <div key={p.id} className="rounded-2xl border border-[#E5E3DF] p-4 space-y-1">
                <p className="font-bold text-sm">{p.name}</p>
                <p className="text-xs text-[#5A5D62]">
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
