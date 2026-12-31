from __future__ import annotations

import csv
import hashlib
import html
import io
import json
import sqlite3
from collections.abc import Callable
from datetime import date
from typing import Any

from . import certificates, fumigation, harvests, live, lots, reports, safety
from .config import get_settings
from .ledger import get_ledger
from .onboard import _INPUTS, _banned_match
from .store import now_iso

GATE_KINDS = (
    "actuation_evaluated",
    "actuation_rate_limited",
    "proposal_approved",
    "proposal_rejected",
)
SOURCES = ("certificate", "fumigation", "harvest", "input", "lot")
READ_TRIES = 3
CHANGED = "INCOMPLETE: records changed while this pack was being read. Make it again"


def _in_season(stamp: str, start: date | None, end: date | None) -> bool:
    day = date.fromisoformat(stamp[:10])
    return (start is None or day >= start) and (end is None or day <= end)


def is_example(spec: dict[str, Any], farm_id: str) -> bool:
    return farm_id in live.SEEDS or bool((spec.get("farm") or {}).get("demo"))


def shipment(example: bool) -> dict[str, Any]:
    said = (
        "EXAMPLE DATA. This is not a verified shipment."
        if example
        else "Farm records only. This is not a verified shipment."
    )
    return {"verified": False, "example": example, "statement": said}


def _collect(
    readers: dict[str, Callable[[], list[dict[str, Any]]]],
) -> tuple[dict[str, list[dict[str, Any]]], dict[str, Any]]:
    found: dict[str, list[dict[str, Any]]] = {}
    seen: dict[str, Any] = {}
    for name, read in readers.items():
        reason = None
        try:
            found[name] = read()
        except (OSError, KeyError, ValueError, TypeError, sqlite3.Error) as exc:
            found[name], reason = [], f"could not be read ({type(exc).__name__})"
        seen[name] = {
            "status": "failed" if reason else "complete",
            "rows": len(found[name]),
            "voided": sum(1 for row in found[name] if row.get("voided_at")),
            "source": "records read for this pack",
            "reason": reason,
        }
    failed = [name for name, row in seen.items() if row["status"] == "failed"]
    label = f"INCOMPLETE: {', '.join(failed)}" if failed else "complete"
    return found, {"complete": not failed, "label": label, "sections": seen}


def _revision(farm_id: str) -> list[tuple[Any, ...]]:
    marks = ",".join("?" * len(SOURCES))
    with _INPUTS.transaction(write=False) as tx:
        rows = tx.conn.execute(
            "SELECT source, key, sha256, fetched_at FROM records "
            f"WHERE (source IN ({marks}) AND key >= ? AND key < ?) "
            "OR (source = 'contract' AND key = ?) ORDER BY source, key",
            (*SOURCES, f"{farm_id}|", f"{farm_id}}}", farm_id),
        )
        return [tuple(row) for row in rows]


def build(
    farm_id: str, parcel_id: str, start: date | None = None, end: date | None = None
) -> dict[str, Any]:
    """One plot-season pack from the contract and the ledger, with a hash receipt."""
    for _ in range(READ_TRIES):
        before = _revision(farm_id)
        sections = _read(farm_id, parcel_id, start, end)
        if _revision(farm_id) == before:
            return _sealed(sections)
    sections["coverage"].update(complete=False, label=CHANGED)
    return _sealed(sections)


def _sealed(sections: dict[str, Any]) -> dict[str, Any]:
    ledger = get_ledger(get_settings().ledger_path)
    body = json.dumps(sections, sort_keys=True, default=str).encode("utf-8")
    return {
        **sections,
        "receipt": {
            "pack_sha256": "sha256:" + hashlib.sha256(body).hexdigest(),
            "ledger_head": ledger.head_hash(),
            "ledger_intact": ledger.verify(),
            "banned_inputs": sum(1 for i in sections["inputs"] if i["banned_item"]),
            "weather_gates": "not re-checked here; run the input audit for spray-weather gates",
        },
    }


