# DRAINCAST AI — Automated & Live Verification Testing Report

**Date:** 2026-12-11  
**Platform:** DRAINCAST AI (Team AQUA KAVACHA AI)

---

## 1. Summary of Executed Test Suites

| Subsystem | Test Runner / Command | Result | Coverage Highlights |
|---|---|---|---|
| Backend Risk Engine & Calibration | `cd backend && npm test` (`src/tests/riskService.test.ts`) | **7 / 7 PASSED** | Weighted formula `R = 0.30W + 0.25D + 0.20Rf + 0.15H + 0.10C`, LOW/MEDIUM/HIGH/CRITICAL bands, `INSUFFICIENT_DATA` on missing essential inputs, proportional normalisation for optional missing inputs, weight validation, ultrasonic depth derivation, rain ADC indicator, slow-recession anomaly detection |
| Backend REST API & MongoDB Integration | `cd backend && npm test` (`src/tests/api.test.ts`) | **7 / 7 PASSED** | Health check, JWT login & invalid-credential rejection, 5-role RBAC enforcement (403 + AuditLog), ESP32 device registration + one-time API key + device auth rejection (401) + live ingestion + alert deduplication (`occurrenceCount = 2`), citizen report submission with private contact redaction, task status state-machine transitions & rejection of invalid jumps, Multer image MIME validation |
| Python FastAPI AI & Vision Service | `cd ai-service && PYTHONPATH=. .venv/bin/pytest -v` | **5 / 5 PASSED** | `/health`, risk engine + `INSUFFICIENT_DATA` guard, real OpenCV image decoding & preprocessing + `SIMULATED CLASSIFICATION` labeling + underground blockage caveat, Scikit-learn IsolationForest + rule-based anomaly baseline, assistant read-only RBAC guardrail |
| Backend TypeScript Production Build | `cd backend && npm run build` (`tsc`) | **PASSED (0 errors)** | Clean CommonJS compilation to `backend/dist/` |
| Frontend TypeScript & Vite Production Build | `cd frontend && npm run typecheck && npm run build` | **PASSED (0 errors)** | Full strict TypeScript check + production Vite bundle (`frontend/dist/`) |
| Live Full-Stack E2E Smoke Test | Live Vite (`:5173`) → Express (`:5000`) → MongoDB → FastAPI (`:8000`) | **PASSED** | Verified live auth login via Vite proxy, Command Centre KPIs, Digital Twin offline banner (`DEVICE OFFLINE – LAST DATA RECEIVED AT ...`), Analytics `INSUFFICIENT_DATA` response, Express→FastAPI AI Assistant roundtrip, and all operational endpoints (`/alerts`, `/tasks`, `/reports`, `/audit`, `/settings`, `/notifications`, `/devices`) |
| Browser Visual & Responsive Check | Headless browser inspection on `http://localhost:5173` | **PASS (public views & mobile 390px)** | Verified `/login` and `/citizen-reporting` rendering cleanly with zero horizontal overflow at `390x844`; added `favicon.svg` to eliminate `/favicon.ico` 404 and guarded unauthenticated `/api/drains` call on public Citizen Reporting to eliminate console 401 warnings |

---

## 2. Acceptance Criteria Verification Checklist
- [x] Login and 5-role RBAC navigation implemented & tested.
- [x] Command Centre Dashboard loads real API data with 6 Recharts visualisations & filters.
- [x] Interactive GIS Digital Twin map (React Leaflet) with risk-coded markers and asset detail panel.
- [x] Drain Intelligence with Socket.IO live telemetry, calibration settings, and explicit `DEVICE OFFLINE – LAST DATA RECEIVED AT [TIMESTAMP]` banners.
- [x] Explainable risk assessment (`R = 0.30W + 0.25D + 0.20Rf + 0.15H + 0.10C`) with safe `INSUFFICIENT_DATA` handling.
- [x] AI Image Inspection upload workflow with file validation, OpenCV preprocessing, explicit `SIMULATED CLASSIFICATION` labeling, and manual verification.
- [x] Citizen Reporting with explicit GPS consent, photo upload, status tracking, and privacy protection.
- [x] Municipal Officer Workspace with validated 6-stage task workflow, notes, evidence upload, and status audit trail.
- [x] Unified Alert Centre with `conditionKey` deduplication, acknowledgement, resolution, and task escalation.
- [x] ESP32 / ESP32-S3 ingestion API (`POST /api/iot/readings`, `POST /api/iot/heartbeat`) + Arduino firmware + 3.3V Echo divider documentation.
- [x] Separated Demo Mode (`DEMO_SIMULATED`, `DEMO_COORDINATES`) with permanent `DEMO DATA` banner and admin-only reset.
- [x] Deployment configs (`frontend/netlify.toml`, `render.yaml`, `.env.example`) and complete documentation suite in `docs/`.
