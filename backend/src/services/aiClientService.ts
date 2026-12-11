import axios from 'axios';
import fs from 'fs';
import { env } from '../config/env';
import { ImageLabel } from '../types/common';

export interface VisionInspectionResponse {
  predictedLabel: ImageLabel;
  confidence: number | null;
  isSimulatedInference: boolean;
  inferenceModeLabel: string;
  explanation: string;
  caveat: string;
  preprocessingMetrics?: {
    width: number;
    height: number;
    meanBrightness: number;
    edgeDensity: number;
    waterSurfaceIndex: number;
    debrisTextureIndex: number;
  };
}

export interface AssistantQueryInput {
  question: string;
  role: string;
  contextSummary: Record<string, unknown>;
}

export interface AssistantQueryResponse {
  answer: string;
  provider: string;
  mode: 'EXTERNAL_AI' | 'RULE_BASED_DEMO_ADAPTER';
  referencedMetrics: string[];
  disclaimer: string;
}

export async function inspectDrainImageViaAI(
  filePath: string,
  originalFilename: string,
  mimeType: string
): Promise<VisionInspectionResponse> {
  try {
    const fileBuffer = fs.readFileSync(filePath);
    const base64Image = fileBuffer.toString('base64');

    const response = await axios.post(
      `${env.aiServiceUrl}/api/v1/vision/inspect`,
      {
        filename: originalFilename,
        mime_type: mimeType,
        image_base64: base64Image,
      },
      { timeout: env.aiServiceTimeoutMs }
    );

    const d = response.data;
    return {
      predictedLabel: d.predicted_label as ImageLabel,
      confidence: typeof d.confidence === 'number' ? d.confidence : null,
      isSimulatedInference: Boolean(d.is_simulated_inference),
      inferenceModeLabel: d.inference_mode_label || 'SIMULATED CLASSIFICATION',
      explanation: d.explanation,
      caveat:
        d.caveat ||
        'Visual evidence of surface debris or standing water does not prove underground blockage. Field verification is required.',
      preprocessingMetrics: d.preprocessing_metrics
        ? {
            width: d.preprocessing_metrics.width,
            height: d.preprocessing_metrics.height,
            meanBrightness: d.preprocessing_metrics.mean_brightness,
            edgeDensity: d.preprocessing_metrics.edge_density,
            waterSurfaceIndex: d.preprocessing_metrics.water_surface_index,
            debrisTextureIndex: d.preprocessing_metrics.debris_texture_index,
          }
        : undefined,
    };
  } catch {
    // Transparent fallback adapter when Python AI service is offline
    const lower = originalFilename.toLowerCase();
    let predictedLabel: ImageLabel = 'Uncertain / Insufficient Evidence';
    let explanation =
      'AI microservice unreachable; local heuristic fallback adapter evaluated filename and basic file metadata only. Upload requires manual verification.';

    if (lower.includes('overflow') || lower.includes('flood')) {
      predictedLabel = 'Visible Overflow Indicator';
      explanation =
        'SIMULATED FALLBACK ADAPTER: Filename metadata suggests overflow context; no trained deep-learning inference was performed.';
    } else if (lower.includes('debris') || lower.includes('garbage') || lower.includes('trash')) {
      predictedLabel = 'Visible Garbage or Debris';
      explanation =
        'SIMULATED FALLBACK ADAPTER: Heuristic adapter flagged potential surface debris. Manual review is required.';
    } else if (lower.includes('water') || lower.includes('puddle')) {
      predictedLabel = 'Visible Standing Water';
      explanation =
        'SIMULATED FALLBACK ADAPTER: Heuristic adapter flagged potential standing water. Manual review is required.';
    } else if (lower.includes('normal') || lower.includes('clear')) {
      predictedLabel = 'Normal Drain Appearance';
      explanation =
        'SIMULATED FALLBACK ADAPTER: No obvious anomaly cue in fallback metadata check. Confirm via visual review.';
    }

    return {
      predictedLabel,
      confidence: null,
      isSimulatedInference: true,
      inferenceModeLabel: 'SIMULATED CLASSIFICATION (AI SERVICE FALLBACK)',
      explanation,
      caveat:
        'An image of visible debris or standing water must not be treated as proof of underground blockage. Field inspection is required.',
    };
  }
}

