import { execSync } from 'child_process';
import { Pool } from 'pg';

const dbConfig = {
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432', 10),
  user: process.env.DB_USER || 'saas_restaurants',
  password: process.env.DB_PASSWORD || 'change_me_in_production',
  database: process.env.DB_NAME || 'saas_restaurants',
};

export default async function globalSetup() {
  console.log('\n=== Global Setup: Preparando base de datos de pruebas ===');

  // Verificar que PostgreSQL esté disponible
  const pool = new Pool(dbConfig);
  try {
    await pool.query('SELECT 1');
    console.log('Conexión a PostgreSQL establecida');
  } catch (error) {
    console.error('No se pudo conectar a PostgreSQL:', (error as Error).message);
    console.error('Asegúrese de ejecutar: docker-compose up -d');
    process.exit(1);
  } finally {
    await pool.end();
  }

  // Ejecutar migraciones
  console.log('Ejecutando migraciones...');
  try {
    execSync(`psql -h ${dbConfig.host} -p ${dbConfig.port} -U ${dbConfig.user} -d ${dbConfig.database} -f migrations/001_platform.sql`, {
      stdio: 'inherit',
      env: { ...process.env, PGPASSWORD: dbConfig.password },
    });
    execSync(`psql -h ${dbConfig.host} -p ${dbConfig.port} -U ${dbConfig.user} -d ${dbConfig.database} -f migrations/002_tenant_core.sql`, {
      stdio: 'inherit',
      env: { ...process.env, PGPASSWORD: dbConfig.password },
    });
    execSync(`psql -h ${dbConfig.host} -p ${dbConfig.port} -U ${dbConfig.user} -d ${dbConfig.database} -f migrations/003_rls_policies.sql`, {
      stdio: 'inherit',
      env: { ...process.env, PGPASSWORD: dbConfig.password },
    });
    console.log('Migraciones ejecutadas exitosamente');
  } catch (error) {
    console.error('Error ejecutando migraciones:', error);
    process.exit(1);
  }
}
