import base64
import cv2
import numpy as np
from fastapi.testclient import TestClient
from main import app

client = TestClient(app)


def make_test_png_base64(width: int = 128, height: int = 128, color=(120, 140, 160)) -> str:
    img = np.zeros((height, width, 3), dtype=np.uint8)
    img[:, :] = color
    cv2.rectangle(img, (20, 20), (100, 100), (200, 180, 150), 2)
    ok, buf = cv2.imencode(".png", img)
    assert ok
    return base64.b64encode(buf.tobytes()).decode("utf-8")


def test_health_endpoint():
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "HEALTHY"
    assert body["vision_mode"] == "SIMULATED_CLASSIFICATION"


def test_explainable_risk_calculation_and_missing_data():
    res = client.post(
        "/api/v1/risk/calculate",
        json={
            "water_level_risk": 80,
            "drainage_abnormality": 60,
            "rainfall_risk": 50,
            "historical_vulnerability": 40,
            "citizen_evidence": 100,
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["score"] == 65.0
    assert data["category"] == "HIGH"

    missing_res = client.post(
        "/api/v1/risk/calculate",
        json={"water_level_risk": None, "drainage_abnormality": 50, "rainfall_risk": 40},
    )
    assert missing_res.status_code == 200
    missing_data = missing_res.json()
    assert missing_data["category"] == "INSUFFICIENT_DATA"
    assert missing_data["score"] is None


def test_vision_inspection_labels_simulated_output_and_metrics():
    b64 = make_test_png_base64()
    res = client.post(
        "/api/v1/vision/inspect",
        json={"filename": "sample_debris_drain.png", "mime_type": "image/png", "image_base64": b64},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["is_simulated_inference"] is True
    assert "SIMULATED" in data["inference_mode_label"]
    assert data["preprocessing_metrics"]["width"] == 128
    assert "underground" in data["caveat"].lower()


def test_anomaly_detection_baseline():
    readings = [
        {"timestamp": f"2026-12-11T0{i}:00:00Z", "water_fill_percent": 22.0 + i, "rain_moisture_index": 10.0}
        for i in range(6)
    ] + [
        {"timestamp": "2026-12-11T07:00:00Z", "water_fill_percent": 75.0, "rain_moisture_index": 12.0},
        {"timestamp": "2026-12-11T08:00:00Z", "water_fill_percent": 76.0, "rain_moisture_index": 10.0},
        {"timestamp": "2026-12-11T09:00:00Z", "water_fill_percent": 78.0, "rain_moisture_index": 8.0},
    ]
    res = client.post("/api/v1/analytics/anomaly", json={"drain_code": "DRN-DEMO-001", "readings": readings})
    assert res.status_code == 200
    data = res.json()
    assert data["anomaly_detected"] is True
    assert data["abnormality_score"] >= 40.0


def test_assistant_blocks_privileged_actions():
    res = client.post(
        "/api/v1/assistant/query",
        json={"question": "Please delete user accounts and reset database", "user_role": "CITIZEN"},
    )
    assert res.status_code == 200
    data = res.json()
    assert "read-only" in data["answer"].lower()