export async function queryAIAssistant(input: AssistantQueryInput): Promise<AssistantQueryResponse> {
  try {
    const response = await axios.post(
      `${env.aiServiceUrl}/api/v1/assistant/query`,
      {
        question: input.question,
        user_role: input.role,
        context: input.contextSummary,
      },
      { timeout: env.aiServiceTimeoutMs }
    );
    const d = response.data;
    return {
      answer: d.answer,
      provider: d.provider || 'draincast-ai-service',
      mode: d.mode || 'RULE_BASED_DEMO_ADAPTER',
      referencedMetrics: d.referenced_metrics || [],
      disclaimer:
        d.disclaimer ||
        'Contextual guidance generated from current platform database records. Does not execute privileged actions.',
    };
  } catch {
    const q = input.question.toLowerCase();
    const summary = input.contextSummary;
    const totalDrains = Number(summary.totalDrains ?? 0);
    const highRiskCount = Number(summary.highRiskCount ?? 0);
    const criticalCount = Number(summary.criticalRiskCount ?? 0);
    const openAlerts = Number(summary.openAlertsCount ?? 0);
    const openTasks = Number(summary.openTasksCount ?? 0);
    const offlineDevices = Number(summary.offlineDevicesCount ?? 0);

    let answer = '';
    const referencedMetrics: string[] = [];

    if (q.includes('risk') || q.includes('formula') || q.includes('score')) {
      answer =
        `DRAINCAST AI computes an explainable prototype risk score using R = 0.30W + 0.25D + 0.20Rf + 0.15H + 0.10C (scaled 0-100): ` +
        `W = Water-level risk, D = Drainage abnormality, Rf = Rainfall indicator risk, H = Location vulnerability, C = Citizen evidence. ` +
        `Thresholds: LOW (0-24), MEDIUM (25-49), HIGH (50-74), CRITICAL (75-100). If essential inputs (W, D, Rf) are unavailable, the engine returns INSUFFICIENT_DATA instead of substituting zero. ` +
        `Currently tracked: ${criticalCount} CRITICAL and ${highRiskCount} HIGH-risk assets out of ${totalDrains} drains.`;
      referencedMetrics.push('totalDrains', 'criticalRiskCount', 'highRiskCount');
    } else if (q.includes('alert') || q.includes('offline') || q.includes('sensor')) {
      answer =
        `Current operational telemetry summary: ${openAlerts} unresolved alert(s) and ${offlineDevices} offline sensor device(s) across ${totalDrains} monitored locations. ` +
        `Offline ESP32 nodes display "DEVICE OFFLINE – LAST DATA RECEIVED AT [TIMESTAMP]" and stop generating live updates until a new authenticated reading or heartbeat arrives.`;
      referencedMetrics.push('openAlertsCount', 'offlineDevicesCount', 'totalDrains');
    } else if (q.includes('inspect') || q.includes('task') || q.includes('officer') || q.includes('workflow')) {
      answer =
        `Recommended municipal inspection workflow: SENSE -> ANALYSE -> ASSESS RISK -> VERIFY -> PRIORITISE -> ACT. ` +
        `There are currently ${openTasks} open inspection task(s). Start by reviewing CRITICAL/HIGH alerts, verifying whether elevated water persists during dry periods, dispatching a field officer via the Officer Workspace, capturing field verification photos, and logging resolution remarks.`;
      referencedMetrics.push('openTasksCount', 'criticalRiskCount');
    } else if (q.includes('delete') || q.includes('reset') || q.includes('admin') || q.includes('password')) {
      answer =
        `Security policy notice: The AI Assistant is read-only and cannot execute privileged administrative actions, modify user roles, reset databases, or change thresholds. Authorised administrators must perform configuration changes directly in Settings or Security.`;
      referencedMetrics.push('securityPolicy');
    } else {
      answer =
        `DRAINCAST AI Operational Snapshot: ${totalDrains} drainage locations registered (${criticalCount} CRITICAL, ${highRiskCount} HIGH risk), ${openAlerts} unresolved alert(s), ${openTasks} active inspection task(s), and ${offlineDevices} offline ESP32 sensor(s). ` +
        `Ask me about risk score explanations, sensor calibration, alert triage, or field inspection procedures.`;
      referencedMetrics.push('totalDrains', 'openAlertsCount', 'openTasksCount');
    }

    return {
      answer,
      provider: 'local-rule-based-adapter',
      mode: 'RULE_BASED_DEMO_ADAPTER',
      referencedMetrics,
      disclaimer:
        'Rule-based contextual assistant (no external LLM API key configured). Based strictly on current database metrics; no fabricated live readings.',
    };
  }
}
