from __future__ import annotations

import json
import time
import uuid
from datetime import UTC, datetime, timedelta, timezone
from itertools import pairwise
from typing import Any

from .config import get_settings
from .ledger import get_ledger
from .store import connect, data_path, now_iso, sha256

DB = "telemetry.sqlite"
SCHEMA = """
CREATE TABLE IF NOT EXISTS readings (
    device_id TEXT NOT NULL,
    metric TEXT NOT NULL,
    value REAL NOT NULL,
    unit TEXT NOT NULL,
    observed_at TEXT NOT NULL,
    received_at TEXT NOT NULL,
    source TEXT NOT NULL,
    reporter TEXT,
    sha256 TEXT NOT NULL,
    evidence TEXT,
    PRIMARY KEY (device_id, metric, observed_at)
)
"""
FIELD_SCHEMA = """
CREATE TABLE IF NOT EXISTS field_readings (
    event TEXT NOT NULL,
    device_id TEXT NOT NULL,
    metric TEXT NOT NULL,
    observed_at TEXT NOT NULL,
    payload TEXT NOT NULL,
    PRIMARY KEY (event, metric)
)
"""
RECEIPTS = """
CREATE TABLE IF NOT EXISTS field_receipts (
    event TEXT PRIMARY KEY,
    request_hash TEXT NOT NULL,
    receipt TEXT NOT NULL,
    audit TEXT,
    audited INTEGER NOT NULL DEFAULT 0
)
"""
PHOTO_MAX_BYTES = 2_000_000
PHOTO_TYPES = {b"\xff\xd8\xff": "jpg", b"\x89PNG": "png"}
METRICS: dict[str, tuple[str, float, float]] = {
    "water_depth_cm": ("cm", -40.0, 30.0),
    "wind_ms": ("m/s", 0.0, 60.0),
    "temperature_c": ("C", -10.0, 60.0),
    "humidity_pct": ("%", 0.0, 100.0),
    "rain_mm": ("mm", 0.0, 500.0),
    "battery_v": ("V", 0.0, 5.0),
    "dissolved_oxygen_mg_l": ("mg/L", 0.0, 20.0),
    "water_temp_c": ("C", 0.0, 45.0),
    "head_count": ("head", 0.0, 1_000_000.0),
    "feed_kg": ("kg", 0.0, 100_000.0),
    "mortality": ("head", 0.0, 1_000_000.0),
}
STALE_AFTER_H = {"lorawan": 6.0, "agroguard": 6.0, "manual": 72.0}
STUCK_READINGS = 6
REPORT_EVERY_S = 900
ALIASES = {
    "water_depth": "water_depth_cm",
    "depth_cm": "water_depth_cm",
    "water_level_cm": "water_depth_cm",
    "wind": "wind_ms",
    "wind_speed": "wind_ms",
    "wind_speed_ms": "wind_ms",
    "temperature": "temperature_c",
    "temp_c": "temperature_c",
    "humidity": "humidity_pct",
    "relative_humidity": "humidity_pct",
    "rh_pct": "humidity_pct",
    "rain": "rain_mm",
    "rainfall_mm": "rain_mm",
    "battery": "battery_v",
    "bat_v": "battery_v",
    "do": "dissolved_oxygen_mg_l",
    "dissolved_oxygen": "dissolved_oxygen_mg_l",
    "water_temperature": "water_temp_c",
}
MAX_CLOCK_SKEW = timedelta(minutes=5)


class TelemetryError(ValueError):
    pass


