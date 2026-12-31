from __future__ import annotations

import hashlib
import json
import logging
import sqlite3
import threading
import time
from collections.abc import Callable, Iterator, Mapping
from contextlib import contextmanager
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any

from . import ledger as _ledger
from .config import get_settings
from .ledger import get_ledger

LOG = logging.getLogger(__name__)

_LOCK = threading.Lock()
_CONNS: dict[str, tuple[sqlite3.Connection, threading.Lock]] = {}

SCHEMA = """
CREATE TABLE IF NOT EXISTS records (
    source TEXT NOT NULL,
    key TEXT NOT NULL,
    fetched_at REAL NOT NULL,
    expires_at REAL,
    sha256 TEXT NOT NULL,
    url TEXT NOT NULL,
    payload TEXT NOT NULL,
    PRIMARY KEY (source, key)
)
"""
PREFIX_QUERY = "SELECT payload FROM records WHERE source = ? AND key >= ? AND key < ?"


class RecordConflict(ValueError):
    pass


def _after(prefix: str) -> str:
    return prefix[:-1] + chr(ord(prefix[-1]) + 1)


def record_id(*parts: str) -> str:
    return hashlib.sha256("|".join(parts).encode("utf-8")).hexdigest()[:16]


def sha256(data: bytes) -> str:
    return "sha256:" + hashlib.sha256(data).hexdigest()


def now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def latest_local_date() -> date:
    """The furthest "today" among the countries served, for refusing dates in the future."""
    # People type their own local date. Yangon is 6.5 hours ahead of UTC and eastern Indonesia 9.
    return (datetime.now(UTC) + timedelta(hours=9)).date()


def data_path(name: str) -> Path:
    return Path(get_settings().data_dir) / name


def connect(name: str) -> tuple[sqlite3.Connection, threading.Lock]:
    path = data_path(name).resolve()
    key = str(path)
    with _LOCK:
        found = _CONNS.get(key)
        if found is None:
            path.parent.mkdir(parents=True, exist_ok=True)
            conn = sqlite3.connect(key, check_same_thread=False, timeout=30)
            conn.row_factory = sqlite3.Row
            conn.execute("PRAGMA journal_mode=WAL")
            if name == "contracts.sqlite":
                with conn:
                    conn.execute("BEGIN IMMEDIATE")
                    conn.execute(SCHEMA)
                    for old, field in (("offer_lot", "listing_id"), ("offer_order", "preorder_id")):
                        conn.execute(f"DROP INDEX IF EXISTS {old}")
                        conn.execute(
                            f"CREATE INDEX IF NOT EXISTS records_by_{field} ON "
                            f"records(source,json_extract(payload,'$.{field}'))"
                        )
            found = (conn, threading.Lock())
            _CONNS[key] = found
        return found


def close_all() -> None:
    with _LOCK:
        for conn, _ in _CONNS.values():
            conn.close()
        _CONNS.clear()
    _ledger.close_all()


class RecordTransaction:
    def __init__(self, conn: sqlite3.Connection):
        self.conn = conn

    def get(self, source: str, key: str) -> Any:
        row = self.conn.execute(
            "SELECT payload FROM records WHERE source=? AND key=?", (source, key)
        ).fetchone()
        return json.loads(row[0]) if row else None

    def items(self, source: str) -> list[Any]:
        return [
            json.loads(row[0])
            for row in self.conn.execute("SELECT payload FROM records WHERE source=?", (source,))
        ]

    def put(self, source: str, key: str, payload: Any, url: str, ttl_s: float | None = None) -> str:
        digest = sha256(json.dumps(payload, sort_keys=True, default=str).encode("utf-8"))
        stamp = time.time()
        self.conn.execute(
            "INSERT OR REPLACE INTO records VALUES (?, ?, ?, ?, ?, ?, ?)",
            (
                source,
                key,
                stamp,
                None if ttl_s is None else stamp + ttl_s,
                digest,
                url,
                json.dumps(payload, separators=(",", ":")),
            ),
        )
        return digest


PUBLIC_CACHE = "cache.sqlite"


