from __future__ import annotations

import re
from collections.abc import Callable, Mapping
from typing import Any

from . import cropvalue, live
from .config import get_settings
from .ledger import get_ledger
from .store import (
    RecordCache,
    RecordConflict,
    RecordTransaction,
    correct_record,
    editable,
    live_row,
    now_iso,
    void_record,
)

_STORE = RecordCache("contracts.sqlite")
STORE_MAX_MOISTURE_PCT = 14.0  # dry-to target, BUILD_PLAN B-AG-15
MASS_TOLERANCE = 0.10  # TO VERIFY with the ICS
PAW_SAN_HIGH_T_HA = 3.37  # BUILD_PLAN B-TR-5 farm range 2.6-3.37 t/ha, TO VERIFY
LOT_ID = r"[A-Za-z0-9][A-Za-z0-9_-]{0,40}"
MASS_ROUNDING_KG = 0.5
FORMS = ("paddy", "milled")
EDITABLE = ("parcels", "harvested_on", "mass_kg", "certifier")


class LotConflict(RecordConflict):
    pass


def _key(farm_id: str, lot_id: str) -> str:
    return f"{farm_id}|{lot_id}"


def balance(lot: Mapping[str, Any]) -> dict[str, float]:
    moved = sum(m["kg"] for m in lot.get("moved") or [])
    listed = sum((lot.get("listed") or {}).values())
    return {
        "mass_kg": lot["mass_kg"],
        "moved_kg": moved,
        "listed_kg": listed,
        "free_kg": round(lot["mass_kg"] - moved - listed, 1),
    }


def _unused(lot: Mapping[str, Any]) -> None:
    held = balance(lot)
    if held["moved_kg"] or held["listed_kg"]:
        raise LotConflict(f"lot {lot['id']} is already split, combined or listed for sale")


def _own_mass(lot: Mapping[str, Any]) -> None:
    if lot.get("parents"):
        raise LotConflict(
            f"lot {lot['id']} was made from other lots. Combine it again or record a loss instead"
        )


def _covers(lot: dict[str, Any]) -> dict[str, Any]:
    if balance(lot)["free_kg"] < 0:
        raise LotConflict(f"lot {lot['id']} cannot weigh less than what already left it")
    return lot


def release_problem(lot: Mapping[str, Any]) -> str | None:
    if lot.get("voided_at"):
        return "the lot was voided"
    if lot.get("moisture") or (lot.get("mill") or {}).get("moisture_pct") is not None:
        return None
    return "moisture was not measured"


def check_listing(tx: RecordTransaction, listing: Mapping[str, Any]) -> None:
    lot = tx.get("lot", listing["source_lot"])
    if not lot:
        raise KeyError("unknown lot")
    if problem := release_problem(lot):
        raise ValueError(f"this lot cannot be sold yet: {problem}")
    if lot.get("form") and lot["form"] != listing["form"]:
        raise ValueError(f"this lot is {lot['form']} rice")
    if not lot.get("form") and not lot.get("mill") and listing["form"] == "milled":
        raise ValueError("no milling was recorded for this lot")
    grown = {
        option["id"] for crop in lot.get("crops") or [] if (option := cropvalue.crop_option(crop))
    }
    if grown and listing["produce"] not in grown:
        raise ValueError(f"this lot is {' and '.join(sorted(grown))}")
    if listing["producer_id"]:
        from .producers import PRODUCER

        profile = tx.get(PRODUCER, listing["producer_id"]) or {}
        if profile.get("contract_id") not in (None, lot["farm_id"]):
            raise ValueError("this lot belongs to another farm than the chosen profile")
    listed = {**(lot.get("listed") or {}), listing["id"]: listing["qty_kg"]}
    if balance({**lot, "listed": listed})["free_kg"] < 0:
        from .market import AllocationConflict

        raise AllocationConflict("that is more than this lot has left")
    tx.put("lot", listing["source_lot"], {**lot, "listed": listed}, "agriquill:lot/listed")


def _taken(
    tx: RecordTransaction, farm_id: str, parents: list[dict[str, Any]]
) -> list[dict[str, Any]]:
    rows = []
    for part in parents:
        lot = tx.get("lot", _key(farm_id, str(part.get("lot"))))
        if not lot:
            raise KeyError(str(part.get("lot")))
        live_row(lot, lot["id"])
        rows.append(lot)
    if not rows or len({x["id"] for x in rows}) != len(rows):
        raise ValueError("name each source lot once")
    return rows


