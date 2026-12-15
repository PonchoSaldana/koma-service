#!/usr/bin/env node
/**
 * Script para crear una nueva migración SQL.
 * Uso: npm run migrate:create -- nombre_de_la_migracion
 */

import fs from 'fs';
import path from 'path';

const migrationsDir = path.resolve(__dirname, '../migrations');

function main() {
  const name = process.argv[2];

  if (!name) {
    console.error('Uso: npm run migrate:create -- <nombre_de_la_migracion>');
    process.exit(1);
  }

  // Obtener el número de la próxima migración
  const existing = fs.readdirSync(migrationsDir)
    .filter(f => f.endsWith('.sql'))
    .sort();

  let nextNumber = 1;
  if (existing.length > 0) {
    const last = existing[existing.length - 1];
    const match = last.match(/^(\d+)_/);
    if (match) {
      nextNumber = parseInt(match[1], 10) + 1;
    }
  }

  const paddedNumber = String(nextNumber).padStart(3, '0');
  const fileName = `${paddedNumber}_${name}.sql`;
  const filePath = path.join(migrationsDir, fileName);

  const template = `-- Migración ${paddedNumber}: ${name}
-- Descripción: ${name}

-- Escribir aquí las sentencias SQL de la migración

`;

  fs.writeFileSync(filePath, template);
  console.log(`Migración creada: ${filePath}`);
}

main();
