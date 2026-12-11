import { Router, Request, Response, NextFunction } from 'express';
import { Notification } from '../models/Notification';
import { requireAuth } from '../middleware/auth';
import { sendSuccess } from '../utils/apiResponse';

const router = Router();

router.get('/', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const notifications = await Notification.find({
      $or: [{ userRef: req.user!.userId }, { targetRoles: req.user!.role }],
    })
      .sort({ createdAt: -1 })
      .limit(30)
      .lean();

    const mapped = notifications.map((n) => ({
      ...n,
      id: String(n._id),
      isRead: (n.readBy || []).some((id) => String(id) === req.user!.userId),
    }));

    return sendSuccess(res, mapped);
  } catch (err) {
    return next(err);
  }
});

router.patch('/:id/read', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    await Notification.findByIdAndUpdate(req.params.id, {
      $addToSet: { readBy: req.user!.userId },
    });
    return sendSuccess(res, { read: true });
  } catch (err) {
    return next(err);
  }
});

export default router;