def _kg(raw: Any, field: str, low: float = 0.1) -> float:
    if isinstance(raw, bool) or not isinstance(raw, int | float) or not low <= raw <= 10_000_000:
        raise ValueError(f"{field} must be a weight in kg")
    return float(raw)


def derive(farm_id: str, body: dict[str, Any], by: str) -> dict[str, Any]:
    parents, children = list(body.get("parents") or []), list(body.get("children") or [])
    loss = _kg(body.get("loss_kg") or 0, "loss_kg", 0)
    why = str(body.get("loss_reason") or "").strip()[:200] or None
    if loss and not why:
        raise ValueError("give the reason for the lost kg")
    taken = [_kg(p.get("kg"), "source kg") for p in parents]
    made = [_kg(c.get("mass_kg"), "lot mass_kg") for c in children]
    gap = round(sum(taken) - sum(made) - loss, 3)
    if not made or not 0 <= gap <= MASS_ROUNDING_KG:
        raise ValueError("source kg must add up to the new lots plus the loss")
    ids = [str(c.get("id") or "") for c in children]
    if any(not re.fullmatch(LOT_ID, i) for i in ids) or len(set(ids)) != len(ids):
        raise ValueError("each new lot needs its own short id")

    from .market import once

    def write() -> dict[str, Any]:
        rows = _taken(tx, farm_id, parents)
        forms, bodies = {x.get("form") for x in rows}, {x.get("certifier") for x in rows}
        if len(forms) > 1:
            raise ValueError("paddy and milled rice cannot be combined")
        if len(bodies) > 1:
            raise LotConflict("these lots have different certification bodies")
        source = forms.pop()
        moved_to = {"to": ids, "loss_kg": loss, "loss_reason": why, "by": by, "at": now_iso()}
        for lot, part_kg in zip(rows, taken, strict=True):
            lot["moved"] = [*(lot.get("moved") or []), {**moved_to, "kg": part_kg}]
            _covers(lot)
            tx.put("lot", _key(farm_id, lot["id"]), lot, f"agriquill:lot/{farm_id}")
        out = []
        for child, kg in zip(children, made, strict=True):
            key, form = _key(farm_id, child["id"]), child.get("form") or source
            if tx.get("lot", key):
                raise LotConflict(f"lot {child['id']} is already recorded")
            if form not in (None, *FORMS):
                raise ValueError("form must be paddy or milled")
            if source == "milled" and form == "paddy":
                raise ValueError("milled rice cannot become paddy again")
            same = len(rows) == 1 and form == source
            new = {
                "id": child["id"],
                "farm_id": farm_id,
                "parcels": sorted({p for x in rows for p in x["parcels"]}),
                "harvested_on": max(x["harvested_on"] for x in rows),
                "mass_kg": kg,
                "certifier": rows[0].get("certifier"),
                "crops": sorted({c for x in rows for c in x.get("crops") or []}),
                "form": form,
                "moisture": rows[0]["moisture"] if same else [],
                "mill": rows[0].get("mill") if same else None,
                "parents": [{"lot": x["id"], "kg": k} for x, k in zip(rows, taken, strict=True)],
                "estimate": {"kg": None, "reason": "made from recorded lots"},
                "recorded_by": by,
                "recorded_at": now_iso(),
            }
            tx.put("lot", key, new, f"agriquill:lot/{farm_id}")
            out.append(with_flags(new))
        return {"farm_id": farm_id, "lots": out, "loss_kg": loss, "loss_reason": why}

    details = {"parents": parents, "children": children, "loss_kg": loss, "loss_reason": why}
    with _STORE.transaction() as tx:
        result = once(tx, f"lot:{farm_id}", body.get("request_id"), details, write)
    get_ledger(get_settings().ledger_path).append(
        "lot_derived", {"farm_id": farm_id, "by": by, **details}
    )
    return result


def _save(
    farm_id: str,
    lot_id: str,
    change: Callable[[Any], dict[str, Any]],
    event: str,
    detail: Mapping[str, Any],
) -> dict[str, Any]:
    lot, digest = _STORE.update("lot", _key(farm_id, lot_id), change, f"agriquill:lot/{farm_id}")
    get_ledger(get_settings().ledger_path).append(
        event, {"farm_id": farm_id, "lot": lot_id, **detail, "sha256": digest}
    )
    return dict(lot)


def get(farm_id: str, lot_id: str) -> dict[str, Any] | None:
    found = _STORE.get("lot", _key(farm_id, lot_id))
    return found["payload"] if found else None


