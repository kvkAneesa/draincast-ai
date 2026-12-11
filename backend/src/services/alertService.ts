import { Types } from 'mongoose';
import { Alert, IAlert } from '../models/Alert';
import { Notification } from '../models/Notification';
import { AlertSeverity, AlertSource, DataProvenance } from '../types/common';
import { emitRealtimeEvent } from '../sockets/socketServer';

export interface TriggerAlertInput {
  drainRef?: Types.ObjectId;
  drainCode?: string;
  deviceId?: string;
  source: AlertSource;
  severity: AlertSeverity;
  title: string;
  explanation: string;
  conditionKey: string;
  provenance: DataProvenance;
  isDemo?: boolean;
}

/**
 * Creates a new alert or deduplicates against an existing unresolved alert
 * sharing the same conditionKey. Prevents alert storms from repeated sensor ticks.
 */
export async function triggerDeduplicatedAlert(input: TriggerAlertInput): Promise<{
  alert: IAlert;
  deduplicated: boolean;
}> {
  const existing = await Alert.findOne({
    conditionKey: input.conditionKey,
    status: { $in: ['OPEN', 'ACKNOWLEDGED', 'ASSIGNED'] },
  });

  if (existing) {
    existing.occurrenceCount += 1;
    existing.lastTriggeredAt = new Date();
    existing.explanation = input.explanation;
    if (
      (input.severity === 'CRITICAL' && existing.severity !== 'CRITICAL') ||
      (input.severity === 'HIGH' && existing.severity === 'WARNING')
    ) {
      existing.severity = input.severity;
    }
    await existing.save();
    emitRealtimeEvent('alert:updated', existing, existing.drainCode);
    return { alert: existing, deduplicated: true };
  }

  const count = await Alert.countDocuments();
  const alertId = `ALT-${new Date().getFullYear()}-${String(count + 101).padStart(4, '0')}-${Math.floor(
    100 + Math.random() * 900
  )}`;

  const alert = await Alert.create({
    alertId,
    drainRef: input.drainRef,
    drainCode: input.drainCode,
    deviceId: input.deviceId,
    source: input.source,
    severity: input.severity,
    status: 'OPEN',
    title: input.title,
    explanation: input.explanation,
    conditionKey: input.conditionKey,
    occurrenceCount: 1,
    lastTriggeredAt: new Date(),
    provenance: input.provenance,
    isDemo: Boolean(input.isDemo),
  });

  await Notification.create({
    targetRoles: ['SUPER_ADMIN', 'MUNICIPAL_ADMIN', 'FIELD_OFFICER', 'TECHNICAL_OPERATOR'],
    title: `[${input.severity}] ${input.title}`,
    message: input.explanation.slice(0, 320),
    type: 'ALERT',
    severity: input.severity,
    link: '/alerts',
    isDemo: Boolean(input.isDemo),
  });

  emitRealtimeEvent('alert:created', alert, alert.drainCode);
  return { alert, deduplicated: false };
}
