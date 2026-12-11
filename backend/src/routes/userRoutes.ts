import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { User } from '../models/User';
import { requireAuth, requireRoles } from '../middleware/auth';
import { sendError, sendSuccess } from '../utils/apiResponse';
import { USER_ROLES } from '../types/common';
import { recordAudit } from '../services/auditService';

const router = Router();

router.get(
  '/',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'MUNICIPAL_ADMIN', 'FIELD_OFFICER', 'TECHNICAL_OPERATOR'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const roleFilter = req.query.role as string | undefined;
      const filter: Record<string, unknown> = {};
      if (roleFilter && USER_ROLES.includes(roleFilter as any)) {
        filter.role = roleFilter;
      }

      const users = await User.find(filter)
        .select('name email role department isActive isDemo lastLoginAt createdAt')
        .sort({ createdAt: -1 })
        .lean();

      return sendSuccess(
        res,
        users.map((u) => ({
          id: String(u._id),
          name: u.name,
          email: u.email,
          role: u.role,
          department: u.department,
          isActive: u.isActive,
          isDemo: u.isDemo,
          lastLoginAt: u.lastLoginAt,
          createdAt: u.createdAt,
        }))
      );
    } catch (err) {
      return next(err);
    }
  }
);

const updateProfileSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  department: z.string().max(100).optional(),
  phone: z.string().max(30).optional(),
});

router.patch('/me', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = updateProfileSchema.parse(req.body);
    const user = await User.findByIdAndUpdate(req.user!.userId, parsed, { new: true }).lean();
    if (!user) return sendError(res, 'User not found', 404, 'NOT_FOUND');

    await recordAudit({
      action: 'PROFILE_UPDATED',
      actorId: req.user!.userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      targetType: 'USER',
      targetId: String(user._id),
      summary: `User ${user.email} updated profile settings`,
      ipAddress: req.ip,
    });

    return sendSuccess(res, {
      id: String(user._id),
      name: user.name,
      email: user.email,
      role: user.role,
      department: user.department,
      phone: user.phone,
    });
  } catch (err) {
    return next(err);
  }
});

const adminUpdateUserSchema = z.object({
  role: z.enum(USER_ROLES).optional(),
  isActive: z.boolean().optional(),
  department: z.string().max(100).optional(),
});

router.patch(
  '/:id',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'MUNICIPAL_ADMIN'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = adminUpdateUserSchema.parse(req.body);
      if (parsed.role === 'SUPER_ADMIN' && req.user!.role !== 'SUPER_ADMIN') {
        return sendError(res, 'Only Super Admin can assign SUPER_ADMIN role', 403, 'FORBIDDEN');
      }

      const updated = await User.findByIdAndUpdate(req.params.id, parsed, { new: true }).lean();
      if (!updated) return sendError(res, 'User not found', 404, 'NOT_FOUND');

      await recordAudit({
        action: 'USER_ROLE_OR_STATUS_UPDATED',
        actorId: req.user!.userId,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        targetType: 'USER',
        targetId: String(updated._id),
        summary: `Updated user ${updated.email} (role=${updated.role}, active=${updated.isActive})`,
        ipAddress: req.ip,
      });

      return sendSuccess(res, {
        id: String(updated._id),
        name: updated.name,
        email: updated.email,
        role: updated.role,
        department: updated.department,
        isActive: updated.isActive,
      });
    } catch (err) {
      return next(err);
    }
  }
);

export default router;
