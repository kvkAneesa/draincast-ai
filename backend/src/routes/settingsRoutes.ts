import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { SystemSetting } from '../models/SystemSetting';
import { requireAuth, requireRoles } from '../middleware/auth';
import { sendError, sendSuccess } from '../utils/apiResponse';
import { validateWeights } from '../services/riskService';
import { seedDemoData } from '../services/demoSeedService';
import { recordAudit } from '../services/auditService';
import { env } from '../config/env';
import { getDatabaseMode } from '../config/database';

const router = Router();

router.get('/', requireAuth, async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const settings = await SystemSetting.find().sort({ category: 1 }).lean();
    return sendSuccess(res, {
      settings,
      systemInfo: {
        platformName: 'DRAINCAST AI',
        teamName: 'AQUA KAVACHA AI',
        version: '1.0.0',
        nodeEnv: env.nodeEnv,
        databaseMode: getDatabaseMode(),
        demoModeEnabled: env.enableDemoMode,
        aiServiceUrlConfigured: Boolean(env.aiServiceUrl),
      },
    });
  } catch (err) {
    return next(err);
  }
});

const updateSettingSchema = z.object({
  value: z.record(z.unknown()),
});

router.patch(
  '/:key',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'MUNICIPAL_ADMIN'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = updateSettingSchema.parse(req.body);
      const key = String(req.params.key);

      if (key === 'risk_weights') {
        const w = parsed.value as any;
        if (
          !validateWeights({
            W: Number(w.W),
            D: Number(w.D),
            Rf: Number(w.Rf),
            H: Number(w.H),
            C: Number(w.C),
          })
        ) {
          return sendError(res, 'Risk weights must be valid numbers between 0 and 1 summing to 1.0', 400, 'INVALID_WEIGHTS');
        }
      }

      const updated = await SystemSetting.findOneAndUpdate(
        { key },
        { value: parsed.value, updatedByRef: req.user!.userId },
        { new: true }
      );
      if (!updated) return sendError(res, `Setting '${key}' not found`, 404, 'NOT_FOUND');

      await recordAudit({
        action: 'SYSTEM_SETTING_UPDATED',
        actorId: req.user!.userId,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        targetType: 'SETTING',
        targetId: key,
        summary: `Updated system setting '${key}'`,
        ipAddress: req.ip,
      });

      return sendSuccess(res, updated, 'Setting updated');
    } catch (err) {
      return next(err);
    }
  }
);

router.post(
  '/reset-demo',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'MUNICIPAL_ADMIN'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await seedDemoData(true);

      await recordAudit({
        action: 'DEMO_DATA_RESET_BY_ADMIN',
        actorId: req.user!.userId,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        targetType: 'SYSTEM',
        summary: `Admin ${req.user!.email} reset demonstration dataset (production records preserved)`,
        ipAddress: req.ip,
      });

      return sendSuccess(
        res,
        { reset: result.seeded, note: 'Only DEMO_SIMULATED records were refreshed; production records remain untouched.' },
        'Demo data reset successfully'
      );
    } catch (err) {
      return next(err);
    }
  }
);

export default router;