class RecordCache:
    def __init__(self, name: str = PUBLIC_CACHE) -> None:
        self.name = name

    def _conn(self) -> tuple[sqlite3.Connection, threading.Lock]:
        conn, lock = connect(self.name)
        with lock:
            conn.execute(SCHEMA)
        return conn, lock

    def _public_failure(self, exc: sqlite3.Error) -> None:
        """Public reference data can be fetched again; every other store must fail loudly."""
        if self.name != PUBLIC_CACHE:
            raise exc
        LOG.warning("public cache unavailable: %s", type(exc).__name__)

    def get(self, source: str, key: str) -> dict[str, Any] | None:
        try:
            conn, lock = self._conn()
            with lock:
                row = conn.execute(
                    "SELECT * FROM records WHERE source = ? AND key = ?", (source, key)
                ).fetchone()
        except sqlite3.Error as exc:
            self._public_failure(exc)
            return None
        if row is None:
            return None
        expires = row["expires_at"]
        return {
            "payload": json.loads(row["payload"]),
            "sha256": row["sha256"],
            "url": row["url"],
            "retrieved_at": datetime.fromtimestamp(row["fetched_at"], UTC).isoformat(
                timespec="seconds"
            ),
            "stale": expires is not None and expires <= time.time(),
        }

    def items(self, source: str, prefix: str | None = None) -> list[Any]:
        conn, lock = self._conn()
        with lock:
            if prefix:
                rows = conn.execute(PREFIX_QUERY, (source, prefix, _after(prefix))).fetchall()
            else:
                rows = conn.execute(
                    "SELECT payload FROM records WHERE source = ?", (source,)
                ).fetchall()
        return [json.loads(r["payload"]) for r in rows]

    @contextmanager
    def transaction(self, *, write: bool = True) -> Iterator[RecordTransaction]:
        conn, lock = self._conn()
        with lock, conn:
            conn.execute("BEGIN IMMEDIATE" if write else "BEGIN")
            yield RecordTransaction(conn)

    def update(
        self, source: str, key: str, fn: Callable[[Any], Any], url: str, ttl_s: float | None = None
    ) -> tuple[Any, str]:
        """Read, change and write one row as one transaction; `fn` must not touch the store."""
        with self.transaction() as tx:
            payload = fn(tx.get(source, key))
            digest = tx.put(source, key, payload, url, ttl_s)
        return payload, digest

    def put(
        self,
        source: str,
        key: str,
        payload: Any,
        url: str,
        digest: str,
        ttl_s: float | None,
        requested_at: float | None = None,
    ) -> bool:
        """False when a row stored after `requested_at` is newer and was kept."""
        stamp = time.time()
        try:
            conn, lock = self._conn()
            with lock, conn:
                return bool(
                    conn.execute(
                        "INSERT INTO records VALUES (?, ?, ?, ?, ?, ?, ?) "
                        "ON CONFLICT(source, key) DO UPDATE SET fetched_at=excluded.fetched_at, "
                        "expires_at=excluded.expires_at, sha256=excluded.sha256, "
                        "url=excluded.url, payload=excluded.payload WHERE records.fetched_at <= ?",
                        (
                            source,
                            key,
                            stamp,
                            None if ttl_s is None else stamp + ttl_s,
                            digest,
                            url,
                            json.dumps(payload, separators=(",", ":")),
                            float("inf") if requested_at is None else requested_at,
                        ),
                    ).rowcount
                )
        except sqlite3.Error as exc:
            self._public_failure(exc)
            return True


CORRECTION_STAMPS = ("corrected_at", "corrected_by", "correction_reason")


def live_row(old: Any, rid: str) -> dict[str, Any]:
    if old is None:
        raise KeyError(rid)
    if old.get("voided_at"):
        raise RecordConflict(f"record {rid} was voided at {old['voided_at']}; record a new one")
    return dict(old)


def editable(changes: Mapping[str, Any], allowed: tuple[str, ...]) -> None:
    if not changes:
        raise ValueError("nothing to correct")
    fixed = sorted(set(changes) - set(allowed))
    if fixed:
        raise ValueError(f"{fixed[0]} cannot be corrected; void the record and add it again")


def void_record(
    cache: RecordCache,
    source: str,
    key: str,
    farm_id: str,
    rid: str,
    reason: str,
    by: str,
    check: Callable[[dict[str, Any]], None] | None = None,
) -> dict[str, Any]:
    def mark(old: Any) -> dict[str, Any]:
        row = live_row(old, rid)
        if check:
            check(row)
        return {
            **row,
            "voided_at": now_iso(),
            "void_reason": reason,
            "voided_by": by,
        }

    row, digest = cache.update(source, key, mark, f"agriquill:{source}/{farm_id}")
    get_ledger(get_settings().ledger_path).append(
        "record_voided",
        {
            "farm_id": farm_id,
            "record": source,
            "id": rid,
            "reason": reason,
            "by": by,
            "sha256": digest,
        },
    )
    return dict(row)


def correct_record(
    cache: RecordCache,
    source: str,
    key: str,
    farm_id: str,
    rid: str,
    fix: Callable[[dict[str, Any]], dict[str, Any]],
    reason: str,
    by: str,
) -> dict[str, Any]:
    seen: list[dict[str, Any]] = []

    def apply(old: Any) -> dict[str, Any]:
        seen.append(live_row(old, rid))
        stamps = {"corrected_at": now_iso(), "corrected_by": by, "correction_reason": reason}
        return {**fix(seen[-1]), **stamps}

    row, digest = cache.update(source, key, apply, f"agriquill:{source}/{farm_id}")
    before = seen[-1]
    changed = sorted(
        k
        for k in before.keys() | row.keys()
        if k not in CORRECTION_STAMPS and before.get(k) != row.get(k)
    )
    get_ledger(get_settings().ledger_path).append(
        "record_corrected",
        {
            "farm_id": farm_id,
            "record": source,
            "id": rid,
            "reason": reason,
            "by": by,
            "old": {k: before.get(k) for k in changed},
            "new": {k: row.get(k) for k in changed},
            "sha256": digest,
        },
    )
    return dict(row)


def source_ref(provider: str, url: str, retrieved_at: str, digest: str) -> dict[str, str]:
    return {"provider": provider, "url": url, "retrieved_at": retrieved_at, "sha256": digest}


def log_fetch(source: str, key: str, digest: str) -> None:
    key_hash = hashlib.sha256(key.encode("utf-8")).hexdigest()[:16]
    get_ledger(get_settings().ledger_path).append(
        "evidence_fetch", {"source": source, "key_hash": key_hash, "sha256": digest}
    )


def missing(field: str, reason: str) -> dict[str, str]:
    return {"field": field, "reason": reason}
