import { Router, Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import { Device } from '../models/Device';
import { Drain } from '../models/Drain';
import { hashDeviceApiKey, requireAuth, requireRoles } from '../middleware/auth';
import { sendError, sendSuccess } from '../utils/apiResponse';
import { recordAudit } from '../services/auditService';

const router = Router();

const createDeviceSchema = z.object({
  deviceId: z.string().min(3).max(60),
  name: z.string().min(3).max(120),
  hardwareType: z.enum(['ESP32_DEVKIT_V1', 'ESP32_S3']).default('ESP32_DEVKIT_V1'),
  drainCode: z.string().optional(),
  firmwareVersion: z.string().max(40).default('1.0.0-esp32'),
  heartbeatIntervalSec: z.number().min(10).max(3600).default(60),
  offlineThresholdSec: z.number().min(30).max(86400).default(300),
  calibration: z
    .object({
      sensorMountHeightCm: z.number().min(20).max(1000).default(150),
      invertUltrasonicDistance: z.boolean().default(true),
      rainDryBaseline: z.number().min(0).max(4095).default(4095),
      rainWetBaseline: z.number().min(0).max(4095).default(800),
      measurementMethodNote: z.string().max(500).optional(),
    })
    .optional(),
  isDemo: z.boolean().optional(),
});

router.get('/', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const filter: Record<string, unknown> = {};
    const dataMode = (req.query.dataMode as string) || 'all';
    if (dataMode === 'production') filter.isDemo = false;
    if (dataMode === 'demo') filter.isDemo = true;

    const devices = await Device.find(filter).sort({ createdAt: -1 }).lean();
    const nowMs = Date.now();
    const enriched = devices.map((d) => {
      const isStale =
        !d.lastSeenAt || nowMs - new Date(d.lastSeenAt).getTime() > d.offlineThresholdSec * 1000;
      const computedStatus = d.status === 'MAINTENANCE' ? 'MAINTENANCE' : isStale ? 'OFFLINE' : 'ONLINE';
      return {
        ...d,
        id: String(d._id),
        computedStatus,
        offlineBanner:
          computedStatus === 'OFFLINE'
            ? `DEVICE OFFLINE – LAST DATA RECEIVED AT ${
                d.lastSeenAt ? new Date(d.lastSeenAt).toISOString() : 'NEVER'
              }`
            : null,
      };
    });

    return sendSuccess(res, enriched);
  } catch (err) {
    return next(err);
  }
});

router.post(
  '/',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'MUNICIPAL_ADMIN', 'TECHNICAL_OPERATOR'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = createDeviceSchema.parse(req.body);
      const drain = parsed.drainCode
        ? await Drain.findOne({ drainId: parsed.drainCode.toUpperCase() })
        : null;

      // Generate secure device-specific API key; return plaintext ONLY once upon registration
      const rawApiKey = `dc_dev_${crypto.randomBytes(24).toString('hex')}`;
      const apiKeyHash = hashDeviceApiKey(rawApiKey);

      const device = await Device.create({
        deviceId: parsed.deviceId.toUpperCase().trim(),
        name: parsed.name,
        hardwareType: parsed.hardwareType,
        drainRef: drain?._id,
        drainCode: drain?.drainId || parsed.drainCode?.toUpperCase(),
        apiKeyHash,
        apiKeyPrefix: rawApiKey.slice(0, 12),
        calibration: {
          sensorMountHeightCm: parsed.calibration?.sensorMountHeightCm ?? drain?.depthCm ?? 150,
          invertUltrasonicDistance: parsed.calibration?.invertUltrasonicDistance ?? true,
          rainDryBaseline: parsed.calibration?.rainDryBaseline ?? 4095,
          rainWetBaseline: parsed.calibration?.rainWetBaseline ?? 800,
          measurementMethodNote:
            parsed.calibration?.measurementMethodNote ||
            'JSN-SR04T mounted top-down; water depth = mountHeightCm - ultrasonicDistanceCm. Rain ADC is an uncalibrated wetness indicator.',
        },
        firmwareVersion: parsed.firmwareVersion,
        heartbeatIntervalSec: parsed.heartbeatIntervalSec,
        offlineThresholdSec: parsed.offlineThresholdSec,
        provenance: parsed.isDemo ? 'DEMO_SIMULATED' : 'IOT_DEVICE',
        isDemo: Boolean(parsed.isDemo),
      });

      await recordAudit({
        action: 'DEVICE_REGISTERED',
        actorId: req.user!.userId,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        targetType: 'DEVICE',
        targetId: device.deviceId,
        summary: `Registered ${device.hardwareType} sensor node ${device.deviceId}`,
        ipAddress: req.ip,
      });

      return sendSuccess(
        res,
        {
          id: String(device._id),
          deviceId: device.deviceId,
          name: device.name,
          hardwareType: device.hardwareType,
          drainCode: device.drainCode,
          apiKeyPrefix: device.apiKeyPrefix,
          calibration: device.calibration,
          oneTimeApiKey: rawApiKey,
          securityNote: 'Store this device API key securely in your ESP32 firmware secrets. It will not be shown again.',
        },
        'Sensor device registered',
        201
      );
    } catch (err) {
      return next(err);
    }
  }
);

const patchDeviceSchema = z.object({
  name: z.string().min(3).max(120).optional(),
  drainCode: z.string().optional(),
  status: z.enum(['ONLINE', 'OFFLINE', 'MAINTENANCE']).optional(),
  firmwareVersion: z.string().max(40).optional(),
  heartbeatIntervalSec: z.number().min(10).max(3600).optional(),
  offlineThresholdSec: z.number().min(30).max(86400).optional(),
  calibration: z
    .object({
      sensorMountHeightCm: z.number().min(20).max(1000).optional(),
      invertUltrasonicDistance: z.boolean().optional(),
      rainDryBaseline: z.number().min(0).max(4095).optional(),
      rainWetBaseline: z.number().min(0).max(4095).optional(),
      measurementMethodNote: z.string().max(500).optional(),
    })
    .optional(),
});

router.patch(
  '/:id',
  requireAuth,
  requireRoles('SUPER_ADMIN', 'MUNICIPAL_ADMIN', 'TECHNICAL_OPERATOR'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = patchDeviceSchema.parse(req.body);
      const device = await Device.findById(req.params.id);
      if (!device) return sendError(res, 'Device not found', 404, 'NOT_FOUND');

      if (parsed.name) device.name = parsed.name;
      if (parsed.status) device.status = parsed.status;
      if (parsed.firmwareVersion) device.firmwareVersion = parsed.firmwareVersion;
      if (parsed.heartbeatIntervalSec) device.heartbeatIntervalSec = parsed.heartbeatIntervalSec;
      if (parsed.offlineThresholdSec) device.offlineThresholdSec = parsed.offlineThresholdSec;
      if (parsed.drainCode) {
        const drain = await Drain.findOne({ drainId: parsed.drainCode.toUpperCase() });
        if (drain) {
          device.drainRef = drain._id as any;
          device.drainCode = drain.drainId;
        }
      }
      if (parsed.calibration) {
        device.calibration = {
          ...device.calibration,
          ...parsed.calibration,
        };
      }

      await device.save();

      await recordAudit({
        action: 'DEVICE_UPDATED',
        actorId: req.user!.userId,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        targetType: 'DEVICE',
        targetId: device.deviceId,
        summary: `Updated calibration or configuration for ${device.deviceId}`,
        ipAddress: req.ip,
      });

      return sendSuccess(res, device, 'Device updated');
    } catch (err) {
      return next(err);
    }
  }
);

export default router;
