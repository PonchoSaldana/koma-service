import { withTenantContext, assertTenantContext, withTransaction, query } from './shared/db/connection';
import { runWithRestaurant } from './shared/middleware/tenant-middleware';

async function main() {
  console.log('SaaS Restaurantes - Backend Node.js + TypeScript + PostgreSQL RLS');
  console.log('Iniciando verificación de conexión...');

  try {
    // Verificar conexión a la base de datos
    const result = await query('SELECT version() AS version, current_database() AS database');
    console.log('Conectado a PostgreSQL:', result.rows[0].database);
    console.log('Versión:', result.rows[0].version);

    // Verificar que RLS está habilitado en tablas de tenant
    const rlsCheck = await query(`
      SELECT schemaname, tablename, rowsecurity
      FROM pg_tables
      WHERE schemaname = 'public'
        AND tablename IN ('restaurants', 'tables', 'orders', 'bills', 'payments')
      ORDER BY tablename
    `);
    console.log('\nEstado de RLS en tablas de tenant:');
    for (const row of rlsCheck.rows) {
      console.log(`  ${row.tablename}: RLS = ${row.rowsecurity ? 'HABILITADO' : 'DESHABILITADO'}`);
    }

    // Ejemplo de uso del contexto de tenant (requiere un restaurant_id real)
    console.log('\nEjemplo de runWithRestaurant:');
    console.log('  Este patrón se usa en todos los endpoints de restaurante:');
    console.log('    runWithRestaurant(restaurantId, async (client) => {');
    console.log('      // Todas las consultas aquí están aisladas por RLS');
    console.log('      const ctx = await assertTenantContext(client);');
    console.log('      console.log("Contexto de tenant:", ctx);');
    console.log('    });');

    console.log('\nBackend listo. Esperando conexiones...');
  } catch (error) {
    console.error('Error al iniciar el backend:', error);
    process.exit(1);
  }
}

main();
