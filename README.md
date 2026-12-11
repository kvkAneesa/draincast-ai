# DRAINCAST AI — Predictive Urban Drainage Intelligence Platform

**Team:** AQUA KAVACHA AI  
**Tagline:** *"Detect Abnormal Drain Behaviour. Predict Local Risk. Prioritise Action."*  
**Workflow:** `SENSE → ANALYSE → ASSESS RISK → VERIFY → PRIORITISE → ACT`

DRAINCAST AI is a full-stack AIoT urban drainage monitoring and waterlogging decision-support platform combining ESP32 sensor ingestion, explainable multi-factor risk scoring, geospatial Digital Twin mapping, OpenCV-assisted image inspection, privacy-preserving citizen reporting, and municipal field officer task management.

---

## Architecture Overview

| Layer | Directory | Tech Stack |
|---|---|---|
| Frontend Web App | `frontend/` | React 18, TypeScript, Vite, Tailwind CSS, React Router, Recharts, React Leaflet, Axios, Socket.IO Client, React Hook Form + Zod |
| Backend API | `backend/` | Node.js, Express, TypeScript, MongoDB / Mongoose (12 models), JWT, bcrypt, Socket.IO, Multer, Zod, Helmet, Rate Limit |
| AI / CV Microservice | `ai-service/` | Python 3.12, FastAPI, Pydantic, NumPy, Pandas, Scikit-learn, OpenCV, optional TensorFlow/Keras adapter |
| Edge IoT Firmware | `esp32/` | ESP32 DevKit V1 / ESP32-S3, JSN-SR04T ultrasonic sensor, Rain ADC sensor, HTTPS ingestion + heartbeat |
| Documentation | `docs/` | Architecture, API, Database Schema, Hardware Integration, AI Model Transparency, Deployment, Testing Report |

---

## Implemented Modules (All 12 Routes)
1. `/login` — Secure JWT Login & Citizen Registration with role-based access control (5 roles).
2. `/dashboard` — Operational Command Centre with 6 Recharts visualisations, time/zone/risk filters, and drill-down links.
3. `/digital-twin` — Interactive React Leaflet GIS map with risk-coded markers, filters, and full asset evidence side panel.
4. `/drain-intelligence` — Live Socket.IO telemetry, calibrated ultrasonic depth & moisture graphs, offline banners, and calibration controls.
5. `/image-inspection` — Drainage photograph upload with validation, OpenCV preprocessing, explicit `SIMULATED CLASSIFICATION` labelling, and manual verification.
6. `/analytics` — Explainable risk model (`R = 0.30W + 0.25D + 0.20Rf + 0.15H + 0.10C`), interactive evaluator, missing-data `INSUFFICIENT_DATA` safeguard, and CSV/JSON export.
7. `/citizen-reporting` — Privacy-preserving public reporting with explicit GPS consent, camera/gallery photo upload, and report ID tracking.
8. `/officer-workspace` — Municipal inspection task queue with 6-stage validated workflow transitions, field notes, verification photos, and audit trail.
9. `/ai-assistant` — Contextual read-only AI operational assistant grounded in live database state.
10. `/alerts` — Unified deduplicated alert centre (`conditionKey` deduplication), acknowledgement, resolution, and task escalation.
11. `/security` — Security posture overview and filterable audit log explorer.
12. `/settings` — Profile settings, ESP32 provisioning (one-time API key), drain registration, configurable risk weights, and admin demo reset.

---

## Development Demo Accounts (Local Demo Mode Only)
When `ENABLE_DEMO_MODE=true`, five role-based demonstration accounts are automatically seeded using the password configured in `DEMO_ADMIN_PASSWORD` (local development default: `DrainCast@Demo2026!`):
- `superadmin@draincast.demo` (`SUPER_ADMIN`)
- `admin@draincast.demo` (`MUNICIPAL_ADMIN`)
- `officer@draincast.demo` (`FIELD_OFFICER`)
- `operator@draincast.demo` (`TECHNICAL_OPERATOR`)
- `citizen@draincast.demo` (`CITIZEN`)

> **Production Warning:** Disable `ENABLE_DEMO_MODE` (`false`) and never use demonstration accounts in any production deployment.

---

## Running Automated Tests
```bash
# Backend unit + integration tests (Vitest + Supertest + MongoDB)
cd backend && npm test

# Python AI Service tests (Pytest + OpenCV + FastAPI TestClient)
cd ai-service && PYTHONPATH=. .venv/bin/pytest -v

# Frontend TypeScript check & production build
cd frontend && npm run typecheck && npm run build
```

See [docs/deployment-guide.md](docs/deployment-guide.md) for MongoDB Atlas, Render, and Netlify deployment instructions, and [docs/testing-report.md](docs/testing-report.md) for verification results.
# draincast-ai
