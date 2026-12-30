from __future__ import annotations

from typing import Any

from .config import get_settings
from .ledger import get_ledger
from .store import RecordCache, now_iso

_STORE = RecordCache("contracts.sqlite")
_SOURCE = "followup"
REASONS = ("no_fuel", "no_crew", "machine_broken", "field_not_ready", "other")


def _key(farm_id: str, rid: str) -> str:
    return f"{farm_id}|{rid}"


def _log(kind: str, row: dict[str, Any], digest: str) -> None:
    get_ledger(get_settings().ledger_path).append(
        kind,
        {
            "farm_id": row["farm_id"],
            "followup_id": row["id"],
            "paddy_id": row["paddy_id"],
            "title": row["title"],
            "reason": row["reason"],
            "status": row["status"],
            "sha256": digest,
        },
    )


def report(farm_id: str, item: dict[str, Any], by: str) -> dict[str, Any]:
    if item["reason"] not in REASONS:
        raise ValueError(f"unknown reason {item['reason']!r}")
    key = _key(farm_id, item["id"])
    with _STORE.transaction() as tx:
        known = tx.get(_SOURCE, key) or next(
            (
                r
                for r in tx.items(_SOURCE)
                if r["farm_id"] == farm_id
                and (r["paddy_id"], r["title"]) == (item["paddy_id"], item["title"])
                and r["status"] == "open"
            ),
            None,
        )
        if known:
            return known
        row = {
            **item,
            "farm_id": farm_id,
            "status": "open",
            "reported_by": by,
            "received_at": now_iso(),
            "evidence": None,
            "resolved_by": None,
            "resolved_at": None,
        }
        digest = tx.put(_SOURCE, key, row, f"agriquill:followup/{farm_id}")
    _log("followup_opened", row, digest)
    return row


def resolve(farm_id: str, rid: str, evidence: str, by: str) -> dict[str, Any]:
    if not evidence.strip():
        raise ValueError("say what was done before closing this")
    key = _key(farm_id, rid)
    with _STORE.transaction() as tx:
        row = tx.get(_SOURCE, key)
        if row is None:
            raise KeyError(rid)
        if row["status"] == "done":
            return row
        row = {
            **row,
            "status": "done",
            "evidence": evidence.strip(),
            "resolved_by": by,
            "resolved_at": now_iso(),
        }
        digest = tx.put(_SOURCE, key, row, f"agriquill:followup/{farm_id}")
    _log("followup_resolved", row, digest)
    return row


def listing(farm_id: str) -> list[dict[str, Any]]:
    rows = [r for r in _STORE.items(_SOURCE, f"{farm_id}|") if r["farm_id"] == farm_id]
    return sorted(rows, key=lambda r: (r["status"] != "open", r["received_at"]))