def _conn() -> Any:
    conn, lock = connect(DB)
    with lock:
        conn.execute(SCHEMA)
        conn.execute(FIELD_SCHEMA)
        conn.execute(RECEIPTS)
        conn.execute(
            "CREATE INDEX IF NOT EXISTS receipt_submission ON field_receipts("
            "json_extract(receipt,'$.submission_id'), json_extract(receipt,'$.device_id'))"
        )
        conn.execute(
            "CREATE TABLE IF NOT EXISTS audit_work (event TEXT PRIMARY KEY, "
            "claim TEXT, expires REAL NOT NULL DEFAULT 0, attempts INTEGER NOT NULL DEFAULT 0, "
            "due REAL NOT NULL DEFAULT 0, review TEXT)"
        )
        conn.execute("CREATE INDEX IF NOT EXISTS audit_due ON audit_work(due) WHERE review IS NULL")
        conn.execute(
            "CREATE INDEX IF NOT EXISTS audit_pending ON field_receipts(event) "
            "WHERE audited=0 AND audit IS NOT NULL"
        )
        conn.execute(
            "CREATE INDEX IF NOT EXISTS field_recent "
            "ON field_readings(device_id, metric, observed_at)"
        )
        columns = {row[1] for row in conn.execute("PRAGMA table_info(readings)")}
        if "evidence" not in columns:
            conn.execute("ALTER TABLE readings ADD COLUMN evidence TEXT")
    return conn, lock


def save_photo(data: bytes) -> str:
    if len(data) > PHOTO_MAX_BYTES:
        raise TelemetryError(f"photo is larger than {PHOTO_MAX_BYTES // 1000} kB")
    ext = next((e for magic, e in PHOTO_TYPES.items() if data.startswith(magic)), None)
    if ext is None:
        raise TelemetryError("photo must be a JPEG or PNG image")
    digest = sha256(data)
    folder = data_path("evidence")
    folder.mkdir(parents=True, exist_ok=True)
    (folder / f"{digest.split(':')[1]}.{ext}").write_bytes(data)
    return digest


def _moment(value: str) -> str:
    try:
        moment = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError as exc:
        raise TelemetryError(f"observed_at {value!r} is not an ISO timestamp") from exc
    if moment.tzinfo is None:
        raise TelemetryError("observed_at must carry a timezone")
    moment = moment.astimezone(UTC)
    if moment > datetime.now(UTC) + MAX_CLOCK_SKEW:
        raise TelemetryError("observed_at is in the future")
    return moment.isoformat(timespec="seconds")


class ReceiptConflict(ValueError):
    pass


def _claim(event: str, now: float) -> str | None:
    conn, lock = _conn()
    claim = uuid.uuid4().hex
    with lock, conn:
        conn.execute("BEGIN IMMEDIATE")
        changed = conn.execute(
            "UPDATE audit_work SET claim=?, expires=?, attempts=attempts+1 WHERE event=? "
            "AND review IS NULL AND due<=? AND expires<=?",
            (claim, now + 60, event, now, now),
        )
        return claim if changed.rowcount else None


def _run_audit(event: str, now: float | None = None) -> None:
    now = time.time() if now is None else now
    claim = _claim(event, now)
    if not claim:
        return
    conn, lock = _conn()
    with lock:
        row = conn.execute(
            "SELECT f.audit,w.attempts FROM field_receipts f JOIN audit_work w USING(event) "
            "WHERE f.event=? AND w.claim=?",
            (event, claim),
        ).fetchone()
    if not row:
        return
    try:
        payload = json.loads(row["audit"])
        attachment = payload.pop("attachment", None)
        ledger = get_ledger(get_settings().ledger_path)
        ledger.append("telemetry_ingested", payload, once=True)
        if attachment:
            ledger.append("telemetry_photo_attached", attachment, once=True)
    except Exception as exc:
        attempts = row["attempts"]
        with lock, conn:
            conn.execute(
                "UPDATE audit_work SET claim=NULL,expires=0,due=?,review=? "
                "WHERE event=? AND claim=?",
                (
                    now + 2 ** min(attempts, 8),
                    type(exc).__name__ if attempts >= 5 else None,
                    event,
                    claim,
                ),
            )
        raise
    with lock, conn:
        conn.execute("BEGIN IMMEDIATE")
        if conn.execute(
            "DELETE FROM audit_work WHERE event=? AND claim=?", (event, claim)
        ).rowcount:
            conn.execute("UPDATE field_receipts SET audited=1 WHERE event=?", (event,))


