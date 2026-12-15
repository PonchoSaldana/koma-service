import { PoolClient } from 'pg';
import { withTenantContext } from '../db/connection';
import { UnauthorizedError, ForbiddenError } from '../errors';

/**
 * Obtiene el restaurant_id de un usuario autenticado basado en su membresía activa.
 * En una implementación real con Express, esto vendría del JWT decodificado.
 */
export async function getRestaurantIdForUser(
  client: PoolClient,
  userId: string
): Promise<string> {
  const result = await client.query(
    `SELECT restaurant_id FROM restaurant_memberships
     WHERE user_id = $1 AND is_active = TRUE
     LIMIT 1`,
    [userId]
  );

  if (result.rows.length === 0) {
    throw new UnauthorizedError('El usuario no tiene membresía activa en ningún restaurante');
  }

  return result.rows[0].restaurant_id;
}

/**
 * Ejecuta una operación dentro del contexto de un restaurante específico.
 * Esta es la función principal que debe usarse en todos los endpoints de restaurante.
 *
 * @param restaurantId - UUID del restaurante (contexto de tenant)
 * @param operation - Función que recibe un PoolClient con el contexto de tenant ya establecido
 */
export async function runWithRestaurant<T>(
  restaurantId: string,
  operation: (client: PoolClient) => Promise<T>
): Promise<T> {
  return withTenantContext(restaurantId, operation);
}

/**
 * Valida que un usuario pertenece al restaurante dado antes de ejecutar una operación.
 * Esto evita que un usuario acceda a datos de un restaurante del cual no es miembro.
 */
export async function validateUserRestaurantAccess(
  client: PoolClient,
  userId: string,
  restaurantId: string
): Promise<void> {
  const result = await client.query(
    `SELECT 1 FROM restaurant_memberships
     WHERE user_id = $1 AND restaurant_id = $2 AND is_active = TRUE
     LIMIT 1`,
    [userId, restaurantId]
  );

  if (result.rows.length === 0) {
    throw new ForbiddenError('El usuario no tiene acceso a este restaurante');
  }
}

export default {
  getRestaurantIdForUser,
  runWithRestaurant,
  validateUserRestaurantAccess,
};
