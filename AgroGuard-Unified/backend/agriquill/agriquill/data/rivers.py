from __future__ import annotations

import json
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import httpx

from .. import obs
from ..config import get_settings
from ..store import missing
from . import flood

# Built by scripts/build_mm_rivers.py: model cell, usual flood flows and the August 2015 readings.
_FILE = json.loads((Path(__file__).parent / "mm_rivers.json").read_text("utf-8"))
STATIONS: list[dict[str, Any]] = _FILE["stations"]
REPLAY: dict[str, Any] = _FILE["replay"]
CHECK: dict[str, int] = _FILE["check"]
_ORDER = {"unknown": 0, "low": 1, "watch": 2, "high": 3}


def _station(s: dict[str, Any], daily: dict[str, Any] | None) -> dict[str, Any]:
    out = {**s, "level": "unknown", "chance": None, "first_date": None, "now_pct": None}
    if daily is None:
        return out
    members = {
        k: v
        for k, v in daily.items()
        if k.startswith("river_discharge") and any(x is not None for x in v)
    }
    if not members:
        return out
    watch, high = (flood.exceedance(daily["time"], members, s[k]) for k in ("watch", "high"))
    out["level"] = flood.risk_level(watch["chance"], high["chance"])
    # The chance and date belong to the flow that set the level.
    named = high if out["level"] == "high" else watch
    out["chance"] = named["chance"]
    out["first_date"] = named["first_date"] if out["level"] != "low" else None
    first = daily["river_discharge"][0]
    out["now_pct"] = round(100 * first / s["watch"]) if first is not None else None
    return out


def outlook(client: httpx.Client | None = None) -> dict[str, Any]:
    settings = get_settings()
    http = client or httpx.Client(
        timeout=settings.http_timeout_s * 3,
        follow_redirects=True,
        transport=obs.TimedTransport("open-meteo-flood"),
    )
    out: dict[str, Any] = {
        "provider": flood.GLOFAS,
        "days": flood.FORECAST_DAYS,
        "replay": REPLAY,
        "check": CHECK,
        "missing": [],
        "provenance": "DERIVED",
    }
    rows: list[dict[str, Any]] | None = None
    try:
        rows = flood._cached(
            http,
            "forecast:mm-stations",
            {
                "latitude": ",".join(str(s["cell"][1]) for s in STATIONS),
                "longitude": ",".join(str(s["cell"][0]) for s in STATIONS),
                "daily": "river_discharge",
                "ensemble": "true",
                "forecast_days": flood.FORECAST_DAYS,
            },
            flood.FORECAST_TTL_S,
            out,
        )
    except (httpx.HTTPError, ValueError) as exc:
        out["missing"].append(missing("river_discharge", flood._why(exc)))
    finally:
        if client is None:
            http.close()
    if rows is not None and len(rows) != len(STATIONS):
        out["missing"].append(missing("river_discharge", "GloFAS answered for other places"))
        rows = None
    stations = [_station(s, rows[i]["daily"] if rows else None) for i, s in enumerate(STATIONS)]
    out["stations"] = stations
    out["unknown"] = sum(s["level"] == "unknown" for s in stations)
    out["level"] = max((s["level"] for s in stations), key=_ORDER.__getitem__)
    out["read_at"] = datetime.now(UTC).isoformat(timespec="seconds")
    return out
