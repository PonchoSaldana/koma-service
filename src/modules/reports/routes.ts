import { Router, Request, Response, NextFunction } from 'express';
import { runWithRestaurant } from '../../shared/middleware/tenant-middleware';
import { requireStaffAuth } from '../../shared/middleware/auth-middleware';
import { ValidationError } from '../../shared/errors';
import { getFinancialReport } from './repository';
import { listAuditLogs } from '../audit/audit_logs/repository';

export const reportsRouter = Router();

/**
 * GET /api/admin/reports/financial?from=ISO&to=ISO
 * Reporte financiero diferenciado del restaurante (HU-6.1, D11).
 */
reportsRouter.get(
  '/api/admin/reports/financial',
  requireStaffAuth(['restaurant_owner', 'restaurant_admin']),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const fromStr = typeof req.query.from === 'string' ? req.query.from : undefined;
      const toStr = typeof req.query.to === 'string' ? req.query.to : undefined;

      const from = fromStr ? new Date(fromStr) : undefined;
      const to = toStr ? new Date(toStr) : undefined;

      if ((from && Number.isNaN(from.getTime())) || (to && Number.isNaN(to.getTime()))) {
        throw new ValidationError('Formato de fecha inválido (use ISO 8601)');
      }

      const staff = req.staffContext!;
      const report = await runWithRestaurant(staff.restaurant_id, (client) =>
        getFinancialReport(client, { from, to })
      );

      res.status(200).json({ report });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/admin/audit-logs?action=...&entity_type=...&limit=50
 * Consulta de registros de auditoría del restaurante (HU-8.1).
 */
reportsRouter.get(
  '/api/admin/audit-logs',
  requireStaffAuth(['restaurant_owner', 'restaurant_admin']),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const staff = req.staffContext!;
      const action = typeof req.query.action === 'string' ? req.query.action : undefined;
      const entityType = typeof req.query.entity_type === 'string' ? req.query.entity_type : undefined;
      const limit = typeof req.query.limit === 'string' ? parseInt(req.query.limit, 10) : 50;

      const logs = await runWithRestaurant(staff.restaurant_id, (client) =>
        listAuditLogs(client, {
          action,
          entityType,
          limit: Number.isFinite(limit) ? limit : 50,
        })
      );

      res.status(200).json({ logs });
    } catch (error) {
      next(error);
    }
  }
);

export default reportsRouter;