def estimate_kg(spec: dict[str, Any], parcel_ids: list[str]) -> dict[str, Any]:
    """Upper harvest estimate: Paw San range where it applies, else the national 5-year high."""
    reference = {p["parcel"]: p for p in cropvalue.harvest_reference(spec)["parcels"]}
    total, basis = 0.0, []
    for p in spec["parcels"]:
        if p["id"] not in parcel_ids:
            continue
        area = p.get("area_ha")
        if area and "paw san" in str(p.get("crop") or "").lower():
            total += area * PAW_SAN_HIGH_T_HA * 1000
            basis.append(f"{p['id']}: Paw San {PAW_SAN_HIGH_T_HA} t/ha, TO VERIFY")
            continue
        tonnes = (reference.get(p["id"]) or {}).get("tonnes")
        if not tonnes:
            return {"kg": None, "reason": f"no yield estimate for {p['id']}"}
        total += tonnes[1] * 1000
        basis.append(f"{p['id']}: FAOSTAT national 5-year high")
    return {"kg": round(total), "basis": basis}


def _spec(farm_id: str, parcels: list[str]) -> dict[str, Any]:
    loaded = live.load(farm_id)
    spec = loaded[1]["contract"] if loaded else None
    if spec is None:
        raise KeyError(farm_id)
    unknown = sorted(set(parcels) - {p["id"] for p in spec["parcels"]})
    if unknown:
        raise ValueError(f"unknown parcel {unknown[0]}")
    return spec


def _crops(spec: dict[str, Any], parcels: list[str]) -> list[str]:
    named = {p.get("crop") or p.get("crop_id") for p in spec["parcels"] if p["id"] in parcels}
    return sorted(str(crop) for crop in named if crop)


def _estimate(spec: dict[str, Any], parcels: list[str]) -> dict[str, Any]:
    estimate = estimate_kg(spec, parcels)
    limit = estimate["kg"] * (1 + MASS_TOLERANCE) if estimate["kg"] else None
    return {**estimate, "tolerance": MASS_TOLERANCE, "limit_kg": round(limit) if limit else None}


def record(farm_id: str, lot: dict[str, Any], by: str) -> dict[str, Any]:
    spec = _spec(farm_id, lot["parcels"])
    estimate = _estimate(spec, lot["parcels"])

    def merge(old: Any) -> dict[str, Any]:
        if old is not None:
            live_row(old, lot["id"])
            if lot["mass_kg"] != old["mass_kg"]:
                _own_mass(old)
        if (
            old
            and old.get("certifier")
            and lot.get("certifier")
            and old["certifier"] != lot["certifier"]
        ):
            raise LotConflict(
                f"lot {lot['id']} is already certified by {old['certifier']}; one lot has one "
                "certification body"
            )
        return _covers(
            {
                **(old or {"moisture": [], "mill": None}),
                **lot,
                "certifier": lot.get("certifier") or (old or {}).get("certifier"),
                "farm_id": farm_id,
                "recorded_by": by,
                "recorded_at": now_iso(),
                "estimate": estimate,
                "crops": old["crops"]
                if old and "crops" in old and old["parcels"] == lot["parcels"]
                else _crops(spec, lot["parcels"]),
            }
        )

    out = _save(
        farm_id, lot["id"], merge, "harvest", {"parcels": lot["parcels"], "mass_kg": lot["mass_kg"]}
    )
    return with_flags(out)


def add_moisture(farm_id: str, lot_id: str, reading: dict[str, Any], by: str) -> dict[str, Any]:
    def add(old: Any) -> dict[str, Any]:
        lot = live_row(old, lot_id)
        lot["moisture"] = sorted(
            [*lot["moisture"], {**reading, "by": by}], key=lambda r: r["measured_at"]
        )
        return lot

    out = _save(farm_id, lot_id, add, "lot_moisture", {"moisture_pct": reading["moisture_pct"]})
    return with_flags(out)


def add_mill(farm_id: str, lot_id: str, intake: dict[str, Any], by: str) -> dict[str, Any]:
    def add(old: Any) -> dict[str, Any]:
        return {**live_row(old, lot_id), "mill": {**intake, "by": by}}

    out = _save(farm_id, lot_id, add, "mill_intake", {"broken_pct": intake["broken_pct"]})
    return with_flags(out)


