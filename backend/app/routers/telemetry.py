from collections import deque
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Query, Request
from pydantic import BaseModel, Field

router = APIRouter(prefix="/api/telemetry", tags=["telemetry"])

_MAX_SAMPLES = 60
_recent: deque[dict[str, Any]] = deque(maxlen=_MAX_SAMPLES)
_latest_by_device: dict[str, dict[str, Any]] = {}


class TelemetryReport(BaseModel):
    device: str = Field(default="unknown", max_length=64)
    user_agent: str | None = Field(default=None, max_length=300)
    viewport: str | None = Field(default=None, max_length=64)
    fps: float
    avg_fps: float | None = None
    frame_ms_p50: float
    frame_ms_p95: float
    frame_ms_max: float
    jank_frames: int = 0
    sample_frames: int = 0
    quality: str | None = Field(default=None, max_length=32)
    scene: str | None = Field(default=None, max_length=120)
    shimmer: bool | None = None
    svg_nodes: int | None = None
    dom_nodes: int | None = None
    heap_mb: float | None = None
    url: str | None = Field(default=None, max_length=300)


@router.post("")
def ingest_telemetry(report: TelemetryReport, request: Request):
    entry = report.model_dump()
    entry["received_at"] = datetime.now(timezone.utc).isoformat()
    entry["client_ip"] = request.client.host if request.client else None
    _recent.append(entry)
    _latest_by_device[report.device] = entry
    return {"ok": True}


@router.get("")
def get_telemetry(
    limit: int = Query(default=20, ge=1, le=_MAX_SAMPLES),
    device: str | None = Query(default=None),
):
    items = list(_recent)
    if device:
        items = [x for x in items if x.get("device") == device]
    items = items[-limit:]
    latest = (
        {device: _latest_by_device[device]}
        if device and device in _latest_by_device
        else dict(_latest_by_device)
    )
    return {
        "count": len(items),
        "latest_by_device": latest,
        "recent": items,
    }


@router.delete("")
def clear_telemetry():
    _recent.clear()
    _latest_by_device.clear()
    return {"ok": True}
