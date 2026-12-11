import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { InspectionTask } from '../models/InspectionTask';
import { Drain } from '../models/Drain';
import { CitizenReport } from '../models/CitizenReport';
import { requireAuth, requireRoles } from '../middleware/auth';
import { imageUpload } from '../middleware/upload';
import { TASK_STATUSES, TaskStatus } from '../types/common';
import { sendError, sendSuccess } from '../utils/apiResponse';
import { recordAudit } from '../services/auditService';

const router = Router();

const ALLOWED_TRANSITIONS: Record<TaskStatus, TaskStatus[]> = {
  OPEN: ['ASSIGNED', 'IN_PROGRESS', 'CLOSED'],
  ASSIGNED: ['IN_PROGRESS', 'OPEN', 'CLOSED'],
  IN_PROGRESS: ['FIELD_VERIFIED', 'RESOLVED', 'ASSIGNED'],
  FIELD_VERIFIED: ['RESOLVED', 'IN_PROGRESS', 'CLOSED'],
  RESOLVED: ['CLOSED', 'IN_PROGRESS'],
  CLOSED: ['OPEN'],
};

const createTaskSchema = z.object({
  title: z.string().min(4).max(180),
  description: z.string().min(8).max(1500),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).default('MEDIUM'),
  drainCode: z.string().optional(),
  relatedAlertRef: z.string().optional(),
  relatedReportRef: z.string().optional(),
  assignedOfficerRef: z.string().optional(),
});

router.get(
  '/',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'MUNICIPAL_ADMIN', 'FIELD_OFFICER', 'TECHNICAL_OPERATOR'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const filter: Record<string, unknown> = {};
      const dataMode = (req.query.dataMode as string) || 'all';
      if (dataMode === 'production') filter.isDemo = false;
      if (dataMode === 'demo') filter.isDemo = true;
      if (req.query.status && req.query.status !== 'ALL') filter.status = req.query.status;
      if (req.query.priority && req.query.priority !== 'ALL') filter.priority = req.query.priority;
      if (req.query.mine === 'true') filter.assignedOfficerRef = req.user!.userId;

      const tasks = await InspectionTask.find(filter)
        .populate('assignedOfficerRef', 'name email role department')
        .populate('createdByRef', 'name role')
        .populate('relatedAlertRef', 'alertId severity title')
        .populate('relatedReportRef', 'reportId title category')
        .sort({ createdAt: -1 })
        .limit(100)
        .lean();

      return sendSuccess(res, tasks);
    } catch (err) {
      return next(err);
    }
  }
);

router.post(
  '/',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'MUNICIPAL_ADMIN', 'FIELD_OFFICER', 'TECHNICAL_OPERATOR'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = createTaskSchema.parse(req.body);
      const drain = parsed.drainCode
        ? await Drain.findOne({ drainId: parsed.drainCode.toUpperCase() })
        : null;

      const count = await InspectionTask.countDocuments();
      const taskId = `TSK-${new Date().getFullYear()}-${String(count + 101).padStart(4, '0')}`;
      const initialStatus: TaskStatus = parsed.assignedOfficerRef ? 'ASSIGNED' : 'OPEN';

      const task = await InspectionTask.create({
        taskId,
        title: parsed.title,
        description: parsed.description,
        priority: parsed.priority,
        status: initialStatus,
        drainRef: drain?._id,
        drainCode: drain?.drainId || parsed.drainCode?.toUpperCase(),
        relatedAlertRef: parsed.relatedAlertRef || undefined,
        relatedReportRef: parsed.relatedReportRef || undefined,
        assignedOfficerRef: parsed.assignedOfficerRef || undefined,
        createdByRef: req.user!.userId,
        statusHistory: [
          {
            from: 'CREATED',
            to: initialStatus,
            changedBy: req.user!.userId,
            changedByName: req.user!.name,
            reason: 'Inspection task created',
            timestamp: new Date(),
          },
        ],
        provenance: 'USER_SUBMITTED',
        isDemo: false,
      });

      if (parsed.relatedReportRef) {
        await CitizenReport.findByIdAndUpdate(parsed.relatedReportRef, {
          status: 'TASK_CREATED',
          linkedTaskRef: task._id,
        });
      }

      await recordAudit({
        action: 'INSPECTION_TASK_CREATED',
        actorId: req.user!.userId,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        targetType: 'INSPECTION_TASK',
        targetId: task.taskId,
        summary: `Created inspection task ${task.taskId} (${task.priority}) for ${task.drainCode || 'general location'}`,
        ipAddress: req.ip,
      });

      const populated = await InspectionTask.findById(task._id)
        .populate('assignedOfficerRef', 'name email role department')
        .populate('createdByRef', 'name role')
        .lean();

      return sendSuccess(res, populated, 'Inspection task created', 201);
    } catch (err) {
      return next(err);
    }
  }
);

