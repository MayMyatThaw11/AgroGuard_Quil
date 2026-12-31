from __future__ import annotations

import asyncio
import json
import sqlite3
import time
import uuid
from collections.abc import AsyncIterator, Callable, Iterator
from contextlib import asynccontextmanager, contextmanager
from datetime import UTC, datetime
from typing import Any

from . import knowledge, outages, sitecontext, vault
from .config import get_settings
from .data import ecocrop, fao_pack, farm_sites, regions
from .ledger import get_ledger
from .store import connect, now_iso

MAX_RUNS = 200
ERROR_CHARS = 200
MAX_ATTEMPTS = 3
RETRY_DELAY_S = 30.0
STALLED_AFTER_S = 3600.0


def _ecocrop_sync() -> dict[str, Any]:
    payload = ecocrop.sync(list(ecocrop.ASEAN_CROPS))
    ecocrop._STORE.clear()
    return {"crops": len(payload["crops"]), "not_found": payload["not_found"]}


def _contract_watch() -> dict[str, Any]:
    from . import live

    farms = sorted(set(live.SEEDS) | set(live.contract_farms()))
    out: dict[str, Any] = {}
    for farm_id in farms:
        try:
            result = live.watch(farm_id)
        except Exception as exc:  # one broken farm must not stop the others
            error = f"{type(exc).__name__}: {exc}"[:ERROR_CHARS]
            out[farm_id] = {"status": "FAILED", "error": error}
            continue
        out[farm_id] = {"status": result["live"]["status"], "proposals": len(result["proposals"])}
    return out


WATCH_JOB = "contract_watch"
JOBS: dict[str, tuple[str, Callable[[], dict[str, Any]]]] = {
    WATCH_JOB: (
        "Re-plan every registered contract from live weather and telemetry and raise proposals.",
        _contract_watch,
    ),
    "faostat_sync": (
        "Download the FAOSTAT QCL bulk file (crops and livestock) and pack ASEAN-11 and World.",
        fao_pack.sync_faostat,
    ),
    "crop_calendar_sync": (
        "Fetch FAO Crop Calendar entries for the ASEAN-11 (only MM and TL are covered).",
        fao_pack.sync_crop_calendar,
    ),
    "farm_sites_sync": (
        "Find mapped farmland polygons near each demo town in OpenStreetMap and cross-check them.",
        farm_sites.build,
    ),
    "regions_snapshot": (
        "Rebuild the real-data snapshot of the demo farm regions from CHIRPS, NASA POWER and FAO.",
        regions.build,
    ),
    "ecocrop_sync": ("Refresh the FAO EcoCrop requirements for the ASEAN crop set.", _ecocrop_sync),
    "gvp_volcano_sync": (
        "Fetch the Smithsonian GVP Holocene volcano list and pack the ASEAN box plus a margin.",
        sitecontext.sync_volcanoes,
    ),
    "vault_sync": (
        "Rewrite each farm file in the vault and add today's depth band and ET0 to it.",
        vault.dawn_sync,
    ),
    "knowledge_index": (
        "Rebuild the docs and vault search index when files changed.",
        knowledge.build,
    ),
}

_RUNS: dict[str, dict[str, Any]] = {}
_TASKS: dict[str, asyncio.Task[None]] = {}


@contextmanager
def _db() -> Iterator[sqlite3.Connection]:
    conn, lock = connect("jobs.sqlite")
    with lock, conn:
        conn.execute("BEGIN IMMEDIATE")
        conn.execute(
            "CREATE TABLE IF NOT EXISTS runs (seq INTEGER PRIMARY KEY AUTOINCREMENT, "
            "run_id TEXT UNIQUE NOT NULL, job TEXT NOT NULL, retry_of TEXT UNIQUE, "
            "payload TEXT NOT NULL)"
        )
        conn.execute(
            "CREATE TABLE IF NOT EXISTS claims (job TEXT, period TEXT, attempts INTEGER NOT NULL, "
            "state TEXT NOT NULL, token TEXT NOT NULL, expires REAL NOT NULL, "
            "PRIMARY KEY (job, period))"
        )
        yield conn


def _save(record: dict[str, Any]) -> None:
    with _db() as conn:
        conn.execute(
            "INSERT INTO runs(run_id,job,retry_of,payload) VALUES(?,?,?,?) "
            "ON CONFLICT(run_id) DO UPDATE SET payload=excluded.payload",
            (
                record["run_id"],
                record["job"],
                record.get("retry_of"),
                json.dumps(record, default=str),
            ),
        )


def _stored(where: str, value: str) -> dict[str, Any] | None:
    with _db() as conn:
        row = conn.execute(f"SELECT payload FROM runs WHERE {where}=?", (value,)).fetchone()
    return json.loads(row["payload"]) if row else None


def _latest() -> dict[str, dict[str, Any]]:
    with _db() as conn:
        rows = conn.execute(
            "SELECT payload FROM runs WHERE seq IN (SELECT MAX(seq) FROM runs GROUP BY job)"
        ).fetchall()
    return {run["job"]: run for run in (json.loads(row["payload"]) for row in rows)}


def _waiting_s(run: dict[str, Any]) -> float:
    since = datetime.fromisoformat(run.get("started_at") or run["queued_at"])
    return (datetime.now(UTC) - since).total_seconds()


def _stalled(run: dict[str, Any]) -> bool:
    return run["status"] in ("QUEUED", "RUNNING") and _waiting_s(run) >= STALLED_AFTER_S


