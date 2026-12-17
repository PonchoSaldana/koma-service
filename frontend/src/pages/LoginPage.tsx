import { FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { useAuth, StaffRole } from '../context/AuthContext';
import { apiRequest, ApiError } from '../lib/api';
import { KomaLogo } from '../components/KomaLogo';
import { PasswordInput } from '../components/PasswordInput';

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

  const [mode, setMode] = useState<'owner' | 'employee'>('owner');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [resendingVerification, setResendingVerification] = useState(false);
  const [verificationResent, setVerificationResent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const restaurant = await login(identifier, password);
      navigate(HOME_BY_ROLE[restaurant.role] || '/admin', { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo iniciar sesión.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    setResendingVerification(true);
    setVerificationResent(false);
    try {
      await apiRequest('/api/public/auth/resend-verification', {
        method: 'POST',
        body: JSON.stringify({ email: identifier }),
      });
      setVerificationResent(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo reenviar el enlace. Inténtalo de nuevo.');
    } finally {
      setResendingVerification(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F9F8F6] flex flex-col justify-center px-4 py-10 sm:px-6 text-[#18181B]">
      <div className="mx-auto w-full max-w-md space-y-6">
        <div className="flex items-center justify-between">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-sm font-medium text-[#52525B] hover:text-[#18181B]"
          >
            <ArrowLeft className="h-4 w-4" />
            Inicio
          </Link>
          <KomaLogo variant="principal" className="h-12 w-auto object-contain" />
        </div>

        <form onSubmit={handleSubmit} className="koma-card rounded-3xl p-6 sm:p-8 space-y-5">
          <div className="space-y-3">
            <h1 className="font-display text-2xl font-bold">Iniciar sesión</h1>

            <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-[#F9F8F6] p-1 border border-[#E5E4E0]">
              <button
                type="button"
                onClick={() => {
                  setMode('owner');
                  setIdentifier('');
                  setError(null);
                }}
                className={`min-h-[38px] rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
                  mode === 'owner'
                    ? 'bg-[#18181B] text-white'
                    : 'text-[#52525B] hover:text-[#18181B]'
                }`}
              >
                Restaurante
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('employee');
                  setIdentifier('');
                  setError(null);
                }}
                className={`min-h-[38px] rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
                  mode === 'employee'
                    ? 'bg-[#E85D2A] text-white'
                    : 'text-[#52525B] hover:text-[#18181B]'
                }`}
              >
                Entrar como empleado
              </button>
            </div>

            <p className="text-xs text-[#52525B]">
              {mode === 'employee'
                ? 'Ingresa el usuario y contraseña que te dio el encargado del restaurante.'
                : 'Acceso con tu correo y contraseña.'}
            </p>
          </div>

          {error && (
            <div className="space-y-2 rounded-2xl border border-[#DC2626]/25 bg-[#DC2626]/10 px-4 py-3 text-sm text-[#DC2626]">
              <p role="alert">{error}</p>
              {mode === 'owner' && error.toLowerCase().includes('verificar tu correo') && (
                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => void handleResendVerification()}
                    disabled={resendingVerification || !identifier.includes('@')}
                    className="font-bold underline underline-offset-2 disabled:opacity-50"
                  >
                    {resendingVerification ? 'Enviando enlace…' : 'Reenviar enlace de verificación'}
                  </button>
                  {verificationResent && <p role="status" className="text-xs">Si hay una cuenta pendiente para ese correo, enviaremos un enlace nuevo.</p>}
                </div>
              )}
            </div>
          )}

          <div>
            <label htmlFor="identifier" className="block text-sm font-medium mb-1">
              {mode === 'employee' ? 'Usuario del empleado' : 'Correo electrónico'}
            </label>
            <input
              id="identifier"
              type={mode === 'employee' ? 'text' : 'email'}
              required
              autoComplete="username"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder={mode === 'employee' ? 'ej. carlos_mesero' : 'nombre@restaurante.com'}
              className="w-full min-h-[44px] rounded-xl border border-[#E5E4E0] bg-white px-3.5 text-sm focus:border-[#E85D2A] focus:outline-none"
            />
          </div>

          <PasswordInput
            id="password"
            label="Contraseña"
            value={password}
            onChange={setPassword}
            autoComplete="current-password"
          />

          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-2xl bg-[#E85D2A] px-5 py-3 text-base font-semibold text-white hover:bg-[#C94A1C] disabled:opacity-60 transition-colors cursor-pointer"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            Entrar
          </button>

          {mode === 'owner' && (
            <p className="text-center text-xs text-[#52525B]">
              ¿Aún no tienes restaurante?{' '}
              <Link to="/registro" className="font-semibold text-[#E85D2A] hover:underline">
                Regístrate aquí
              </Link>
            </p>
          )}
        </form>
      </div>
    </div>
  );
}
