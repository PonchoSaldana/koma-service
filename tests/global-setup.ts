import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { Pool } from 'pg';

dotenv.config();

const dbConfig = {
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432', 10),
  user: process.env.DB_ADMIN_USER || process.env.DB_USER || 'saas_restaurants',
  password: process.env.DB_ADMIN_PASSWORD || process.env.DB_PASSWORD || 'change_me_in_production',
  database: process.env.DB_NAME || 'saas_restaurants',
};

const MIGRATIONS = [
  '001_platform.sql',
  '002_tenant_core.sql',
  '003_rls_policies.sql',
  '004_session_participants_and_splits.sql',
  '005_menu_catalog.sql',
  '006_onboarding_and_plans.sql',
  '007_platform_admins.sql',
  '008_platform_restaurants_list.sql',
  '009_employee_username.sql',
];

export default async function globalSetup() {
  console.log('\n=== Global Setup: Preparando base de datos de pruebas ===');

  const pool = new Pool(dbConfig);
  try {
    await pool.query('SELECT 1');
    console.log('Conexión a PostgreSQL establecida');

    // Verificar si las migraciones ya fueron aplicadas
    const check = await pool.query(
      `SELECT to_regclass('public.restaurants') AS restaurants_table`
    );

    if (check.rows[0]?.restaurants_table) {
      console.log('Esquema ya existe; omitiendo re-ejecución de migraciones.');
      return;
    }

    console.log('Ejecutando migraciones...');
    for (const file of MIGRATIONS) {
      const sqlPath = path.resolve(process.cwd(), 'migrations', file);
      const sql = fs.readFileSync(sqlPath, 'utf8');
      await pool.query(sql);
      console.log(`  ✓ ${file}`);
    }
    console.log('Migraciones ejecutadas exitosamente');
  } catch (error) {
    console.error('Error preparando la base de datos de pruebas:', (error as Error).message);
    process.exit(1);
  } finally {
    await pool.end();
  }
}