def recover_audits(now: float | None = None) -> int:
    now = time.time() if now is None else now
    conn, lock = _conn()
    with lock, conn:
        conn.execute(
            "INSERT OR IGNORE INTO audit_work(event) SELECT event FROM field_receipts "
            "WHERE audited=0 AND audit IS NOT NULL"
        )
        pending = conn.execute(
            "SELECT event FROM audit_work WHERE review IS NULL AND due<=? "
            "AND expires<=? ORDER BY due LIMIT 200",
            (now, now),
        ).fetchall()
    failed = 0
    for row in pending:
        try:
            _run_audit(row["event"], now)
        except Exception:
            failed += 1
    return failed


def submission_reporters(submission: str, device: str) -> list[tuple[str, str]]:
    conn, lock = _conn()
    with lock:
        rows = conn.execute(
            "SELECT event, json_extract(receipt,'$.stored[0].reporter') AS reporter "
            "FROM field_receipts WHERE json_extract(receipt,'$.submission_id')=? "
            "AND json_extract(receipt,'$.device_id')=?",
            (submission, device),
        ).fetchall()
    return [(row["event"], row["reporter"]) for row in rows if row["reporter"]]


def _save_submission(event: str, fingerprint: str, receipt: dict[str, Any]) -> dict[str, Any]:
    conn, lock = _conn()
    with lock, conn:
        conn.execute("BEGIN IMMEDIATE")
        prior = conn.execute("SELECT * FROM field_receipts WHERE event=?", (event,)).fetchone()
        replay = bool(prior)
        if prior:
            if prior["request_hash"] != fingerprint:
                raise ReceiptConflict("submission ID already used for different content")
            receipt = json.loads(prior["receipt"])
        else:
            readings = receipt["stored"]
            for row in readings:
                conn.execute(
                    "INSERT INTO field_readings VALUES (?, ?, ?, ?, ?)",
                    (
                        event,
                        row["device_id"],
                        row["metric"],
                        row["observed_at"],
                        json.dumps(row),
                    ),
                )
            audit = {
                "event": event,
                "device_id": receipt["device_id"],
                "observed_at": receipt["observed_at"],
                "source": receipt["source"],
                "readings": [{"metric": r["metric"], "sha256": r["sha256"]} for r in readings],
            }
            conn.execute(
                "INSERT INTO field_receipts(event,request_hash,receipt,audit) VALUES(?,?,?,?)",
                (
                    event,
                    fingerprint,
                    json.dumps(receipt),
                    json.dumps(audit) if readings else None,
                ),
            )
            if readings:
                conn.execute("INSERT INTO audit_work(event) VALUES(?)", (event,))
    _run_audit(event)
    if replay and receipt.get("source", "").startswith("lorawan:"):
        return {**receipt, "stored": [], "duplicate": True}
    return receipt


CHUNK_BYTES = 256 * 1024


def upload_photo(event: str, digest: str, total: int, offset: int, chunk: bytes) -> dict[str, Any]:
    if (
        not chunk
        or len(chunk) > CHUNK_BYTES
        or offset < 0
        or offset + len(chunk) > total
        or total > PHOTO_MAX_BYTES
    ):
        raise TelemetryError("invalid photo chunk")
    conn, lock = _conn()
    with lock, conn:
        conn.execute("BEGIN IMMEDIATE")
        conn.execute(
            "CREATE TABLE IF NOT EXISTS photo_uploads(event TEXT PRIMARY KEY, "
            "digest TEXT NOT NULL,total INTEGER NOT NULL,body BLOB NOT NULL)"
        )
        row = conn.execute("SELECT receipt FROM field_receipts WHERE event=?", (event,)).fetchone()
        if not row:
            raise ReceiptConflict("reading receipt required first")
        receipt = json.loads(row["receipt"])
        if not receipt["photo_pending"]:
            if receipt.get("evidence") != digest:
                raise ReceiptConflict("photo differs from current evidence")
            conn.execute("DELETE FROM photo_uploads WHERE event=?", (event,))
            return receipt
        prior = conn.execute("SELECT * FROM photo_uploads WHERE event=?", (event,)).fetchone()
        if prior and (prior["digest"] != digest or prior["total"] != total):
            raise ReceiptConflict("an upload with different content is pending")
        data = bytes(prior["body"]) if prior else b""
        if offset == len(data):
            data += chunk
        elif data[offset : offset + len(chunk)] != chunk:
            raise ReceiptConflict("photo offset or content does not match")
        if len(data) < total:
            conn.execute(
                "INSERT OR REPLACE INTO photo_uploads VALUES(?,?,?,?)", (event, digest, total, data)
            )
            return {
                "next_offset": len(data),
                "submission_id": receipt["submission_id"],
                "assignment_revision": receipt.get("assignment_revision"),
                "device_id": receipt["device_id"],
                "photo_pending": True,
            }
        if sha256(data) != digest:
            raise TelemetryError("photo digest mismatch")
    attached = attach_photo(event, data)
    with lock, conn:
        conn.execute("DELETE FROM photo_uploads WHERE event=?", (event,))
    return attached


