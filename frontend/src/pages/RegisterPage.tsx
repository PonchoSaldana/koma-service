import { FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CheckCircle2, ArrowLeft, Loader2 } from 'lucide-react';
import { apiRequest, ApiError } from '../lib/api';
import { KomaLogo } from '../components/KomaLogo';

export function RegisterPage() {
  const navigate = useNavigate();
  const [step, setStep] = useState<'form' | 'verify' | 'done'>('form');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [restaurantName, setRestaurantName] = useState('');
  const [restaurantEmail, setRestaurantEmail] = useState('');
  const [address, setAddress] = useState('');
  const [currency, setCurrency] = useState('MXN');
  const [timezone, setTimezone] = useState('America/Mexico_City');
  const [ownerFullName, setOwnerFullName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerPassword, setOwnerPassword] = useState('');

  const [verificationToken, setVerificationToken] = useState('');

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{
        status: string;
        verification_token?: string;
      }>('/api/public/restaurants/register', {
        method: 'POST',
        body: JSON.stringify({
          restaurant_name: restaurantName,
          restaurant_email: restaurantEmail,
          address: address || undefined,
          currency,
          timezone,
          owner_full_name: ownerFullName,
          owner_email: ownerEmail,
          owner_password: ownerPassword,
        }),
      });
      if (res.verification_token) {
        setVerificationToken(res.verification_token);
      }
      setStep('verify');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo completar el registro.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerify = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await apiRequest('/api/public/auth/verify-email', {
        method: 'POST',
        body: JSON.stringify({ token: verificationToken }),
      });
      setStep('done');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Token de verificación inválido.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F9F8F6] px-4 py-8 sm:px-6 text-[#18181B]">
      <div className="mx-auto max-w-xl space-y-6">
        <div className="flex items-center justify-between">
          <Link to="/" className="inline-flex items-center gap-2 text-sm font-medium text-[#52525B] hover:text-[#18181B]">
            <ArrowLeft className="h-4 w-4" />
            Volver al inicio
          </Link>
          <div className="overflow-hidden">
            <KomaLogo variant="principal" className="h-20 -my-4 w-auto object-contain" />
          </div>
        </div>

        <div className="koma-card rounded-3xl p-6 sm:p-8">
          {step === 'form' && (
            <form onSubmit={handleRegister} className="space-y-5">
              <div>
                <h1 className="font-display text-2xl font-bold text-[#1C1D1F]">
                  Registra tu restaurante en Koma
                </h1>
                <p className="mt-1 text-sm text-[#5A5D62]">
                  Incluye 14 días de prueba. Necesitarás verificar tu correo para activar el salón.
                </p>
              </div>

              {error && (
                <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
                  {error}
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label htmlFor="restaurantName" className="block text-sm font-medium mb-1">
                    Nombre del restaurante
                  </label>
                  <input
                    id="restaurantName"
                    required
                    minLength={2}
                    value={restaurantName}
                    onChange={(e) => setRestaurantName(e.target.value)}
                    placeholder="Ej. Taquería El Sol"
                    className="w-full min-h-[44px] rounded-xl border border-[#E5E3DF] bg-white px-3.5 text-sm focus:border-[#E85D2A] focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="restaurantEmail" className="block text-sm font-medium mb-1">
                    Correo del negocio
                  </label>
                  <input
                    id="restaurantEmail"
                    type="email"
                    required
                    value={restaurantEmail}
                    onChange={(e) => setRestaurantEmail(e.target.value)}
                    placeholder="contacto@restaurante.com"
                    className="w-full min-h-[44px] rounded-xl border border-[#E5E3DF] bg-white px-3.5 text-sm focus:border-[#E85D2A] focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="currency" className="block text-sm font-medium mb-1">
                    Moneda
                  </label>
                  <select
                    id="currency"
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-[#E5E3DF] bg-white px-3.5 text-sm focus:border-[#E85D2A] focus:outline-none"
                  >
                    <option value="MXN">MXN (Peso mexicano)</option>
                    <option value="USD">USD (Dólar)</option>
                    <option value="COP">COP (Peso colombiano)</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="address" className="block text-sm font-medium mb-1">
                    Dirección (opcional)
                  </label>
                  <input
                    id="address"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Av. Reforma 123, CDMX"
                    className="w-full min-h-[44px] rounded-xl border border-[#E5E3DF] bg-white px-3.5 text-sm focus:border-[#E85D2A] focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2 border-t border-[#E5E3DF] pt-4">
                  <p className="text-sm font-semibold text-[#1C1D1F]">Cuenta del propietario</p>
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="ownerFullName" className="block text-sm font-medium mb-1">
                    Nombre completo
                  </label>
                  <input
                    id="ownerFullName"
                    required
                    minLength={2}
                    value={ownerFullName}
                    onChange={(e) => setOwnerFullName(e.target.value)}
                    placeholder="Juan Pérez"
                    className="w-full min-h-[44px] rounded-xl border border-[#E5E3DF] bg-white px-3.5 text-sm focus:border-[#E85D2A] focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="ownerEmail" className="block text-sm font-medium mb-1">
                    Correo de acceso
                  </label>
                  <input
                    id="ownerEmail"
                    type="email"
                    required
                    value={ownerEmail}
                    onChange={(e) => setOwnerEmail(e.target.value)}
                    placeholder="juan@restaurante.com"
                    className="w-full min-h-[44px] rounded-xl border border-[#E5E3DF] bg-white px-3.5 text-sm focus:border-[#E85D2A] focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="ownerPassword" className="block text-sm font-medium mb-1">
                    Contraseña (mín. 8 caracteres)
                  </label>
                  <input
                    id="ownerPassword"
                    type="password"
                    required
                    minLength={8}
                    value={ownerPassword}
                    onChange={(e) => setOwnerPassword(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-[#E5E3DF] bg-white px-3.5 text-sm focus:border-[#E85D2A] focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-2xl bg-[#E85D2A] px-5 py-3 text-base font-semibold text-white hover:bg-[#C94A1C] disabled:opacity-60 transition-colors cursor-pointer"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                Crear restaurante
              </button>
            </form>
          )}

          {step === 'verify' && (
            <form onSubmit={handleVerify} className="space-y-5">
              <div>
                <h1 className="font-display text-2xl font-bold">Verifica tu correo</h1>
                <p className="mt-1 text-sm text-[#5A5D62]">
                  Ingresa el token de verificación para activar <strong>{restaurantName}</strong>.
                </p>
              </div>

              {error && (
                <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
                  {error}
                </div>
              )}

              <div>
                <label htmlFor="verifToken" className="block text-sm font-medium mb-1">
                  Token de verificación
                </label>
                <input
                  id="verifToken"
                  required
                  value={verificationToken}
                  onChange={(e) => setVerificationToken(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-[#E5E3DF] bg-white px-3.5 text-sm font-mono focus:border-[#E85D2A] focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-2xl bg-[#E85D2A] px-5 py-3 text-base font-semibold text-white hover:bg-[#D24E1E] disabled:opacity-60 cursor-pointer"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                Activar restaurante
              </button>
            </form>
          )}

          {step === 'done' && (
            <div className="text-center space-y-4 py-4">
              <div className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                <CheckCircle2 className="h-7 w-7" />
              </div>
              <h1 className="font-display text-2xl font-bold">Restaurante activado</h1>
              <p className="text-sm text-[#5A5D62]">
                Ya puedes iniciar sesión con tu cuenta de propietario para configurar tu menú y mesas.
              </p>
              <button
                type="button"
                onClick={() => navigate('/login')}
                className="min-h-[48px] inline-flex items-center justify-center rounded-2xl bg-[#1C1D1F] px-6 py-3 text-sm font-semibold text-white hover:bg-black cursor-pointer"
              >
                Ir a iniciar sesión
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
