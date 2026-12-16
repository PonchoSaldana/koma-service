import { z } from 'zod';
import { ValidationError } from '../errors';

const uuidSchema = z.string().uuid();

export function parseUuid(value: unknown, fieldLabel: string = 'id'): string {
  const parsed = uuidSchema.safeParse(value);
  if (!parsed.success) {
    throw new ValidationError(`Identificador inválido (${fieldLabel})`);
  }
  return parsed.data;
}
