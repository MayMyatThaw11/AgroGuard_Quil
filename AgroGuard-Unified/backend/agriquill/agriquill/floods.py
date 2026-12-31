"""Which farms have a flood warning, and how far each farmer has got ready."""

from __future__ import annotations

import time
from concurrent.futures import Future, ThreadPoolExecutor, wait
from datetime import datetime, timedelta
from threading import Lock
from typing import Any, Literal

from pydantic import BaseModel

from . import live
from .config import get_settings
from .ledger import get_ledger
from .store import RecordCache, now_iso

STEPS = ("harvest", "drains", "seed")
KEEP_DAYS = 30
WAIT_S = 12.0
KNOWN_TTL_S = 600.0
UNKNOWN_TTL_S = 60.0
_STORE = RecordCache("contracts.sqlite")
_SOURCE = "flood_ready"
_POOL = ThreadPoolExecutor(max_workers=4, thread_name_prefix="floods")
_LOCK = Lock()
_SEEN: dict[str, tuple[float, dict[str, Any]]] = {}
_PENDING: dict[str, Future[dict[str, Any]]] = {}


class Ready(BaseModel):
    farm_id: str
    done: list[Literal[STEPS]]
    by: str
    at: str


class WarnedFarm(BaseModel):
    farm_id: str
    level: Literal["watch", "high"]
    flood_date: str | None
    parcels: list[dict[str, Any]]
    missing: list[dict[str, Any]]
    ready: Ready | None


class Board(BaseModel):
    farms: list[WarnedFarm]
    unknown: list[str]


def clear() -> None:
    with _LOCK:
        _SEEN.clear()
        _PENDING.clear()


def _current(row: dict[str, Any] | None) -> dict[str, Any] | None:
    if row is None:
        return None
    age = datetime.fromisoformat(now_iso()) - datetime.fromisoformat(row["at"])
    return row if age < timedelta(days=KEEP_DAYS) else None


def ready(farm_id: str) -> dict[str, Any] | None:
    hit = _STORE.get(_SOURCE, farm_id)
    return _current(hit["payload"]) if hit else None


def mark(farm_id: str, done: list[str], by: str) -> dict[str, Any]:
    """An empty list still counts: it tells IT that the farmer has opened the warning."""
    steps = [s for s in STEPS if s in done]
    with _STORE.transaction() as tx:
        known = _current(tx.get(_SOURCE, farm_id))
        if known and known["done"] == steps:
            return known
        row = {"farm_id": farm_id, "done": steps, "by": by, "at": now_iso()}
        digest = tx.put(_SOURCE, farm_id, row, f"agriquill:flood-ready/{farm_id}")
    get_ledger(get_settings().ledger_path).append("flood_ready", {**row, "sha256": digest})
    return row


def _read(farm_id: str) -> dict[str, Any]:
    try:
        out = live.risk(farm_id)
        row = {k: out.get(k) for k in ("level", "flood_date", "parcels", "missing")}
    except Exception:
        # One unreadable farm is listed as unknown. It must not hide the others.
        row = {"level": "unknown"}
    with _LOCK:
        _SEEN[farm_id] = (time.monotonic(), row)
        _PENDING.pop(farm_id, None)
    return row


def _fresh(farm_id: str) -> dict[str, Any] | None:
    at, row = _SEEN.get(farm_id, (0.0, None))
    if row is None:
        return None
    ttl = UNKNOWN_TTL_S if row["level"] == "unknown" else KNOWN_TTL_S
    return row if time.monotonic() - at < ttl else None


def board() -> dict[str, Any]:
    farms = sorted(set(live.contract_farms()) | set(live.SEEDS))
    with _LOCK:
        rows = {farm: row for farm in farms if (row := _fresh(farm)) is not None}
        jobs = {farm: _PENDING.get(farm) for farm in farms if farm not in rows}
        for farm, job in jobs.items():
            if job is None:
                jobs[farm] = _PENDING[farm] = _POOL.submit(_read, farm)
    wait([job for job in jobs.values() if job], timeout=WAIT_S)
    rows |= {farm: job.result() for farm, job in jobs.items() if job and job.done()}
    warned = [farm for farm in farms if rows.get(farm, {}).get("level") in ("watch", "high")]
    return {
        "farms": [{"farm_id": farm, **rows[farm], "ready": ready(farm)} for farm in warned],
        "unknown": [f for f in farms if rows.get(f, {"level": "unknown"})["level"] == "unknown"],
    }
