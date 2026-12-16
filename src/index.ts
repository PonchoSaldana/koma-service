import dotenv from 'dotenv';
import { query } from './shared/db/connection';
import { createApp } from './app';

dotenv.config();

async function main() {
  const port = parseInt(process.env.PORT || '3000', 10);

  console.log('Koma SaaS - Backend Node.js + TypeScript + PostgreSQL RLS');

  const app = createApp();
  app.listen(port, '0.0.0.0', () => {
    console.log(`Servidor escuchando en http://0.0.0.0:${port}`);
  });

  try {
    const result = await query('SELECT version() AS version, current_database() AS database');
    console.log('Conectado a PostgreSQL:', result.rows[0].database);
  } catch (error) {
    console.error(
      'Advertencia: no se pudo conectar a PostgreSQL al arrancar (verifica DATABASE_URL / DB_HOST):',
      error instanceof Error ? error.message : error
    );
  }
}

main();