def attach_photo(event: str, data: bytes) -> dict[str, Any]:
    receipt = _store_photo(event, data)
    _run_audit(event)
    return receipt


def _store_photo(event: str, data: bytes) -> dict[str, Any]:
    conn, lock = _conn()
    with lock, conn:
        conn.execute("BEGIN IMMEDIATE")
        record = conn.execute(
            "SELECT receipt, audit FROM field_receipts WHERE event=?", (event,)
        ).fetchone()
        if not record:
            raise ReceiptConflict("reading receipt required first")
        receipt = json.loads(record["receipt"])
        digest = sha256(data)
        if not receipt["photo_pending"]:
            if receipt.get("evidence") == digest:
                return receipt
            raise ReceiptConflict("no pending photo for this reading")
        save_photo(data)
        for row in receipt["stored"]:
            row["evidence"] = digest
            row.pop("sha256", None)
            row["sha256"] = sha256(json.dumps(row, sort_keys=True).encode())
            conn.execute(
                "UPDATE field_readings SET payload=? WHERE event=? AND metric=?",
                (json.dumps(row), event, row["metric"]),
            )
        conn.execute("INSERT OR REPLACE INTO audit_work(event) VALUES(?)", (event,))
        receipt.update(photo_pending=False, evidence=digest)
        audit = json.loads(record["audit"])
        audit["attachment"] = {
            "event": event,
            "device_id": receipt["device_id"],
            "evidence": digest,
            "readings": [{"metric": r["metric"], "sha256": r["sha256"]} for r in receipt["stored"]],
        }
        conn.execute(
            "UPDATE field_receipts SET receipt=?, audit=?, audited=0 WHERE event=?",
            (json.dumps(receipt), json.dumps(audit), event),
        )
        return receipt


