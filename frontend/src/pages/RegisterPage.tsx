import { FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Clock, ArrowLeft, Loader2, MailCheck, RotateCw } from 'lucide-react';
import { apiRequest, ApiError } from '../lib/api';
import { KomaLogo } from '../components/KomaLogo';
import { PasswordInput, isStrongPassword } from '../components/PasswordInput';

export function RegisterPage() {
  const navigate = useNavigate();
  const [step, setStep] = useState<'form' | 'pending'>('form');
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [emailSent, setEmailSent] = useState(false);
  const [verificationToken, setVerificationToken] = useState<string | null>(null);
  const [resendMessage, setResendMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [restaurantName, setRestaurantName] = useState('');
  const [restaurantEmail, setRestaurantEmail] = useState('');
  const [address, setAddress] = useState('');
  const [currency, setCurrency] = useState('MXN');
  const [ownerFullName, setOwnerFullName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerPassword, setOwnerPassword] = useState('');

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!isStrongPassword(ownerPassword)) {
      setError('Completa todos los requisitos de seguridad de la contraseña.');
      return;
    }

    setLoading(true);
    try {
      const result = await apiRequest<{ email_sent?: boolean; verification_token?: string }>('/api/public/restaurants/register', {
        method: 'POST',
        body: JSON.stringify({
          restaurant_name: restaurantName,
          restaurant_email: restaurantEmail.trim() || undefined,
          address: address.trim() || undefined,
          currency,
          timezone: 'America/Mexico_City',
          owner_full_name: ownerFullName,
          owner_email: ownerEmail,
          owner_password: ownerPassword,
        }),
      });
      setEmailSent(result.email_sent === true);
      setVerificationToken(result.verification_token || null);
      setStep('pending');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo completar el registro.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    setResending(true);
    setResendMessage(null);
    try {
      const result = await apiRequest<{ message: string }>('/api/public/auth/resend-verification', {
        method: 'POST',
        body: JSON.stringify({ email: ownerEmail }),
      });
      setResendMessage(result.message);
    } catch (err) {
      setResendMessage(err instanceof ApiError ? err.message : 'No se pudo reenviar el correo. Inténtalo de nuevo.');
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F9F8F6] px-4 py-8 sm:px-6 text-[#18181B]">
      <div className="mx-auto max-w-xl space-y-6">
        <div className="flex items-center justify-between">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-sm font-medium text-[#52525B] hover:text-[#18181B]"
          >
            <ArrowLeft className="h-4 w-4" />
            Volver al inicio
          </Link>
          <KomaLogo variant="principal" className="h-12 w-auto object-contain" />
        </div>

        <div className="koma-card rounded-3xl p-6 sm:p-8">
          {step === 'form' && (
            <form onSubmit={handleRegister} className="space-y-5">
              <div>
                <h1 className="font-display text-2xl font-bold text-[#18181B]">
                  Registra tu restaurante en Koma
                </h1>
                <p className="mt-1 text-sm text-[#52525B]">
                  Te enviaremos un enlace al correo del propietario para confirmar la cuenta antes de iniciar sesión.
                </p>
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-2xl border border-[#DC2626]/25 bg-[#DC2626]/10 px-4 py-3 text-sm text-[#DC2626]"
                >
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
                    className="w-full min-h-[44px] rounded-xl border border-[#E5E4E0] bg-white px-3.5 text-sm focus:border-[#E85D2A] focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="restaurantEmail" className="block text-sm font-medium mb-1">
                    Correo del negocio <span className="text-[#52525B] font-normal">(opcional)</span>
                  </label>
                  <input
                    id="restaurantEmail"
                    type="email"
                    value={restaurantEmail}
                    onChange={(e) => setRestaurantEmail(e.target.value)}
                    placeholder="contacto@restaurante.com"
                    className="w-full min-h-[44px] rounded-xl border border-[#E5E4E0] bg-white px-3.5 text-sm focus:border-[#E85D2A] focus:outline-none"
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
                    className="w-full min-h-[44px] rounded-xl border border-[#E5E4E0] bg-white px-3.5 text-sm focus:border-[#E85D2A] focus:outline-none"
                  >
                    <option value="MXN">MXN (Peso mexicano)</option>
                    <option value="USD">USD (Dólar)</option>
                    <option value="COP">COP (Peso colombiano)</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="address" className="block text-sm font-medium mb-1">
                    Dirección <span className="text-[#52525B] font-normal">(opcional)</span>
                  </label>
                  <input
                    id="address"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Av. Reforma 123, CDMX"
                    className="w-full min-h-[44px] rounded-xl border border-[#E5E4E0] bg-white px-3.5 text-sm focus:border-[#E85D2A] focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2 border-t border-[#E5E4E0] pt-4">
                  <p className="text-sm font-semibold text-[#18181B]">Cuenta del propietario</p>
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
                    className="w-full min-h-[44px] rounded-xl border border-[#E5E4E0] bg-white px-3.5 text-sm focus:border-[#E85D2A] focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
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
                    className="w-full min-h-[44px] rounded-xl border border-[#E5E4E0] bg-white px-3.5 text-sm focus:border-[#E85D2A] focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <PasswordInput
                    id="ownerPassword"
                    label="Contraseña"
                    value={ownerPassword}
                    onChange={setOwnerPassword}
                    autoComplete="new-password"
                    showStrengthChecklist
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-2xl bg-[#E85D2A] px-5 py-3 text-base font-semibold text-white hover:bg-[#C94A1C] disabled:opacity-60 transition-colors cursor-pointer"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                Enviar solicitud de registro
              </button>
            </form>
          )}

          {step === 'pending' && (
            <div className="text-center space-y-4 py-4">
              <div className={`mx-auto inline-flex h-14 w-14 items-center justify-center rounded-full ${emailSent ? 'bg-emerald-50 text-emerald-600' : 'bg-[#FFF3EE] text-[#E85D2A]'}`}>
                {emailSent ? <MailCheck className="h-7 w-7" /> : <Clock className="h-7 w-7" />}
              </div>
              <h1 className="font-display text-2xl font-bold">{emailSent ? 'Revisa tu correo' : 'Confirma tu correo'}</h1>
              <p className="text-sm text-[#52525B] max-w-md mx-auto leading-relaxed">
                Registramos <strong>{restaurantName}</strong> para <strong>{ownerEmail}</strong>. {emailSent
                  ? 'Abre el enlace que te enviamos para verificar el correo. El enlace vence en 24 horas.'
                  : 'Necesitas verificar el correo del propietario para activar el acceso.'}
              </p>
              {verificationToken && (
                <Link
                  to={`/verificar-email?token=${encodeURIComponent(verificationToken)}`}
                  className="mx-auto inline-flex min-h-11 items-center justify-center rounded-xl bg-[#FFF3EE] px-4 text-sm font-semibold text-[#C94A1C] hover:bg-[#FFE7DC]"
                >
                  Verificar correo de desarrollo
                </Link>
              )}
              {!verificationToken && (
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => void handleResendVerification()}
                    disabled={resending}
                    className="mx-auto inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#E5E4E0] bg-white px-4 text-sm font-semibold text-[#18181B] hover:bg-[#F9F8F6] disabled:opacity-60"
                  >
                    {resending ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCw className="h-4 w-4" />}
                    Reenviar correo de verificación
                  </button>
                  {resendMessage && <p role="status" className="text-xs text-[#52525B]">{resendMessage}</p>}
                </div>
              )}
              <button
                type="button"
                onClick={() => navigate('/login')}
                className="min-h-[48px] inline-flex items-center justify-center rounded-2xl bg-[#18181B] px-6 py-3 text-sm font-semibold text-white hover:bg-black cursor-pointer"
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
