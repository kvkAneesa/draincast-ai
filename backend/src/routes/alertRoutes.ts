import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { Alert } from '../models/Alert';
import { requireAuth, requireRoles } from '../middleware/auth';
import { sendError, sendSuccess } from '../utils/apiResponse';
import { recordAudit } from '../services/auditService';
import { emitRealtimeEvent } from '../sockets/socketServer';

const router = Router();

router.get('/', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const filter: Record<string, unknown> = {};
    const dataMode = (req.query.dataMode as string) || 'all';
    if (dataMode === 'production') filter.isDemo = false;
    if (dataMode === 'demo') filter.isDemo = true;
    if (req.query.severity && req.query.severity !== 'ALL') filter.severity = req.query.severity;
    if (req.query.status && req.query.status !== 'ALL') filter.status = req.query.status;
    if (req.query.source && req.query.source !== 'ALL') filter.source = req.query.source;
    if (req.query.drainCode) filter.drainCode = String(req.query.drainCode).toUpperCase();

    const alerts = await Alert.find(filter)
      .populate('acknowledgedBy', 'name role')
      .populate('assignedTo', 'name role department')
      .populate('resolvedBy', 'name role')
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    return sendSuccess(res, alerts);
  } catch (err) {
    return next(err);
  }
});

router.patch(
  '/:id/acknowledge',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'MUNICIPAL_ADMIN', 'FIELD_OFFICER', 'TECHNICAL_OPERATOR'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const alert = await Alert.findById(req.params.id);
      if (!alert) return sendError(res, 'Alert not found', 404, 'NOT_FOUND');

      alert.status = 'ACKNOWLEDGED';
      alert.acknowledgedBy = req.user!.userId as any;
      alert.acknowledgedAt = new Date();
      await alert.save();

      emitRealtimeEvent('alert:updated', alert, alert.drainCode);
      await recordAudit({
        action: 'ALERT_ACKNOWLEDGED',
        actorId: req.user!.userId,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        targetType: 'ALERT',
        targetId: alert.alertId,
        summary: `Acknowledged alert ${alert.alertId}`,
        ipAddress: req.ip,
      });

      return sendSuccess(res, alert, 'Alert acknowledged');
    } catch (err) {
      return next(err);
    }
  }
);

router.patch(
  '/:id/assign',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'MUNICIPAL_ADMIN'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { assignedTo } = z.object({ assignedTo: z.string().min(1) }).parse(req.body);
      const alert = await Alert.findById(req.params.id);
      if (!alert) return sendError(res, 'Alert not found', 404, 'NOT_FOUND');

      alert.assignedTo = assignedTo as any;
      alert.status = 'ASSIGNED';
      await alert.save();

      emitRealtimeEvent('alert:updated', alert, alert.drainCode);
      await recordAudit({
        action: 'ALERT_ASSIGNED',
        actorId: req.user!.userId,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        targetType: 'ALERT',
        targetId: alert.alertId,
        summary: `Assigned alert ${alert.alertId} to officer ${assignedTo}`,
        ipAddress: req.ip,
      });

      return sendSuccess(res, alert, 'Alert assigned');
    } catch (err) {
      return next(err);
    }
  }
);

router.patch(
  '/:id/resolve',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'MUNICIPAL_ADMIN', 'FIELD_OFFICER', 'TECHNICAL_OPERATOR'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { resolutionNote } = z
        .object({ resolutionNote: z.string().min(3).max(500).optional() })
        .parse(req.body || {});
      const alert = await Alert.findById(req.params.id);
      if (!alert) return sendError(res, 'Alert not found', 404, 'NOT_FOUND');

      alert.status = 'RESOLVED';
      alert.resolvedBy = req.user!.userId as any;
      alert.resolvedAt = new Date();
      alert.resolutionNote = resolutionNote || 'Resolved by authorised operator';
      await alert.save();

      emitRealtimeEvent('alert:updated', alert, alert.drainCode);
      await recordAudit({
        action: 'ALERT_RESOLVED',
        actorId: req.user!.userId,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        targetType: 'ALERT',
        targetId: alert.alertId,
        summary: `Resolved alert ${alert.alertId}`,
        ipAddress: req.ip,
      });

      return sendSuccess(res, alert, 'Alert resolved');
    } catch (err) {
      return next(err);
    }
  }
);

export default router;
