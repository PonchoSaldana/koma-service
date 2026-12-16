/// <reference types="vite/client" />

export class ApiError extends Error {
  public readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

const GENERIC_ERROR_BY_STATUS: Record<number, string> = {
  400: 'Revisa los datos ingresados e intenta nuevamente.',
  401: 'Tu sesión expiró o no tienes acceso. Inicia sesión nuevamente.',
  403: 'No cuentas con permisos para realizar esta acción.',
  404: 'No se encontró el recurso solicitado.',
  409: 'La operación entra en conflicto con el estado actual.',
  429: 'Demasiadas solicitudes. Espera un momento antes de intentar de nuevo.',
};

const API_BASE_URL =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/+$/, '') || '';

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const targetUrl = path.startsWith('http') ? path : `${API_BASE_URL}${path}`;

  const res = await fetch(targetUrl, {
    ...options,
    headers,
    credentials: 'include',
  });

  let data: Record<string, unknown> | null = null;
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    data = await res.json().catch(() => null);
  }

  if (!res.ok) {
    const safeMsg =
      (data && typeof data.message === 'string' && data.message) ||
      GENERIC_ERROR_BY_STATUS[res.status] ||
      'No se pudo procesar la solicitud. Intenta nuevamente.';
    throw new ApiError(safeMsg, res.status);
  }

  return data as T;
}

export function sanitizeUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://') || trimmed.startsWith('/')) {
    return trimmed;
  }
  return null;
}
