from __future__ import annotations

import asyncio
import json
import logging
import sqlite3
import time
import uuid
from collections.abc import Iterable, Iterator, Mapping
from contextlib import contextmanager
from datetime import UTC, datetime
from typing import Any

from . import live, obs, telemetry
from .store import connect, data_path, record_id

LOG = logging.getLogger(__name__)
PATHS = ("records", "photos")
TARGET_S = {"records": 1800, "photos": 21600}
REPAIR_S = 3600
EVERY_S = 60
VERIFIED_BY = 2
WAITING_LIMIT = 100
UPLOADS = {
    "records": ("/telemetry/readings", "/telemetry/ttn", "/telemetry/chirpstack"),
    "photos": ("/telemetry/readings/photo",),
}
_CHECK = "service-check:"
_FAILED_SEEN: dict[str, int] = {}


@contextmanager
def _db() -> Iterator[sqlite3.Connection]:
    conn, lock = connect("service.sqlite")
    with lock, conn:
        conn.execute("BEGIN IMMEDIATE")
        conn.execute("CREATE TABLE IF NOT EXISTS checks (path TEXT PRIMARY KEY, at REAL, ok INT)")
        conn.execute(
            "CREATE TABLE IF NOT EXISTS outages (path TEXT, started REAL, ended REAL, cause TEXT, "
            "checks INT, failed_uploads INT, PRIMARY KEY (path, started))"
        )
        yield conn


def _check_records() -> None:
    conn, lock = telemetry._conn()
    event = _CHECK + uuid.uuid4().hex
    with lock:
        with conn:
            conn.execute(
                "INSERT INTO field_receipts(event,request_hash,receipt) VALUES(?,'','{}')", (event,)
            )
        found = conn.execute("SELECT 1 FROM field_receipts WHERE event=?", (event,)).fetchone()
        with conn:
            conn.execute(
                "DELETE FROM field_receipts WHERE event>=? AND event<?", (_CHECK, "service-check;")
            )
    if found is None:
        raise OSError("the check record was not saved")


def _check_photos() -> None:
    _check_records()
    data = b"\x89PNG" + uuid.uuid4().bytes
    name = telemetry.save_photo(data).split(":")[1]
    path = data_path("evidence") / f"{name}.png"
    saved = path.read_bytes()
    path.unlink()
    if saved != data:
        raise OSError("the check photo was changed")


def _new_failures(path: str) -> int:
    total = sum(
        r["errors_5xx"]
        for r in obs.routes()
        if r["method"] in {"POST", "PUT"} and r["route"].endswith(UPLOADS[path])
    )
    before = _FAILED_SEEN.get(path, 0)
    _FAILED_SEEN[path] = total
    return max(0, total - before)