def correct(
    farm_id: str,
    lot_id: str,
    changes: dict[str, Any],
    check: Callable[[dict[str, Any]], dict[str, Any]],
    reason: str,
    by: str,
) -> dict[str, Any]:
    editable(changes, EDITABLE)
    remade: dict[str, Any] = {}
    if "parcels" in changes:
        spec = _spec(farm_id, changes["parcels"])
        remade = {
            "estimate": _estimate(spec, changes["parcels"]),
            "crops": _crops(spec, changes["parcels"]),
        }

    def fix(old: dict[str, Any]) -> dict[str, Any]:
        out = {**old, **check({**old, **changes})}
        if out["mass_kg"] != old["mass_kg"]:
            _own_mass(old)
            _unused(old)
        return {**out, **remade}

    row = correct_record(_STORE, "lot", _key(farm_id, lot_id), farm_id, lot_id, fix, reason, by)
    return with_flags(row)


def void(farm_id: str, lot_id: str, reason: str, by: str) -> dict[str, Any]:
    def removable(lot: Mapping[str, Any]) -> None:
        _own_mass(lot)
        _unused(lot)

    return with_flags(
        void_record(_STORE, "lot", _key(farm_id, lot_id), farm_id, lot_id, reason, by, removable)
    )


def with_flags(lot: dict[str, Any]) -> dict[str, Any]:
    flags = []
    limit = (lot.get("estimate") or {}).get("limit_kg")
    if limit and lot["mass_kg"] > limit:
        flags.append(f"heavier than its plots can give: {lot['mass_kg']} kg over {limit} kg")
    last = lot["moisture"][-1] if lot["moisture"] else None
    if last and last.get("storage") and last["moisture_pct"] > STORE_MAX_MOISTURE_PCT:
        flags.append(
            f"stored at {last['moisture_pct']} % moisture, above {STORE_MAX_MOISTURE_PCT:g} %"
        )
    mill = lot.get("mill")
    if mill:
        cap = mill.get("buyer_max_broken_pct")
        if cap is not None and mill["broken_pct"] > cap:
            flags.append(f"broken {mill['broken_pct']} % is over the buyer's {cap} %")
        top = mill.get("buyer_max_moisture_pct")
        if top is not None and mill.get("moisture_pct") is not None and mill["moisture_pct"] > top:
            flags.append(f"moisture {mill['moisture_pct']} % is over the buyer's {top} %")
    return {
        **lot,
        "flags": flags,
        "moisture_now": last["moisture_pct"] if last else None,
        "balance": balance(lot),
        "release_problem": release_problem(lot),
    }


def drying_order(
    lots: list[dict[str, Any]], rain_mm_48h: Mapping[str, float]
) -> list[dict[str, Any]]:
    """Greedy: the wettest lot goes first; the rain its farm faces breaks ties."""
    wet = [
        lot
        for lot in lots
        if lot.get("moisture_now") is not None and lot["moisture_now"] > STORE_MAX_MOISTURE_PCT
    ]
    ranked = sorted(
        wet, key=lambda lot: (-lot["moisture_now"], -rain_mm_48h.get(lot["farm_id"], 0.0))
    )
    return [
        {
            "lot": lot["id"],
            "moisture_pct": lot["moisture_now"],
            "rain_mm_48h": rain_mm_48h.get(lot["farm_id"]),
        }
        for lot in ranked
    ]


def farm_lots_raw(farm_id: str, include_voided: bool = False) -> list[dict[str, Any]]:
    return [
        with_flags(lot)
        for lot in _STORE.items("lot", f"{farm_id}|")
        if lot.get("farm_id") == farm_id and (include_voided or not lot.get("voided_at"))
    ]


def farm_lots(farm_id: str, include_voided: bool = False) -> dict[str, Any]:
    rows = farm_lots_raw(farm_id, include_voided)
    standing = [lot for lot in rows if not lot.get("voided_at")]
    rain: dict[str, float] = {}
    try:
        days = live.build_live(farm_id).get("weather", {}).get("days") or []
        rain[farm_id] = round(sum(d["rain_mm"] for d in days[:2]), 1)
    except (KeyError, ValueError, live.ContractRejected):
        pass
    return {
        "farm_id": farm_id,
        "lots": sorted(rows, key=lambda lot: lot["harvested_on"], reverse=True),
        "harvest_mass_kg": sum(lot["mass_kg"] for lot in standing if not lot.get("parents")),
        "drying_order": drying_order(standing, rain),
        "store_max_moisture_pct": STORE_MAX_MOISTURE_PCT,
    }
