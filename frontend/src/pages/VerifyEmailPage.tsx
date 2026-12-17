import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Loader2, MailCheck, XCircle } from 'lucide-react';
import { KomaLogo } from '../components/KomaLogo';
import { apiRequest, ApiError } from '../lib/api';

type VerificationState = 'loading' | 'success' | 'error';

export function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');
  const [state, setState] = useState<VerificationState>('loading');
  const [message, setMessage] = useState('Estamos confirmando tu correo…');
  const started = useRef(false);

  useEffect(() => {
    if (!token) {
      setState('error');
      setMessage('El enlace no contiene un token de verificación.');
      return;
    }
    if (started.current) return;
    started.current = true;

    void apiRequest<{ verified: boolean }>('/api/public/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ token }),
    })
      .then(() => {
        setState('success');
        setMessage('Tu correo quedó verificado. Ya puedes iniciar sesión en Koma.');
        window.history.replaceState({}, '', '/verificar-email');
      })
      .catch((error) => {
        setState('error');
        setMessage(error instanceof ApiError
          ? error.message
          : 'El enlace no es válido o ya venció. Solicita uno nuevo desde el registro.');
      });
  }, [token]);

  const Icon = state === 'success' ? CheckCircle2 : state === 'error' ? XCircle : Loader2;

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F9F8F6] px-4 py-10 text-[#18181B]">
      <div className="koma-card w-full max-w-md space-y-6 rounded-3xl p-7 text-center sm:p-9">
        <KomaLogo variant="principal" className="mx-auto h-12 w-auto object-contain" />
        <div className={`mx-auto inline-flex h-16 w-16 items-center justify-center rounded-2xl ${state === 'success' ? 'bg-emerald-50 text-emerald-600' : state === 'error' ? 'bg-red-50 text-red-600' : 'bg-[#FFF3EE] text-[#E85D2A]'}`}>
          <Icon className={`h-7 w-7 ${state === 'loading' ? 'animate-spin' : ''}`} />
        </div>
        <div className="space-y-2">
          <h1 className="font-display text-2xl font-bold">
            {state === 'success' ? 'Correo verificado' : state === 'error' ? 'No se pudo verificar' : 'Verificando tu correo'}
          </h1>
          <p role={state === 'error' ? 'alert' : 'status'} className="text-sm leading-6 text-[#52525B]">{message}</p>
        </div>
        {state === 'success' ? (
          <Link to="/login" className="inline-flex min-h-12 w-full items-center justify-center rounded-2xl bg-[#E85D2A] px-5 text-sm font-bold text-white hover:bg-[#C94A1C]">
            Iniciar sesión
          </Link>
        ) : state === 'error' ? (
          <div className="flex flex-col gap-2 sm:flex-row">
            <Link to="/registro" className="inline-flex min-h-12 flex-1 items-center justify-center rounded-2xl bg-[#E85D2A] px-4 text-sm font-bold text-white hover:bg-[#C94A1C]">
              Volver al registro
            </Link>
            <Link to="/login" className="inline-flex min-h-12 flex-1 items-center justify-center rounded-2xl border border-[#E5E4E0] bg-white px-4 text-sm font-semibold hover:bg-[#F9F8F6]">
              Ir a iniciar sesión
            </Link>
          </div>
        ) : (
          <div className="inline-flex items-center justify-center gap-2 text-xs text-[#71717A]">
            <MailCheck className="h-4 w-4" /> El enlace se utiliza una sola vez
          </div>
        )}
      </div>
    </div>
  );
}
