import http from 'http';
import dotenv from 'dotenv';
import { Pool } from 'pg';
import { createApp } from '../../src/app';
import { closeSharedPool } from '../../src/shared/db/connection';
import { resetRateLimiters } from '../../src/shared/middleware/rate-limit';

dotenv.config();

const adminPool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432', 10),
  user: process.env.DB_ADMIN_USER || process.env.DB_USER || 'saas_restaurants',
  password: process.env.DB_ADMIN_PASSWORD || process.env.DB_PASSWORD || 'change_me_in_production',
  database: process.env.DB_NAME || 'saas_restaurants',
});

let server: http.Server;
let baseUrl: string;
let createdRestaurantId: string | null = null;
const ownerEmail = 'sec-e2e-owner@test.com';

beforeAll(async () => {
  process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'test_secret_at_least_32_characters_long';
  process.env.DB_USER = process.env.DB_APP_USER || 'saas_app';
  process.env.DB_PASSWORD = process.env.DB_APP_PASSWORD || 'change_me_in_production';
  process.env.RATE_LIMIT_LOGIN_MAX = '5';
  process.env.BCRYPT_SALT_ROUNDS = '12';

  resetRateLimiters();
  const app = createApp();
  server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address() as { port: number };
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

afterAll(async () => {
  if (server) {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
  await closeSharedPool();

  const client = await adminPool.connect();
  try {
    await client.query('BEGIN');
    if (createdRestaurantId) {
      await client.query(`DELETE FROM audit_logs WHERE restaurant_id = $1`, [createdRestaurantId]);
      await client.query(`DELETE FROM restaurants WHERE id = $1`, [createdRestaurantId]);
    }
    await client.query(`DELETE FROM users WHERE email = $1`, [ownerEmail]);
    await client.query('COMMIT');
  } finally {
    client.release();
    await adminPool.end();
  }
});

describe('Seguridad Web (web-security-guard) y Flujo HTTP End-to-End', () => {
  let verificationToken: string;
  let staffCookie: string;
  let productId: string;
  let qrToken: string;

  it('incluye cabeceras de seguridad HTTP (CSP, X-Frame-Options: DENY, nosniff)', async () => {
    const res = await fetch(`${baseUrl}/health`);
    expect(res.status).toBe(200);
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('content-security-policy')).toContain("default-src 'self'");
  });

  it('bloquea login mientras el restaurante está pending y lo permite tras verificar email (cookie HttpOnly)', async () => {
    const regRes = await fetch(`${baseUrl}/api/public/restaurants/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        restaurant_name: 'Resto Seguridad HTTP',
        restaurant_email: 'sec@resto.test',
        owner_email: ownerEmail,
        owner_password: 'StrongPassword123!',
        owner_full_name: 'Ana Segura',
      }),
    });
    expect(regRes.status).toBe(201);
    const regData: any = await regRes.json();
    createdRestaurantId = regData.restaurant_id;
    verificationToken = regData.verification_token;

    // Antes de verificar email: login bloqueado con 403
    const blockedLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: ownerEmail, password: 'StrongPassword123!' }),
    });
    expect(blockedLogin.status).toBe(403);

    // Verificar email
    const verifRes = await fetch(`${baseUrl}/api/public/auth/verify-email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: verificationToken }),
    });
    expect(verifRes.status).toBe(200);

    // Login exitoso con cookie HttpOnly + SameSite=Strict
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: ownerEmail, password: 'StrongPassword123!' }),
    });
    expect(loginRes.status).toBe(200);
    const setCookie = loginRes.headers.get('set-cookie') || '';
    expect(setCookie).toContain('staff_token=');
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Strict');
    staffCookie = setCookie.split(';')[0];
  });

  it('valida UUIDs (400 en lugar de 500) y bloquea URLs javascript: en productos', async () => {
    const badIdRes = await fetch(`${baseUrl}/api/admin/tables/no-es-uuid`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: staffCookie,
      },
      body: JSON.stringify({ name: 'Mesa X' }),
    });
    expect(badIdRes.status).toBe(400);

    const xssImgRes = await fetch(`${baseUrl}/api/admin/products`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: staffCookie,
      },
      body: JSON.stringify({
        name: 'Taco Malicioso',
        price: 50,
        image_url: 'javascript:alert(1)',
      }),
    });
    expect(xssImgRes.status).toBe(400);
  });

  it('permite configurar restaurant_settings (HU-5.2), capturar costo (D11) y reflejarlo en pedidos y reporte', async () => {
    const settingsRes = await fetch(`${baseUrl}/api/admin/settings`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: staffCookie,
      },
      body: JSON.stringify({ receipt_footer: 'Gracias por su visita' }),
    });
    expect(settingsRes.status).toBe(200);

    const prodRes = await fetch(`${baseUrl}/api/admin/products`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: staffCookie,
      },
      body: JSON.stringify({
        name: 'Sope Especial',
        price: 100,
        image_url: 'https://cdn.example.com/sope.jpg',
      }),
    });
    expect(prodRes.status).toBe(201);
    const prodData: any = await prodRes.json();
    productId = prodData.product.id;

    // Capturar costo en product_cost_history (D11)
    const costRes = await fetch(`${baseUrl}/api/admin/products/${productId}/cost`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: staffCookie,
      },
      body: JSON.stringify({ cost_amount: 35, source: 'compra' }),
    });
    expect(costRes.status).toBe(201);

    // Crear mesa + QR
    const tableRes = await fetch(`${baseUrl}/api/admin/tables`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: staffCookie,
      },
      body: JSON.stringify({ name: 'Mesa HTTP 1', code: 'H-01', capacity: 4 }),
    });
    expect(tableRes.status).toBe(201);
    const tableData: any = await tableRes.json();
    qrToken = tableData.qr.token;

    // Cliente escanea QR y crea pedido -> cost_snapshot se copia automáticamente
    const scanRes = await fetch(`${baseUrl}/api/public/qr/${qrToken}/scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ participant_name: 'Cliente HTTP' }),
    });
    expect(scanRes.status).toBe(200);
    const scanData: any = await scanRes.json();

    const orderRes = await fetch(`${baseUrl}/api/client/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${scanData.device_token}`,
      },
      body: JSON.stringify({
        items: [{ product_id: productId, quantity: 2 }],
      }),
    });
    expect(orderRes.status).toBe(201);
    const orderData: any = await orderRes.json();
    expect(Number(orderData.order.items[0].cost_snapshot)).toBe(35);
  });

  it('aplica rate limiting (429) tras múltiples intentos fallidos en /api/auth/login', async () => {
    resetRateLimiters();
    for (let i = 0; i < 5; i++) {
      const r = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: ownerEmail, password: 'WrongPassword!' }),
      });
      expect(r.status).toBe(401);
    }

    const limited = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: ownerEmail, password: 'WrongPassword!' }),
    });
    expect(limited.status).toBe(429);
  });
});