def ingest(
    device_id: str,
    observed_at: str,
    values: dict[str, Any],
    source: str,
    reporter: str | None = None,
    evidence: str | None = None,
    *,
    event: str | None = None,
    submission_id: str | None = None,
    photo_pending: bool = False,
    assignment_revision: int | None = None,
) -> dict[str, Any]:
    if not device_id or len(device_id) > 120:
        raise TelemetryError("device_id is required and at most 120 characters")
    stamp = _moment(observed_at)
    if event:
        stamp = (
            datetime.fromisoformat(observed_at.replace("Z", "+00:00")).astimezone(UTC).isoformat()
        )
    stored: list[dict[str, Any]] = []
    rejected: list[dict[str, str]] = []
    received = now_iso()
    conn, lock = _conn()
    for raw_key, raw in values.items():
        metric = ALIASES.get(raw_key, raw_key)
        if metric not in METRICS:
            rejected.append({"field": raw_key, "reason": "unknown metric"})
            continue
        unit, lo, hi = METRICS[metric]
        if isinstance(raw, bool) or not isinstance(raw, (int, float)) or raw != raw:
            rejected.append({"field": raw_key, "reason": "not a number"})
            continue
        if not lo <= float(raw) <= hi:
            rejected.append({"field": raw_key, "reason": f"outside plausible range {lo}..{hi}"})
            continue
        row = {
            "device_id": device_id,
            "metric": metric,
            "value": float(raw),
            "unit": unit,
            "observed_at": stamp,
            "received_at": received,
            "source": source,
            "reporter": reporter,
            "evidence": evidence,
        }
        row["sha256"] = sha256(json.dumps(row, sort_keys=True).encode("utf-8"))
        if event:
            if any(r["metric"] == metric for r in stored):
                raise TelemetryError("duplicate metric in one submission")
            stored.append(row)
            continue
        with lock:
            cur = conn.execute(
                "INSERT OR IGNORE INTO readings (device_id, metric, value, unit, observed_at, "
                "received_at, source, reporter, sha256, evidence) VALUES (:device_id, :metric, "
                ":value, :unit, :observed_at, :received_at, :source, :reporter, :sha256, "
                ":evidence)",
                row,
            )
            conn.commit()
        if cur.rowcount:
            stored.append(row)
    if event:
        fingerprint = sha256(
            json.dumps(
                [device_id, stamp, values, reporter, evidence, photo_pending], sort_keys=True
            ).encode()
        )
        return _save_submission(
            event,
            fingerprint,
            {
                "submission_id": submission_id,
                "source": source,
                "accepted_at": received,
                "event_id": event,
                **(
                    {"assignment_revision": assignment_revision}
                    if assignment_revision is not None
                    else {}
                ),
                "device_id": device_id,
                "observed_at": stamp,
                "stored": stored,
                "rejected": rejected,
                "photo_pending": photo_pending and bool(stored),
            },
        )
    if stored:
        get_ledger(get_settings().ledger_path).append(
            "telemetry_ingested",
            {
                "device_id": device_id,
                "observed_at": stamp,
                "source": source,
                "readings": [{"metric": r["metric"], "sha256": r["sha256"]} for r in stored],
            },
        )
    return {"device_id": device_id, "observed_at": stamp, "stored": stored, "rejected": rejected}


def latest(device_id: str, metric: str) -> dict[str, Any] | None:
    conn, lock = _conn()
    with lock:
        row = conn.execute(
            "SELECT * FROM readings WHERE device_id = ? AND metric = ? "
            "ORDER BY observed_at DESC LIMIT 1",
            (device_id, metric),
        ).fetchone()
        manual = conn.execute(
            "SELECT payload FROM field_readings WHERE device_id=? AND metric=? "
            "ORDER BY observed_at DESC, rowid DESC LIMIT 1",
            (device_id, metric),
        ).fetchone()
    if manual:
        reading = json.loads(manual["payload"])
        if row is None or reading["observed_at"] >= row["observed_at"]:
            return reading
    return dict(row) if row else None


def series(device_id: str, metric: str, since: str | None = None) -> list[dict[str, Any]]:
    conn, lock = _conn()
    with lock:
        rows = conn.execute(
            "SELECT * FROM readings WHERE device_id = ? AND metric = ? AND observed_at >= ? "
            "ORDER BY observed_at",
            (device_id, metric, since or ""),
        ).fetchall()
        manual = conn.execute(
            "SELECT payload FROM field_readings WHERE device_id=? AND metric=? AND observed_at>=? "
            "ORDER BY observed_at, rowid",
            (device_id, metric, since or ""),
        ).fetchall()
    merged = [dict(r) for r in rows] + [json.loads(r["payload"]) for r in manual]
    return sorted(merged, key=lambda r: r["observed_at"])


