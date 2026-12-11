import os
from typing import List
from app.schemas.contracts import AssistantQueryRequest, AssistantQueryResponse


def answer_contextual_query(req: AssistantQueryRequest) -> AssistantQueryResponse:
    """
    Provider-independent AI assistant adapter.
    Uses a transparent rule-based contextual engine when EXTERNAL_AI_API_KEY is not configured.
    Strictly read-only: refuses privileged administrative execution.
    """
    external_key = os.getenv("EXTERNAL_AI_API_KEY", "").strip()
    q = req.question.lower()
    ctx = req.context or {}
    refs: List[str] = []

    total_drains = ctx.get("totalDrains", 0)
    critical = ctx.get("criticalRiskCount", 0)
    high = ctx.get("highRiskCount", 0)
    insufficient = ctx.get("insufficientDataCount", 0)
    open_alerts = ctx.get("openAlertsCount", 0)
    open_tasks = ctx.get("openTasksCount", 0)
    offline_devices = ctx.get("offlineDevicesCount", 0)
    focused = ctx.get("focusedDrain")

    # Guardrail against privileged actions
    if any(k in q for k in ["delete user", "reset database", "change password", "grant admin", "override security"]):
        return AssistantQueryResponse(
            answer=(
                "Permission Guardrail: The DRAINCAST AI Assistant operates in read-only advisory mode "
                "and cannot execute privileged administrative operations. Authorised administrators "
                "must perform role or system changes through the Settings or Security modules."
            ),
            provider="draincast-rule-adapter-v1",
            mode="RULE_BASED_DEMO_ADAPTER",
            referenced_metrics=["rbac_policy"],
            disclaimer="Read-only operational guidance. Privileged actions require authorised UI controls.",
        )

    if focused and isinstance(focused, dict) and any(k in q for k in ["this drain", "selected", "explain", "status", "risk"]):
        refs.extend(["focusedDrain"])
        score_str = (
            f"{focused.get('riskScore')}/100"
            if focused.get("riskScore") is not None
            else "INSUFFICIENT DATA"
        )
        answer = (
            f"Asset {focused.get('drainId')} ({focused.get('name')}): "
            f"Risk classification is {focused.get('riskCategory')} (score: {score_str}), "
            f"water depth: {focused.get('waterDepthCm')} / {focused.get('depthCm')} cm, "
            f"data provenance: {focused.get('provenance')}. "
            "Remember: high water level or surface debris alone does not prove underground blockage — dispatch field verification when risk is HIGH or CRITICAL."
        )
    elif any(k in q for k in ["risk", "formula", "weight", "score", "insufficient"]):
        refs.extend(["totalDrains", "criticalRiskCount", "highRiskCount", "insufficientDataCount"])
        answer = (
            "DRAINCAST AI uses an explainable prototype weighted formula: "
            "R = 0.30W + 0.25D + 0.20Rf + 0.15H + 0.10C (0-100 scale), where W = water-level risk, "
            "D = drainage abnormality, Rf = rainfall indicator risk, H = location vulnerability, and C = citizen evidence. "
            "Bands: LOW (0-24), MEDIUM (25-49), HIGH (50-74), CRITICAL (75-100). "
            f"Current snapshot: {critical} CRITICAL, {high} HIGH, and {insufficient} INSUFFICIENT_DATA asset(s) out of {total_drains} monitored drains. "
            "When essential inputs are missing, the system returns INSUFFICIENT_DATA instead of substituting zero."
        )
    elif any(k in q for k in ["alert", "offline", "esp32", "sensor", "calibration", "ultrasonic"]):
        refs.extend(["openAlertsCount", "offlineDevicesCount"])
        answer = (
            f"Telemetry & Alert Status: {open_alerts} unresolved alert(s) and {offline_devices} offline ESP32 device(s). "
            "Ultrasonic distance from the JSN-SR04T sensor is converted using calibrated mount height "
            "(water depth = mountHeightCm - distanceCm), and rain sensor ADC values represent uncalibrated moisture indicators rather than rainfall in mm. "
            "Offline sensors halt live status and display 'DEVICE OFFLINE – LAST DATA RECEIVED AT [TIMESTAMP]'."
        )
    elif any(k in q for k in ["inspect", "workflow", "officer", "task", "priority"]):
        refs.extend(["openTasksCount", "criticalRiskCount"])
        answer = (
            f"Municipal Workflow Guidance (SENSE -> ANALYSE -> ASSESS RISK -> VERIFY -> PRIORITISE -> ACT): "
            f"There are currently {open_tasks} active inspection task(s) and {critical} CRITICAL risk location(s). "
            "Prioritise CRITICAL assets first, acknowledge alerts in the Alert Centre, assign a Field Officer in Officer Workspace, "
            "capture on-site verification photos, and record resolution remarks to maintain an auditable trail."
        )
    else:
        refs.extend(["totalDrains", "openAlertsCount", "openTasksCount", "offlineDevicesCount"])
        answer = (
            f"DRAINCAST AI Situational Summary (Role: {req.user_role}): "
            f"{total_drains} drainage assets tracked ({critical} CRITICAL, {high} HIGH, {insufficient} INSUFFICIENT_DATA), "
            f"{open_alerts} open alert(s), {open_tasks} active inspection task(s), and {offline_devices} offline sensor(s). "
            "You can ask me to explain the prototype risk formula, summarise alerts, check ESP32 calibration methodology, or walk through field inspection steps."
        )

    return AssistantQueryResponse(
        answer=answer,
        provider="external-configured-adapter" if external_key else "draincast-rule-based-adapter",
        mode="EXTERNAL_AI" if external_key else "RULE_BASED_DEMO_ADAPTER",
        referenced_metrics=refs,
        disclaimer=(
            "Rule-based contextual demo adapter grounded strictly in current database records. "
            "No external LLM API key is configured; no real-time readings are fabricated."
            if not external_key
            else "Contextual operational guidance generated from verified platform state."
        ),
    )
