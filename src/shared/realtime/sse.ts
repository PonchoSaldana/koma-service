import { Response } from 'express';
import { randomUUID } from 'crypto';

export type RealtimeEventType =
  | 'order.created'
  | 'order.updated'
  | 'order.status_changed'
  | 'bill.requested'
  | 'bill.status_changed'
  | 'table.session_changed'
  | 'product.availability_changed';

export interface RealtimeEvent {
  id: string;
  type: RealtimeEventType;
  restaurant_id: string;
  session_id?: string;
  payload: Record<string, unknown>;
  timestamp: string;
}

interface SseClient {
  id: string;
  restaurantId: string;
  sessionId?: string;
  res: Response;
}

const clients = new Map<string, SseClient>();

/**
 * Registra una conexión SSE aislada por restaurant_id (y opcionalmente session_id para clientes).
 */
export function registerSseClient(
  res: Response,
  restaurantId: string,
  sessionId?: string
): string {
  const id = randomUUID();

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  res.write(`event: connected\ndata: ${JSON.stringify({ client_id: id })}\n\n`);

  clients.set(id, { id, restaurantId, sessionId, res });

  const heartbeat = setInterval(() => {
    if (!clients.has(id)) {
      clearInterval(heartbeat);
      return;
    }
    try {
      res.write(': keep-alive\n\n');
    } catch {
      clearInterval(heartbeat);
      clients.delete(id);
    }
  }, 25000);

  res.on('close', () => {
    clearInterval(heartbeat);
    clients.delete(id);
  });

  return id;
}

/**
 * Publica un evento únicamente a los clientes suscritos al mismo restaurant_id.
 * Si el suscriptor es un cliente de mesa (sessionId definido), solo recibe eventos
 * de su propia sesión o eventos globales del menú (disponibilidad de productos).
 */
export function emitTenantEvent(
  restaurantId: string,
  type: RealtimeEventType,
  payload: Record<string, unknown>,
  sessionId?: string
): void {
  const event: RealtimeEvent = {
    id: randomUUID(),
    type,
    restaurant_id: restaurantId,
    session_id: sessionId,
    payload,
    timestamp: new Date().toISOString(),
  };

  const serialized = `id: ${event.id}\nevent: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;

  for (const [id, client] of clients.entries()) {
    if (client.restaurantId !== restaurantId) continue;

    // Aislamiento entre mesas/sesiones para clientes
    if (client.sessionId) {
      const isGlobalMenuEvent = type === 'product.availability_changed';
      if (!isGlobalMenuEvent && sessionId && client.sessionId !== sessionId) {
        continue;
      }
      if (!isGlobalMenuEvent && !sessionId) {
        continue;
      }
    }

    try {
      client.res.write(serialized);
    } catch {
      clients.delete(id);
    }
  }
}

export function getConnectedSseCount(restaurantId?: string): number {
  if (!restaurantId) return clients.size;
  let count = 0;
  for (const client of clients.values()) {
    if (client.restaurantId === restaurantId) count++;
  }
  return count;
}
