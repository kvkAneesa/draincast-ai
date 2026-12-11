import { Router, Request, Response, NextFunction } from 'express';
import { AuditLog } from '../models/AuditLog';
import { Device } from '../models/Device';
import { User } from '../models/User';
import { requireAuth, requireRoles } from '../middleware/auth';
import { sendSuccess } from '../utils/apiResponse';
import { env } from '../config/env';
import { getDatabaseMode } from '../config/database';

const router = Router();

router.get(
  '/',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'MUNICIPAL_ADMIN', 'TECHNICAL_OPERATOR'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const filter: Record<string, unknown> = {};
      if (req.query.outcome && req.query.outcome !== 'ALL') filter.outcome = req.query.outcome;
      if (req.query.action) filter.action = req.query.action;

      const [logs, totalUsers, activeDevices, deniedCount] = await Promise.all([
        AuditLog.find(filter).sort({ createdAt: -1 }).limit(120).lean(),
        User.countDocuments(),
        Device.countDocuments(),
        AuditLog.countDocuments({ outcome: 'DENIED' }),
      ]);

      return sendSuccess(res, {
        securityPosture: {
          rbacEnforced: true,
          jwtExpiry: env.jwtExpiresIn,
          bcryptRounds: env.bcryptRounds,
          helmetHeadersEnabled: true,
          rateLimitingEnabled: true,
          deviceApiKeysHashed: true,
          uploadValidationEnabled: true,
          databaseMode: getDatabaseMode(),
          totalUsers,
          registeredDevices: activeDevices,
          deniedAccessEvents: deniedCount,
        },
        logs,
      });
    } catch (err) {
      return next(err);
    }
  }
);

export default router;
