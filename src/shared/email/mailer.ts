import nodemailer from 'nodemailer';
import { AppError } from '../errors';

export interface VerificationEmailInput {
  email: string;
  fullName: string;
  token: string;
}

function getAppBaseUrl(): URL | null {
  const value = process.env.APP_BASE_URL?.trim();
  if (!value) return null;
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol)) return null;
    if (process.env.NODE_ENV === 'production' && url.protocol !== 'https:') return null;
    return url;
  } catch {
    return null;
  }
}

export function isVerificationEmailConfigured(): boolean {
  const hasSmtpAuth = Boolean(process.env.SMTP_USER) && Boolean(process.env.SMTP_PASSWORD);
  const partialSmtpAuth = Boolean(process.env.SMTP_USER) !== Boolean(process.env.SMTP_PASSWORD);
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_FROM && getAppBaseUrl()) &&
    (!partialSmtpAuth || hasSmtpAuth);
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[char] || char);
}

export async function sendVerificationEmail(input: VerificationEmailInput): Promise<void> {
  if (!isVerificationEmailConfigured()) {
    throw new AppError('El envío de correo no está configurado. Revisa SMTP y APP_BASE_URL.', 503);
  }

  const port = Number.parseInt(process.env.SMTP_PORT || '587', 10);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new AppError('SMTP_PORT no es válido.', 503);
  }

  const appBaseUrl = getAppBaseUrl()!;
  const verificationUrl = new URL('/verificar-email', appBaseUrl);
  verificationUrl.searchParams.set('token', input.token);
  const firstName = input.fullName.trim().split(/\s+/)[0] || 'ahí';
  const safeName = escapeHtml(firstName);
  const safeUrl = escapeHtml(verificationUrl.toString());
  const smtpUser = process.env.SMTP_USER?.trim();
  const smtpPassword = process.env.SMTP_PASSWORD;

  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: process.env.SMTP_SECURE === 'true' || port === 465,
    ...(smtpUser && smtpPassword ? { auth: { user: smtpUser, pass: smtpPassword } } : {}),
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });

  await transporter.sendMail({
    from: process.env.SMTP_FROM,
    to: input.email,
    subject: 'Verifica tu correo para activar Koma',
    text: `Hola ${firstName},\n\nConfirma tu correo para activar tu cuenta de Koma: ${verificationUrl}\n\nEste enlace vence en 24 horas. Si no solicitaste el registro, ignora este mensaje.`,
    html: `<!doctype html><html lang="es"><body style="margin:0;background:#f9f8f6;font-family:Arial,sans-serif;color:#18181b"><main style="max-width:560px;margin:32px auto;padding:32px;background:#fff;border:1px solid #e5e4e0;border-radius:24px"><h1 style="font-size:24px;margin:0 0 16px">Confirma tu correo</h1><p>Hola ${safeName},</p><p>Confirma que este correo te pertenece para activar tu cuenta de Koma.</p><p style="margin:28px 0"><a href="${safeUrl}" style="display:inline-block;padding:14px 22px;border-radius:12px;background:#e85d2a;color:#fff;text-decoration:none;font-weight:bold">Verificar correo</a></p><p style="font-size:13px;color:#52525b">El enlace vence en 24 horas. Si no solicitaste esta cuenta, ignora este mensaje.</p></main></body></html>`,
  });
}
