import dotenv from 'dotenv';
import { query } from './shared/db/connection';
import { createApp } from './app';

dotenv.config();

async function main() {
  const port = parseInt(process.env.PORT || '3000', 10);

  console.log('SaaS Restaurantes - Backend Node.js + TypeScript + PostgreSQL RLS');
  console.log('Iniciando verificación de conexión...');

  try {
    const result = await query('SELECT version() AS version, current_database() AS database');
    console.log('Conectado a PostgreSQL:', result.rows[0].database);
    console.log('Versión:', result.rows[0].version);

    const app = createApp();
    app.listen(port, () => {
      console.log(`Servidor API escuchando en http://localhost:${port}`);
    });
  } catch (error) {
    console.error('Error al iniciar el backend:', error);
    process.exit(1);
  }
}

main();
