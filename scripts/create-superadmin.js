require('dotenv').config();
const bcrypt = require('bcryptjs');
const { Pool } = require('pg');

async function main() {
  const email = (process.argv[2] || process.env.SUPERADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.argv[3] || process.env.SUPERADMIN_PASSWORD || '';
  const fullName = process.argv[4] || process.env.SUPERADMIN_NAME || 'Superadmin Koma';

  if (!email || !password || password.length < 8) {
    console.error('Uso: node scripts/create-superadmin.js <email> <password_min_8> [nombre]');
    process.exit(1);
  }

  const connectionString = process.env.DB_ADMIN_DATABASE_URL || process.env.DATABASE_URL;
  const parsed = connectionString ? new URL(connectionString) : null;
  const sslMode = parsed?.searchParams.get('sslmode');
  const useSsl = process.env.DB_SSL === 'true' || sslMode === 'require' || sslMode === 'verify-full';
  const pool = new Pool({
    ...(connectionString ? { connectionString } : {}),
    host: process.env.DB_ADMIN_HOST || process.env.DB_HOST || parsed?.hostname || 'localhost',
    port: parseInt(process.env.DB_ADMIN_PORT || process.env.DB_PORT || parsed?.port || '5432', 10),
    user:
      process.env.DB_ADMIN_USER ||
      (parsed ? decodeURIComponent(parsed.username) : undefined) ||
      process.env.DB_USER ||
      'saas_restaurants',
    password:
      process.env.DB_ADMIN_PASSWORD ||
      (parsed ? decodeURIComponent(parsed.password) : undefined) ||
      process.env.DB_PASSWORD ||
      'change_me_in_production',
    database:
      process.env.DB_ADMIN_NAME ||
      process.env.DB_NAME ||
      (parsed ? decodeURIComponent(parsed.pathname.replace(/^\//, '')) : 'saas_restaurants'),
    ssl: useSsl ? { rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED === 'true' } : undefined,
  });

  try {
    const hash = await bcrypt.hash(password, 12);
    const userRes = await pool.query(
      `INSERT INTO users (email, password_hash, full_name, email_verified_at)
       VALUES ($1, $2, $3, NOW())
       ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash, updated_at = NOW()
       RETURNING id, email`,
      [email, hash, fullName]
    );

    const userId = userRes.rows[0].id;
    await pool.query(
      `INSERT INTO platform_admins (user_id, is_active)
       VALUES ($1, TRUE)
       ON CONFLICT (user_id) DO UPDATE SET is_active = TRUE, updated_at = NOW()`,
      [userId]
    );

    console.log(`Superadmin configurado: ${userRes.rows[0].email}`);
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error('Error:', err.message);
  process.exit(1);
});