def note(path: str, ok: bool, now: float, failed_uploads: int = 0) -> None:
    with _db() as conn:
        last = conn.execute("SELECT at FROM checks WHERE path=?", (path,)).fetchone()
        if last and now <= last["at"]:
            return
        conn.execute("INSERT OR REPLACE INTO checks VALUES (?,?,?)", (path, now, ok))
        opened = conn.execute(
            "SELECT started FROM outages WHERE path=? AND ended IS NULL", (path,)
        ).fetchone()
        missed = int((now - last["at"]) // EVERY_S) if last else 0
        if missed < VERIFIED_BY:
            missed = 0
        checks = missed + (not ok)
        if opened is None and checks:
            start = last["at"] + EVERY_S if missed else now
            cause = "no_check" if missed else "check_failed"
            conn.execute(
                "INSERT INTO outages VALUES (?,?,NULL,?,?,?)",
                (path, start, cause, checks, failed_uploads),
            )
        else:
            conn.execute(
                "UPDATE outages SET checks=checks+?, failed_uploads=failed_uploads+? "
                "WHERE path=? AND ended IS NULL",
                (checks, failed_uploads, path),
            )
        if ok:
            conn.execute("UPDATE outages SET ended=? WHERE path=? AND ended IS NULL", (now, path))


def check(now: float | None = None) -> None:
    for path, probe in (("records", _check_records), ("photos", _check_photos)):
        try:
            probe()
            ok = True
        except (OSError, sqlite3.Error, telemetry.TelemetryError) as exc:
            LOG.warning("upload check failed for %s: %s", path, type(exc).__name__)
            ok = False
        note(path, ok, time.time() if now is None else now, _new_failures(path))


async def watch() -> None:
    while True:
        work = asyncio.create_task(asyncio.to_thread(check))
        try:
            await asyncio.wait({work})
        except asyncio.CancelledError:
            await asyncio.wait({work})
            raise
        if error := work.exception():
            LOG.warning("upload check could not be recorded: %s", type(error).__name__)
        await asyncio.sleep(EVERY_S)


def paths(now: float | None = None) -> list[dict[str, Any]]:
    now = time.time() if now is None else now
    with _db() as conn:
        seen = {r["path"]: dict(r) for r in conn.execute("SELECT * FROM checks")}
    out = []
    for path in PATHS:
        last = seen.get(path)
        state = "working" if last and last["ok"] else "down"
        if last is None or now - last["at"] > EVERY_S * VERIFIED_BY:
            state = "not_checked"
        out.append({"path": path, "state": state, "checked_at": _iso(last["at"]) if last else None})
    return out


def history(since: float) -> list[dict[str, Any]]:
    with _db() as conn:
        rows = conn.execute(
            "SELECT * FROM outages WHERE ended IS NULL OR ended>=? ORDER BY started DESC, path",
            (since,),
        ).fetchall()
    return [
        {**dict(r), "verified": r["checks"] + (r["failed_uploads"] > 0) >= VERIFIED_BY}
        for r in rows
    ]


def _pauses(
    path: str, rows: Iterable[Mapping[str, Any]], start: float, end: float
) -> list[tuple[float, float]]:
    spans = sorted(
        (max(r["started"], start), min(r["ended"] or end, end))
        for r in rows
        if r["path"] == path and r["verified"]
    )
    out: list[tuple[float, float]] = []
    for begin, stop in spans:
        if out and begin <= out[-1][1]:
            out[-1] = (out[-1][0], max(out[-1][1], stop))
        elif stop > begin:
            out.append((begin, stop))
    return out


def wait(
    path: str, since: float, until: float, rows: Iterable[Mapping[str, Any]]
) -> dict[str, Any]:
    original = deadline = since + TARGET_S[path]
    for begin, stop in _pauses(path, rows, since, until):
        if begin >= deadline:
            break
        deadline += stop - begin
    waited = until - since
    return {
        "deadline": original,
        "adjusted_deadline": deadline,
        "waited_s": round(waited),
        "counted_s": round(waited - (deadline - original)),
        "late": until > deadline,
    }


def _iso(value: float | None) -> str | None:
    return None if value is None else datetime.fromtimestamp(value, UTC).isoformat()


def _photos_waiting(now: float) -> list[dict[str, Any]]:
    conn, lock = telemetry._conn()
    with lock:
        rows = conn.execute(
            "SELECT event, receipt FROM field_receipts "
            "WHERE json_extract(receipt,'$.photo_pending')=1 "
            "ORDER BY json_extract(receipt,'$.accepted_at') LIMIT ?",
            (WAITING_LIMIT,),
        ).fetchall()
    if not rows:
        return []
    receipts = [(r["event"], json.loads(r["receipt"])) for r in rows]
    start = datetime.fromisoformat(receipts[0][1]["accepted_at"]).timestamp()
    owners, stopped = live.device_owners(), history(start)
    out = []
    for event, receipt in receipts:
        since = datetime.fromisoformat(receipt["accepted_at"]).timestamp()
        found = wait("photos", since, now, stopped)
        out.append(
            {
                "reference": record_id(event),
                "farm_id": next(iter(sorted(owners.get(receipt["device_id"], ()))), None),
                "device": receipt["device_id"],
                "since": receipt["accepted_at"],
                **found,
                "deadline": _iso(found["deadline"]),
                "adjusted_deadline": _iso(found["adjusted_deadline"]),
            }
        )
    return out


def view(days: int = 7) -> dict[str, Any]:
    now = time.time()
    return {
        "rows": paths(now),
        "outages": [
            {
                **row,
                "started": _iso(row["started"]),
                "ended": _iso(row["ended"]),
                "repair_due": _iso(row["started"] + REPAIR_S),
                "repair_late": (row["ended"] or now) > row["started"] + REPAIR_S,
            }
            for row in history(now - days * 86400)
        ],
        "photos_waiting": _photos_waiting(now),
    }
