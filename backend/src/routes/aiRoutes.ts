import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { requireAuth, requireRoles } from '../middleware/auth';
import { imageUpload } from '../middleware/upload';
import { ImageInspection } from '../models/ImageInspection';
import { Drain } from '../models/Drain';
import { Alert } from '../models/Alert';
import { InspectionTask } from '../models/InspectionTask';
import { Device } from '../models/Device';
import { IMAGE_LABELS } from '../types/common';
import { sendError, sendSuccess } from '../utils/apiResponse';
import { inspectDrainImageViaAI, queryAIAssistant } from '../services/aiClientService';
import { triggerDeduplicatedAlert } from '../services/alertService';
import { recordAudit } from '../services/auditService';

const router = Router();

router.get('/image-inspection', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const filter: Record<string, unknown> = {};
    const dataMode = (req.query.dataMode as string) || 'all';
    if (dataMode === 'production') filter.isDemo = false;
    if (dataMode === 'demo') filter.isDemo = true;
    if (req.query.drainCode) filter.drainCode = String(req.query.drainCode).toUpperCase();

    const inspections = await ImageInspection.find(filter)
      .populate('uploadedByRef', 'name role')
      .populate('verifiedByRef', 'name role')
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();

    return sendSuccess(res, inspections);
  } catch (err) {
    return next(err);
  }
});

router.post(
  '/image-inspection',
  requireAuth,
  imageUpload.single('image'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!req.file) {
        return sendError(res, 'An image file (JPEG, PNG, or WEBP) is required', 400, 'IMAGE_REQUIRED');
      }

      const drainCode = req.body?.drainCode ? String(req.body.drainCode).toUpperCase().trim() : undefined;
      const drain = drainCode ? await Drain.findOne({ drainId: drainCode }) : null;

      const inference = await inspectDrainImageViaAI(
        req.file.path,
        req.file.originalname,
        req.file.mimetype
      );

      const count = await ImageInspection.countDocuments();
      const inspectionId = `IMG-${new Date().getFullYear()}-${String(count + 101).padStart(4, '0')}`;

      const record = await ImageInspection.create({
        inspectionId,
        drainRef: drain?._id,
        drainCode: drain?.drainId || drainCode,
        uploadedByRef: req.user!.userId,
        imageUrl: `/uploads/${req.file.filename}`,
        originalFilename: req.file.originalname,
        mimeType: req.file.mimetype,
        fileSizeBytes: req.file.size,
        predictedLabel: inference.predictedLabel,
        confidence: inference.confidence,
        isSimulatedInference: inference.isSimulatedInference,
        inferenceModeLabel: inference.inferenceModeLabel,
        explanation: inference.explanation,
        caveat: inference.caveat,
        preprocessingMetrics: inference.preprocessingMetrics,
        manualVerificationStatus: 'PENDING',
        provenance: 'AI_ANALYSIS',
        isDemo: false,
      });

      if (
        drain &&
        (inference.predictedLabel === 'Visible Overflow Indicator' ||
          inference.predictedLabel === 'Visible Garbage or Debris' ||
          inference.predictedLabel === 'Visible Standing Water')
      ) {
        await triggerDeduplicatedAlert({
          drainRef: drain._id as any,
          drainCode: drain.drainId,
          source: 'IMAGE_INSPECTION',
          severity: inference.predictedLabel === 'Visible Overflow Indicator' ? 'HIGH' : 'WARNING',
          title: `Image Inspection Flag (${inference.predictedLabel}) at ${drain.drainId}`,
          explanation: `${inference.inferenceModeLabel}: ${inference.explanation} Requires manual field verification.`,
          conditionKey: `IMAGE:${drain.drainId}:${inference.predictedLabel}`,
          provenance: 'AI_ANALYSIS',
          isDemo: false,
        });
      }

      await recordAudit({
        action: 'IMAGE_INSPECTION_RUN',
        actorId: req.user!.userId,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        targetType: 'IMAGE_INSPECTION',
        targetId: record.inspectionId,
        summary: `Inspected drainage image (${record.predictedLabel}, simulated=${record.isSimulatedInference})`,
        ipAddress: req.ip,
      });

      return sendSuccess(res, record, 'Image inspection completed', 201);
    } catch (err) {
      return next(err);
    }
  }
);