def health(device_id: str, metric: str) -> dict[str, Any]:
    recent = series(device_id, metric, (datetime.now(UTC) - timedelta(days=14)).isoformat())
    out: dict[str, Any] = {"device_id": device_id, "metric": metric, "issues": []}
    if not recent:
        out.update(status="silent", last_seen=None)
        out["issues"].append("no reading in 14 days")
        return out
    last = recent[-1]
    age_h = (datetime.now(UTC) - datetime.fromisoformat(last["observed_at"])).total_seconds() / 3600
    kind = last["source"].split(":")[0]
    out.update(
        last_seen=last["observed_at"],
        last_source=last["source"],
        age_h=round(age_h, 1),
        readings_24h=sum(
            1
            for r in recent
            if datetime.fromisoformat(r["observed_at"]) >= datetime.now(UTC) - timedelta(hours=24)
        ),
    )
    if age_h > STALE_AFTER_H.get(kind, 24.0):
        out["issues"].append(f"stale: last {kind} reading {round(age_h)} h ago")
    sensed = [r["value"] for r in recent if r["source"].startswith("lorawan")][-STUCK_READINGS:]
    if len(sensed) == STUCK_READINGS and max(sensed) - min(sensed) < 0.05:
        out["issues"].append(f"stuck: last {STUCK_READINGS} sensor readings identical")
    battery = latest(device_id, "battery_v")
    if battery is not None:
        out["battery_v"] = battery["value"]
    out["status"] = "ok" if not out["issues"] else "attention"
    return out


def report_gaps(
    device_id: str, metric: str, start: datetime, end: datetime, every_s: int = REPORT_EVERY_S
) -> dict[str, Any]:
    expected = int((end - start).total_seconds() // every_s)
    slots = {
        round((datetime.fromisoformat(r["observed_at"]) - start).total_seconds() / every_s)
        for r in series(device_id, metric, start.isoformat(timespec="seconds"))
        if not r["source"].startswith("manual")
    }
    received = sorted(s for s in slots if 0 <= s < expected)
    gaps = [
        {
            "from": (start + timedelta(seconds=every_s * max(before, 0))).isoformat(),
            "to": (start + timedelta(seconds=every_s * after)).isoformat(),
            "missing": after - before - 1,
        }
        for before, after in pairwise([-1, *received, expected])
        if after - before > 1
    ]
    return {
        "expected": expected,
        "received": len(received),
        "missing": expected - len(received),
        "gaps": gaps,
    }


def daily_means(device_id: str, metric: str, days: int, offset_s: int = 0) -> list[float | None]:
    zone = timezone(timedelta(seconds=offset_s))
    start = (datetime.now(zone) - timedelta(days=days)).date()
    since = datetime.combine(start, datetime.min.time(), zone).astimezone(UTC)
    buckets: dict[str, list[float]] = {}
    for row in series(device_id, metric, since.isoformat(timespec="seconds")):
        day = datetime.fromisoformat(row["observed_at"]).astimezone(zone).date().isoformat()
        buckets.setdefault(day, []).append(row["value"])
    out: list[float | None] = []
    for offset in range(days):
        key = (start + timedelta(days=offset + 1)).isoformat()
        values = buckets.get(key)
        out.append(round(sum(values) / len(values), 2) if values else None)
    return out


def parse_ttn(body: dict[str, Any]) -> tuple[str, str, dict[str, Any]]:
    try:
        device = body["end_device_ids"]["device_id"]
        uplink = body["uplink_message"]
    except (KeyError, TypeError) as exc:
        raise TelemetryError("not a The Things Stack uplink message") from exc
    decoded = uplink.get("decoded_payload")
    if not isinstance(decoded, dict):
        raise TelemetryError("uplink has no decoded_payload; configure a payload formatter")
    stamp = body.get("received_at") or uplink.get("received_at")
    if not stamp:
        raise TelemetryError("uplink has no received_at")
    return str(device), str(stamp), decoded


def parse_chirpstack(body: dict[str, Any]) -> tuple[str, str, dict[str, Any]]:
    info = body.get("deviceInfo")
    if not isinstance(info, dict) or not (info.get("deviceName") or info.get("devEui")):
        raise TelemetryError("not a ChirpStack uplink event")
    decoded = body.get("object")
    if not isinstance(decoded, dict):
        raise TelemetryError("uplink has no decoded object; configure a device codec")
    if not body.get("time"):
        raise TelemetryError("uplink has no time")
    return str(info.get("deviceName") or info["devEui"]), str(body["time"]), decoded