const transitionSchema = z.object({
  status: z.enum(TASK_STATUSES),
  reason: z.string().max(400).optional(),
  resolutionRemarks: z.string().max(1000).optional(),
  assignedOfficerRef: z.string().optional(),
});

router.patch(
  '/:id/status',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'MUNICIPAL_ADMIN', 'FIELD_OFFICER', 'TECHNICAL_OPERATOR'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = transitionSchema.parse(req.body);
      const task = await InspectionTask.findById(req.params.id);
      if (!task) return sendError(res, 'Inspection task not found', 404, 'NOT_FOUND');

      if (task.status !== parsed.status) {
        const allowed = ALLOWED_TRANSITIONS[task.status] || [];
        if (!allowed.includes(parsed.status)) {
          return sendError(
            res,
            `Invalid status transition from ${task.status} to ${parsed.status}. Allowed: ${allowed.join(', ')}`,
            400,
            'INVALID_STATUS_TRANSITION'
          );
        }

        task.statusHistory.push({
          from: task.status,
          to: parsed.status,
          changedBy: req.user!.userId as any,
          changedByName: req.user!.name,
          reason: parsed.reason,
          timestamp: new Date(),
        });
        task.status = parsed.status;
      }

      if (parsed.assignedOfficerRef) {
        task.assignedOfficerRef = parsed.assignedOfficerRef as any;
      }
      if (parsed.resolutionRemarks) {
        task.resolutionRemarks = parsed.resolutionRemarks;
      }
      if (parsed.status === 'RESOLVED' || parsed.status === 'CLOSED') {
        task.completedAt = task.completedAt || new Date();
      }

      await task.save();

      await recordAudit({
        action: 'INSPECTION_TASK_TRANSITIONED',
        actorId: req.user!.userId,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        targetType: 'INSPECTION_TASK',
        targetId: task.taskId,
        summary: `Task ${task.taskId} updated to ${task.status}`,
        ipAddress: req.ip,
      });

      const populated = await InspectionTask.findById(task._id)
        .populate('assignedOfficerRef', 'name email role department')
        .populate('createdByRef', 'name role')
        .lean();

      return sendSuccess(res, populated, 'Task status updated');
    } catch (err) {
      return next(err);
    }
  }
);

router.post(
  '/:id/notes',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'MUNICIPAL_ADMIN', 'FIELD_OFFICER', 'TECHNICAL_OPERATOR'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { note } = z.object({ note: z.string().min(2).max(1000) }).parse(req.body);
      const task = await InspectionTask.findById(req.params.id);
      if (!task) return sendError(res, 'Inspection task not found', 404, 'NOT_FOUND');

      task.inspectionNotes.push({
        note,
        authorId: req.user!.userId as any,
        authorName: req.user!.name,
        createdAt: new Date(),
      });
      await task.save();

      return sendSuccess(res, task, 'Field note added', 201);
    } catch (err) {
      return next(err);
    }
  }
);

router.post(
  '/:id/evidence',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'MUNICIPAL_ADMIN', 'FIELD_OFFICER', 'TECHNICAL_OPERATOR'),
  imageUpload.single('photo'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!req.file) return sendError(res, 'Verification photo file is required', 400, 'PHOTO_REQUIRED');
      const task = await InspectionTask.findById(req.params.id);
      if (!task) return sendError(res, 'Inspection task not found', 404, 'NOT_FOUND');

      task.verificationPhotos.push(`/uploads/${req.file.filename}`);
      await task.save();

      return sendSuccess(res, task, 'Verification photo attached', 201);
    } catch (err) {
      return next(err);
    }
  }
);

export default router;