const verifySchema = z.object({
  manualVerificationStatus: z.enum(['CONFIRMED', 'OVERRIDDEN', 'REJECTED']),
  manualVerificationLabel: z.enum(IMAGE_LABELS).optional(),
  verificationNote: z.string().max(500).optional(),
});

router.patch(
  '/image-inspection/:id/verify',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'MUNICIPAL_ADMIN', 'FIELD_OFFICER', 'TECHNICAL_OPERATOR'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = verifySchema.parse(req.body);
      const updated = await ImageInspection.findByIdAndUpdate(
        req.params.id,
        {
          manualVerificationStatus: parsed.manualVerificationStatus,
          manualVerificationLabel: parsed.manualVerificationLabel,
          verificationNote: parsed.verificationNote,
          verifiedByRef: req.user!.userId,
          verifiedAt: new Date(),
        },
        { new: true }
      );
      if (!updated) return sendError(res, 'Image inspection record not found', 404, 'NOT_FOUND');

      await recordAudit({
        action: 'IMAGE_INSPECTION_VERIFIED',
        actorId: req.user!.userId,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        targetType: 'IMAGE_INSPECTION',
        targetId: updated.inspectionId,
        summary: `Manual verification set to ${parsed.manualVerificationStatus} for ${updated.inspectionId}`,
        ipAddress: req.ip,
      });

      return sendSuccess(res, updated, 'Manual verification saved');
    } catch (err) {
      return next(err);
    }
  }
);

const assistantSchema = z.object({
  question: z.string().min(2).max(1000),
  drainCode: z.string().optional(),
});

router.post('/assistant', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = assistantSchema.parse(req.body);

    const [drains, openAlerts, openTasks, devices] = await Promise.all([
      Drain.find().lean(),
      Alert.find({ status: { $ne: 'RESOLVED' } }).sort({ createdAt: -1 }).limit(10).lean(),
      InspectionTask.find({ status: { $nin: ['RESOLVED', 'CLOSED'] } }).lean(),
      Device.find().lean(),
    ]);

    const nowMs = Date.now();
    const offlineDevices = devices.filter(
      (d) => !d.lastSeenAt || nowMs - new Date(d.lastSeenAt).getTime() > d.offlineThresholdSec * 1000
    );

    const focusedDrain = parsed.drainCode
      ? drains.find((d) => d.drainId === parsed.drainCode!.toUpperCase())
      : undefined;

    const contextSummary = {
      totalDrains: drains.length,
      criticalRiskCount: drains.filter((d) => d.latestRiskCategory === 'CRITICAL').length,
      highRiskCount: drains.filter((d) => d.latestRiskCategory === 'HIGH').length,
      insufficientDataCount: drains.filter((d) => d.latestRiskCategory === 'INSUFFICIENT_DATA').length,
      openAlertsCount: openAlerts.length,
      openTasksCount: openTasks.length,
      offlineDevicesCount: offlineDevices.length,
      topAlerts: openAlerts.slice(0, 4).map((a) => ({
        alertId: a.alertId,
        drainCode: a.drainCode,
        severity: a.severity,
        title: a.title,
      })),
      focusedDrain: focusedDrain
        ? {
            drainId: focusedDrain.drainId,
            name: focusedDrain.name,
            riskCategory: focusedDrain.latestRiskCategory,
            riskScore: focusedDrain.latestRiskScore,
            waterDepthCm: focusedDrain.latestWaterDepthCm,
            depthCm: focusedDrain.depthCm,
            provenance: focusedDrain.provenance,
          }
        : null,
    };

    const reply = await queryAIAssistant({
      question: parsed.question,
      role: req.user!.role,
      contextSummary,
    });

    return sendSuccess(res, reply);
  } catch (err) {
    return next(err);
  }
});

export default router;
