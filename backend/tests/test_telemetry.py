from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_telemetry_ingest_get_and_clear():
    res = client.delete("/api/telemetry")
    assert res.status_code == 200

    payload = {
        "device": "apolosign-kiosk",
        "viewport": "1920x1080@1",
        "fps": 18.5,
        "avg_fps": 16.2,
        "frame_ms_p50": 54.1,
        "frame_ms_p95": 88.4,
        "frame_ms_max": 124.0,
        "jank_frames": 140,
        "sample_frames": 162,
        "quality": "low",
        "scene": "04 · Frozen Ice Lake Drift",
        "shimmer": True,
        "svg_nodes": 480,
        "dom_nodes": 820,
        "heap_mb": 42.5,
    }
    post = client.post("/api/telemetry", json=payload)
    assert post.status_code == 200
    assert post.json() == {"ok": True}

    got = client.get("/api/telemetry?device=apolosign-kiosk")
    assert got.status_code == 200
    body = got.json()
    assert body["count"] == 1
    assert body["latest_by_device"]["apolosign-kiosk"]["fps"] == 18.5
    assert body["latest_by_device"]["apolosign-kiosk"]["frame_ms_p95"] == 88.4
    assert body["recent"][0]["scene"] == "04 · Frozen Ice Lake Drift"

    client.delete("/api/telemetry")
    empty = client.get("/api/telemetry").json()
    assert empty["count"] == 0