def _read(farm_id: str, parcel_id: str, start: date | None, end: date | None) -> dict[str, Any]:
    loaded = live.load(farm_id)
    verdict = loaded[1] if loaded else None
    spec = verdict["contract"] if verdict else None
    if spec is None:
        raise KeyError(farm_id)
    parcel = next((p for p in spec["parcels"] if p["id"] == parcel_id), None)
    if parcel is None:
        raise KeyError(parcel_id)
    cutoff = now_iso()
    standard = safety.resolve_standard(parcel.get("standard"))
    banned = safety.prohibited_for(standard) or ()

    def read_inputs() -> list[dict[str, Any]]:
        out = []
        rows = _INPUTS.items("input", f"{farm_id}|{parcel_id}|")
        for r in sorted(rows, key=lambda r: r["applied_at"]):
            if not _in_season(r["applied_at"], start, end):
                continue
            hit = next((i for i in banned if _banned_match(str(r.get("product", "")), i)), None)
            out.append(
                {
                    "applied_at": r["applied_at"],
                    "product": r.get("product"),
                    "kind": r.get("kind"),
                    "banned_item": hit,
                    "clause": safety.clause_for(standard, hit) if hit else None,
                }
            )
        return out

    ledger = get_ledger(get_settings().ledger_path)
    found, coverage = _collect(
        {
            "inputs": read_inputs,
            "certificates": lambda: certificates.calendar(farm_id, include_voided=True)[
                "certificates"
            ],
            "fumigations": lambda: [
                f
                for f in fumigation.history(farm_id, include_voided=True)
                if parcel_id in f["parcels"] and _in_season(f["applied_at"], start, end)
            ],
            "lots": lambda: [
                lot
                for lot in lots.farm_lots_raw(farm_id, include_voided=True)
                if parcel_id in lot["parcels"] and _in_season(lot["harvested_on"], start, end)
            ],
            "harvests": lambda: [
                {
                    **{k: v for k, v in h.items() if k != "plan"},
                    "plan_recorded": bool(h.get("plan")),
                }
                for h in harvests.farm_harvests(farm_id, include_voided=True)
                if h["parcel"] == parcel_id and _in_season(h["harvested_on"], start, end)
            ],
            "gate_history": lambda: [
                {
                    "timestamp": e["timestamp"],
                    "kind": e["kind"],
                    "status": e["payload"].get("status"),
                    "hash": e["hash"],
                }
                for e in ledger.entries()
                if e["kind"] in GATE_KINDS
                and e["payload"].get("farm_id") == farm_id
                and _in_season(e["timestamp"], start, end)
            ],
        }
    )
    return {
        "coverage": coverage,
        "shipment": shipment(is_example(spec, farm_id)),
        "scope": {
            "farm_id": farm_id,
            "parcel": parcel_id,
            "from": start.isoformat() if start else None,
            "to": end.isoformat() if end else None,
            "cutoff": cutoff,
            "contract_sha256": f"sha256:{verdict['sha256']}" if verdict else None,
        },
        "plot": {
            "farm_id": farm_id,
            "parcel": parcel_id,
            "area_ha": parcel.get("area_ha"),
            "area_ha_source": "parcel area declared in the contract (contract_sha256)"
            if parcel.get("area_ha") is not None
            else None,
            "crop": parcel.get("crop"),
            "standard": standard,
            "season": [start.isoformat() if start else None, end.isoformat() if end else None],
            "contract_sha256": f"sha256:{verdict['sha256']}" if verdict else None,
        },
        "conversion": parcel.get("conversion"),
        **found,
    }


def _rows(pack: dict[str, Any]) -> list[tuple[str, str, str]]:
    rows: list[tuple[str, str, str]] = []
    for section, value in pack.items():
        if isinstance(value, list):
            for n, item in enumerate(value):
                for key, v in item.items():
                    rows.append(
                        (
                            f"{section}[{n}]",
                            key,
                            json.dumps(v, default=str) if isinstance(v, dict | list) else str(v),
                        )
                    )
        elif isinstance(value, dict):
            for key, v in value.items():
                rows.append(
                    (
                        section,
                        key,
                        json.dumps(v, default=str) if isinstance(v, dict | list) else str(v),
                    )
                )
        else:
            rows.append((section, "", str(value)))
    return rows


def to_csv(pack: dict[str, Any]) -> str:
    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(("section", "field", "value"))
    writer.writerow(("notice", pack["shipment"]["statement"], pack["coverage"]["label"]))
    writer.writerows((s, k, reports._cell(v)) for s, k, v in _rows(pack))
    return out.getvalue()


def to_html(pack: dict[str, Any]) -> str:
    plot = pack["plot"]
    body = "".join(
        f"<tr><td>{html.escape(s)}</td><td>{html.escape(k)}</td><td>{html.escape(v)}</td></tr>"
        for s, k, v in _rows(pack)
    )
    title = html.escape(f"Evidence pack {plot['farm_id']} / {plot['parcel']}")
    return (
        f'<!doctype html><html lang="en"><head><meta charset="utf-8"><title>{title}</title>'
        "<style>body{font:14px system-ui;margin:24px;color:#0f1a14}"
        "table{border-collapse:collapse;width:100%}"
        "td,th{border:1px solid #d1dad5;padding:4px 8px;text-align:left;vertical-align:top}"
        "th{background:#ecf4ef}</style></head><body>"
        f"<h1>{title}</h1><p><strong>{html.escape(pack['shipment']['statement'])}</strong></p>"
        f"<p><strong>Coverage: {html.escape(pack['coverage']['label'])}</strong></p>"
        f"<p>Pack {html.escape(pack['receipt']['pack_sha256'])}</p>"
        f"<table><tr><th>Section</th><th>Field</th><th>Value</th></tr>{body}</table></body></html>"
    )