def problems() -> list[dict[str, Any]]:
    out = []
    for run in _latest().values():
        stalled = _stalled(run)
        if stalled or run["status"] == "FAILED":
            out.append(
                {
                    "run_id": run["run_id"],
                    "job": run["job"],
                    "status": "STALLED" if stalled else "FAILED",
                    "error": str(run.get("error") or "").split(":", 1)[0] or None,
                    "waiting_s": round(_waiting_s(run)),
                    "finished_at": run.get("finished_at"),
                }
            )
    return sorted(out, key=lambda row: row["waiting_s"], reverse=True)


def catalog() -> list[dict[str, Any]]:
    last = _latest()
    for run in _RUNS.values():
        last[run["job"]] = run
    return [
        {"name": name, "description": desc, "last_run": last.get(name)}
        for name, (desc, _) in JOBS.items()
    ]


def status(run_id: str) -> dict[str, Any] | None:
    return _RUNS.get(run_id) or _stored("run_id", run_id)


def _active(name: str) -> dict[str, Any] | None:
    return next(
        (r for r in _RUNS.values() if r["job"] == name and r["status"] in ("QUEUED", "RUNNING")),
        None,
    )


async def _execute(record: dict[str, Any], fn: Callable[[], dict[str, Any]]) -> None:
    record["status"] = "RUNNING"
    record["started_at"] = now_iso()
    _save(record)
    try:
        record["result"] = await asyncio.to_thread(fn)
        record["status"] = "COMPLETED"
    except Exception as exc:  # a failed job is recorded, never raised into the loop
        record["status"] = "FAILED"
        record["error"] = f"{type(exc).__name__}: {exc}"[:ERROR_CHARS]
    record["finished_at"] = now_iso()
    _save(record)
    get_ledger(get_settings().ledger_path).append(
        "job_run", {"job": record["job"], "run_id": record["run_id"], "status": record["status"]}
    )


def _start(name: str, retry_of: str | None = None) -> dict[str, Any]:
    record: dict[str, Any] = {
        "run_id": f"job_{uuid.uuid4().hex[:12]}",
        "job": name,
        "status": "QUEUED",
        "queued_at": now_iso(),
        **({"retry_of": retry_of} if retry_of else {}),
    }
    _save(record)
    _RUNS[record["run_id"]] = record
    while len(_RUNS) > MAX_RUNS:
        _RUNS.pop(next(iter(_RUNS)))
    task = asyncio.get_running_loop().create_task(_execute(record, JOBS[name][1]))
    _TASKS[record["run_id"]] = task
    task.add_done_callback(lambda _: _TASKS.pop(record["run_id"], None))
    return record


def start(name: str) -> dict[str, Any]:
    if name not in JOBS:
        raise KeyError(name)
    return _active(name) or _start(name)


def retry(run_id: str) -> dict[str, Any]:
    failed = status(run_id)
    if failed is None or failed["job"] not in JOBS:
        raise KeyError(run_id)
    earlier = _stored("retry_of", run_id)
    if earlier is not None:
        return status(earlier["run_id"]) or earlier
    if failed["status"] != "FAILED" and not _stalled(failed):
        raise ValueError("only a failed or stalled run can be tried again")
    if _active(failed["job"]) is not None:
        raise ValueError("this job is already running")
    try:
        return _start(failed["job"], run_id)
    except sqlite3.IntegrityError:
        won = _stored("retry_of", run_id)
        if won is None:
            raise
        return won


def _claim(name: str, period: str) -> str | None:
    now, token = time.time(), uuid.uuid4().hex
    with _db() as conn:
        changed = conn.execute(
            "INSERT INTO claims VALUES(?,?,1,'RUNNING',?,?) ON CONFLICT(job,period) DO UPDATE SET "
            "attempts=attempts+1, state='RUNNING', token=excluded.token, expires=excluded.expires "
            "WHERE attempts<? AND (state='FAILED' OR (state='RUNNING' AND expires<=?))",
            (name, period, token, now + STALLED_AFTER_S, MAX_ATTEMPTS, now),
        ).rowcount
    return token if changed else None


async def run_period(name: str, period: str) -> dict[str, Any] | None:
    token = _claim(name, period)
    if token is None:
        return None
    record = await run_now(name)
    with _db() as conn:
        conn.execute(
            "UPDATE claims SET state=? WHERE job=? AND period=? AND token=?",
            (record["status"], name, period, token),
        )
    return record


async def run_now(name: str) -> dict[str, Any]:
    record = start(name)
    task = _TASKS.get(record["run_id"])
    if task is not None:
        await task
    return record


async def scheduler(interval_s: float, names: list[str]) -> None:
    while True:
        period = str(int(time.time() // interval_s))
        for name in names:
            for attempt in range(MAX_ATTEMPTS):
                record = await run_period(name, period)
                if record is None or record["status"] == "COMPLETED":
                    break
                if attempt < MAX_ATTEMPTS - 1:
                    await asyncio.sleep(RETRY_DELAY_S * 2**attempt)
        await asyncio.sleep(interval_s - time.time() % interval_s)


@asynccontextmanager
async def background() -> AsyncIterator[None]:
    settings = get_settings()
    tasks = [asyncio.create_task(outages.watch())]
    if settings.job_interval_s > 0:
        data_jobs = [n for n in JOBS if n != WATCH_JOB]
        tasks.append(asyncio.create_task(scheduler(settings.job_interval_s, data_jobs)))
    if settings.watch_interval_s > 0:
        tasks.append(asyncio.create_task(scheduler(settings.watch_interval_s, [WATCH_JOB])))
    try:
        yield
    finally:
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
