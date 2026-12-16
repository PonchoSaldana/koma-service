import { FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { useAuth, StaffRole } from '../context/AuthContext';
import { ApiError } from '../lib/api';
import { KomaLogo } from '../components/KomaLogo';

const HOME_BY_ROLE: Record<StaffRole, string> = {
  platform_admin: '/saas',
  restaurant_owner: '/admin',
  restaurant_admin: '/admin',
  waiter: '/mesero',
  kitchen: '/cocina',
};

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const restaurant = await login(email, password);
      navigate(HOME_BY_ROLE[restaurant.role] || '/admin', { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo iniciar sesión.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F9F8F6] flex flex-col justify-center px-4 py-10 sm:px-6 text-[#18181B]">
      <div className="mx-auto w-full max-w-md space-y-6">
        <div className="flex items-center justify-between">
          <Link to="/" className="inline-flex items-center gap-2 text-sm font-medium text-[#52525B] hover:text-[#18181B]">
            <ArrowLeft className="h-4 w-4" />
            Inicio
          </Link>
          <div className="overflow-hidden">
            <KomaLogo variant="principal" className="h-20 -my-4 w-auto object-contain" />
          </div>
        </div>

        <form onSubmit={handleSubmit} className="koma-card rounded-3xl p-6 sm:p-8 space-y-5">
          <div>
            <h1 className="font-display text-2xl font-bold">Acceso de personal</h1>
            <p className="mt-1 text-sm text-[#5A5D62]">
              Meseros, cocina y administración de restaurante.
            </p>
          </div>

          {error && (
            <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="email" className="block text-sm font-medium mb-1">
              Correo electrónico
            </label>
            <input
              id="email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nombre@restaurante.com"
              className="w-full min-h-[44px] rounded-xl border border-[#E5E3DF] bg-white px-3.5 text-sm focus:border-[#E85D2A] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="password" className="block text-sm font-medium mb-1">
              Contraseña
            </label>
            <input
              id="password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-[#E5E3DF] bg-white px-3.5 text-sm focus:border-[#E85D2A] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-2xl bg-[#E85D2A] px-5 py-3 text-base font-semibold text-white hover:bg-[#C94A1C] disabled:opacity-60 transition-colors cursor-pointer"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            Entrar
          </button>

          <p className="text-center text-xs text-[#5A5D62]">
            ¿Aún no tienes restaurante?{' '}
            <Link to="/registro" className="font-semibold text-[#E85D2A] hover:underline">
              Regístrate aquí
            </Link>
          </p>
        </form>
      </div>
    </div>
  );
}
