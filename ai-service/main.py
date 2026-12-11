import os
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.api.routes import router as v1_router

app = FastAPI(
    title="DRAINCAST AI - Intelligence & Computer Vision Service",
    description="Modular FastAPI service providing OpenCV image preprocessing, simulated/pluggable vision inference, explainable drainage risk assessment, and anomaly detection.",
    version="1.0.0",
)

origins_raw = os.getenv("AI_CORS_ORIGINS", "http://localhost:5173,http://localhost:5000")
origins = [o.strip() for o in origins_raw.split(",") if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(v1_router)


@app.get("/health")
def health_check():
    return {
        "status": "HEALTHY",
        "service": "draincast-ai-intelligence",
        "team": "AQUA KAVACHA AI",
        "vision_mode": "CONFIGURED_MODEL" if os.getenv("VISION_MODEL_PATH") else "SIMULATED_CLASSIFICATION",
        "assistant_mode": "EXTERNAL_AI" if os.getenv("EXTERNAL_AI_API_KEY") else "RULE_BASED_DEMO_ADAPTER",
    }
