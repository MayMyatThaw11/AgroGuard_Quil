from __future__ import annotations

import json
import math
import time
import uuid
from collections import Counter
from collections.abc import Callable
from datetime import date, datetime, timedelta
from typing import Any

from . import baseline
from .config import get_settings
from .data import prices
from .store import RecordCache, RecordTransaction, connect, latest_local_date, now_iso

_STORE = RecordCache("contracts.sqlite")
URL = "agriquill://market"
LISTING, PREORDER, OFFER, BUYER = "listing", "preorder", "offer", "buyer"
REQUEST, EVENT, PICKUP, RESERVE = "market_request", "stock_event", "pickup", "season_reserve"
HELD = ("selected", "delivered")
FORMS = ("paddy", "milled")
CONSENT_DAYS, MAX_CONSENT_DAYS = 30, 180
MAX_HOLD_HOURS = 24 * 14

PRODUCE: dict[str, str] = {
    "rice": "rice",
    "maize": "maize",
    "pulses": "veg",
    "onion": "veg",
    "tomato": "veg",
    "chili": "veg",
    "potato": "veg",
    "vegetables": "veg",
    "fruit": "fruit",
}
YIELD_T_HA: dict[str, float] = {
    "rice": 4.0,
    "maize": 4.0,
    "pulses": 1.2,
    "onion": 15.0,
    "tomato": 25.0,
    "chili": 1.5,
    "potato": 15.0,
    "vegetables": 15.0,
    "fruit": 10.0,
}
YIELD_STATUS = (
    "TO VERIFY: typical yields used only to cap a listing, replaced by FAO official yields"
)
STORABLE = frozenset({"rice", "maize", "pulses", "onion", "potato"})
BULK_KINDS = frozenset({"bulk", "cooperative", "processor", "restaurant", "factory", "msme"})
DIRECT_KINDS = frozenset({"household", "retail"})
WINDOW_DAYS = 14
NEARBY_KM = 60.0
LISTING_CAP_FACTOR = 1.5
UNVERIFIED_WEIGHT = 0.5
SHORT_BELOW, GLUT_ABOVE = 0.8, 1.25
PLANTING_AHEAD_DAYS = 45
PRICE_FELL_PCT = -10.0
CACHE_TTL_S = 60.0
CACHE_MAX = 1000
MAX_KG = 1_000_000
MAX_MMK_KG = 10_000_000
_OUTLOOKS: dict[str, tuple[float, Any]] = {}


def market_open(town: str) -> bool:
    towns = {t.strip().lower() for t in get_settings().farm_market_towns.split(",") if t.strip()}
    return not towns or town.strip().lower() in towns


def _remember(key: str, result: Any) -> None:
    now = time.time()
    if len(_OUTLOOKS) >= CACHE_MAX:
        for stale in [k for k, (until, _) in _OUTLOOKS.items() if until <= now]:
            _OUTLOOKS.pop(stale, None)
    while len(_OUTLOOKS) >= CACHE_MAX:
        _OUTLOOKS.pop(next(iter(_OUTLOOKS)))
    _OUTLOOKS[key] = (now + CACHE_TTL_S, result)


def clear_cache() -> None:
    _OUTLOOKS.clear()


def _purge(town: str, produce: str) -> None:
    stale = (f"{town.lower()}|{produce}|", f"towns|{produce}|")
    for key in [k for k in _OUTLOOKS if k.startswith(stale)]:
        _OUTLOOKS.pop(key, None)


def _day(value: Any, field: str) -> date:
    try:
        return date.fromisoformat(str(value)[:10])
    except ValueError as exc:
        raise ValueError(f"{field} must be a date (YYYY-MM-DD)") from exc


def _place(body: dict[str, Any]) -> tuple[str, float, float]:
    town = str(body.get("town") or "").strip()
    if not town or len(town) > 80:
        raise ValueError("town is required (up to 80 characters)")
    try:
        lat, lon = float(body["lat"]), float(body["lon"])
    except (KeyError, TypeError, ValueError) as exc:
        raise ValueError("lat and lon are required numbers") from exc
    if not (-90 <= lat <= 90 and -180 <= lon <= 180):
        raise ValueError("lat or lon is out of range")
    return town, lat, lon


def _produce(body: dict[str, Any]) -> str:
    produce = str(body.get("produce") or "").strip().lower()
    if produce not in PRODUCE:
        raise ValueError(f"produce must be one of {', '.join(sorted(PRODUCE))}")
    return produce


class AllocationConflict(ValueError):
    pass


def once(
    tx: RecordTransaction,
    actor: str,
    request_id: Any,
    details: dict[str, Any],
    write: Callable[[], dict[str, Any]],
) -> dict[str, Any]:
    tag = str(request_id or "").strip()
    if not tag:
        return write()
    if len(tag) > 80:
        raise ValueError("request_id is up to 80 characters")
    key = f"{actor}|{tag}"
    seen = tx.get(REQUEST, key)
    if seen:
        if seen["details"] != details:
            raise AllocationConflict("this request was already used with different details")
        return seen["result"]
    result = write()
    tx.put(REQUEST, key, {"details": details, "result": result, "at": now_iso()}, URL)
    return result


def later_iso(hours: float) -> str:
    return (datetime.fromisoformat(now_iso()) + timedelta(hours=hours)).isoformat(
        timespec="seconds"
    )


def live_offer(offer: dict[str, Any]) -> dict[str, Any]:
    until = offer.get("hold_until")
    if offer["status"] == "selected" and until and until <= now_iso():
        return {**offer, "status": "expired"}
    return offer


def held_kg(offer: dict[str, Any], side: str) -> int:
    if live_offer(offer)["status"] not in HELD:
        return 0
    released = offer.get("returned_kg" if side == "listing_id" else "decided_kg") or 0
    return _kg(offer) - released


def _form(body: dict[str, Any], produce: str) -> str | None:
    form = str(body.get("form") or "").strip().lower() or None
    if form is None:
        return None
    if produce != "rice" or form not in FORMS:
        raise ValueError("form must be paddy or milled, and only for rice")
    return form


def _spec(raw: Any) -> dict[str, Any]:
    if raw in (None, {}):
        return {}
    if not isinstance(raw, dict) or set(raw) - {
        "grade",
        "max_moisture_pct",
        "moisture_tolerance_pct",
    }:
        raise ValueError("spec takes grade, max_moisture_pct and moisture_tolerance_pct")
    out: dict[str, Any] = {}
    if grade := str(raw.get("grade") or "").strip()[:60]:
        out["grade"] = grade
    for field, top in (("max_moisture_pct", 40), ("moisture_tolerance_pct", 5)):
        if raw.get(field) not in (None, ""):
            out[field] = _number(raw[field], field, 0, top)
    return out


def _number(raw: Any, field: str, low: float, high: float) -> float:
    try:
        value = float(raw)
    except (TypeError, ValueError) as exc:
        raise ValueError(f"{field} must be a number") from exc
    if not low <= value <= high:
        raise ValueError(f"{field} must be between {low:g} and {high:g}")
    return value


def price_mmk(raw: Any, field: str) -> int | None:
    if raw in (None, ""):
        return None
    if isinstance(raw, str) and raw.strip().isdecimal():
        raw = int(raw)
    if (
        isinstance(raw, bool)
        or not isinstance(raw, int | float)
        or not 0 < raw <= MAX_MMK_KG
        or raw != int(raw)
    ):
        raise ValueError(f"{field} must be a whole amount in kyat, up to {MAX_MMK_KG:,}")
    return int(raw)


def _consented(
    row: dict[str, Any], by: str, share: bool, radius_km: Any = None, days: Any = None
) -> dict[str, Any]:
    log = list(row.get("consent_log") or [])
    entry: dict[str, Any] = {"version": len(log) + 1, "share": share, "by": by, "at": now_iso()}
    if share:
        span = _number(CONSENT_DAYS if days is None else days, "days", 1, MAX_CONSENT_DAYS)
        reach = None if radius_km is None else _number(radius_km, "radius_km", 1, 500)
        entry |= {
            "recipients": "signed-in buyers"
            if reach is None
            else "signed-in buyers within the radius",
            "radius_km": reach,
            "expires_at": later_iso(span * 24),
        }
    return {
        **row,
        "visible_to_buyers": share,
        "consent": entry if share else None,
        "consent_log": [*log, entry],
    }


def shared(row: dict[str, Any]) -> bool:
    if not row.get("visible_to_buyers"):
        return False
    consent = row.get("consent")
    if consent:
        return consent["expires_at"] > now_iso()
    return bool(row.get("demo"))


def in_reach(row: dict[str, Any], km: float) -> bool:
    radius = (row.get("consent") or {}).get("radius_km")
    return radius is None or km <= radius


def may_sell(tx: RecordTransaction, actor: str, row: dict[str, Any] | None) -> bool:
    if not row:
        return False
    if not row.get("producer_id"):
        return bool(row["farmer"] == actor)
    from . import producers

    record = tx.get(producers.PRODUCER, row["producer_id"])
    return bool(record) and producers.can_act(actor, record)


def sells(actor: str, listing_id: str) -> bool:
    with _STORE.transaction(write=False) as tx:
        return may_sell(tx, actor, tx.get(LISTING, listing_id))


def my_listings(actor: str) -> list[dict[str, Any]]:
    with _STORE.transaction(write=False) as tx:
        rows = [
            {
                **row,
                "shared": shared(row),
                "left_kg": max(0, row["qty_kg"] - _committed(tx, row["id"], "")[0]),
                "revision": row.get("revision", 1),
            }
            for row in tx.items(LISTING)
            if may_sell(tx, actor, row)
        ]
    return sorted(rows, key=lambda row: row["created_at"], reverse=True)


def set_consent(farmer: str, listing_id: str, body: dict[str, Any]) -> dict[str, Any]:
    if not isinstance(body.get("share"), bool):
        raise ValueError("share must be true or false")
    with _STORE.transaction() as tx:
        row = tx.get(LISTING, listing_id)
        if not row:
            raise KeyError("unknown listing")
        if not may_sell(tx, farmer, row):
            raise PermissionError("that listing is not yours")
        if not body["share"] and not row.get("visible_to_buyers"):
            return row
        row = _consented(row, farmer, body["share"], body.get("radius_km"), body.get("days"))
        tx.put(LISTING, listing_id, row, URL)
    clear_cache()
    return row


def record_inspection(actor: str, listing_id: str, body: dict[str, Any]) -> dict[str, Any]:
    outcome = body.get("outcome")
    if outcome not in ("accepted", "rejected"):
        raise ValueError("outcome must be accepted or rejected")
    evidence = str(body.get("evidence") or "").strip()[:200]
    if not evidence:
        raise ValueError("name the slip, photo or sample that supports this inspection")
    on = _day(body.get("inspected_on"), "inspected_on")
    if on > latest_local_date():
        raise ValueError("inspected_on is in the future")
    days = int(_number(body.get("valid_days", 14), "valid_days", 1, 90))
    moisture = body.get("moisture_pct")
    entry = {
        "outcome": outcome,
        "grade": str(body.get("grade") or "").strip()[:60] or None,
        "moisture_pct": None if moisture is None else _number(moisture, "moisture_pct", 5, 40),
        "inspected_on": on.isoformat(),
        "valid_until": (on + timedelta(days=days)).isoformat(),
        "evidence": evidence,
        "by": actor,
        "at": now_iso(),
    }
    with _STORE.transaction() as tx:
        row = tx.get(LISTING, listing_id)
        if not row:
            raise KeyError("unknown listing")
        if row["farmer"] == actor or may_sell(tx, actor, row):
            raise PermissionError("the seller cannot inspect their own lot")
        log = [*(row.get("inspection_log") or []), entry]
        row = {**row, "inspection": entry, "inspection_log": log}
        tx.put(LISTING, listing_id, row, URL)
    return row


def form_result(order: dict[str, Any], lot: dict[str, Any]) -> str:
    want, have = order.get("form"), lot.get("form")
    if not want or not have:
        return "unknown"
    return "pass" if want == have else "fail"


def spec_check(order: dict[str, Any], lot: dict[str, Any]) -> list[dict[str, Any]]:
    spec, rows = order.get("spec") or {}, []

    def add(criterion: str, required: Any, actual: Any, result: str) -> None:
        rows.append(
            {"criterion": criterion, "required": required, "actual": actual, "result": result}
        )

    if order["produce"] == "rice":
        add("form", order.get("form"), lot.get("form"), form_result(order, lot))
    seen = lot.get("inspection") or {}
    refused = seen.get("outcome") == "rejected"
    current = seen.get("outcome") == "accepted" and seen["valid_until"] >= now_iso()[:10]
    if grade := spec.get("grade"):
        have = seen.get("grade") if current else None
        result = "unknown" if have is None else "pass" if have == grade else "fail"
        add("grade", grade, have, "fail" if refused else result)
    if (top := spec.get("max_moisture_pct")) is not None:
        have = seen.get("moisture_pct") if current else None
        limit = top + spec.get("moisture_tolerance_pct", 0)
        result = "unknown" if have is None else "pass" if have <= limit else "fail"
        add("moisture", limit, have, "fail" if refused else result)
    if spec and lot["ready_on"] > order["needed_by"]:
        add("window", order["needed_by"], lot["ready_on"], "fail")
    return rows


def _unmet(order: dict[str, Any], lot: dict[str, Any]) -> list[str]:
    neither = not order.get("form") and not lot.get("form")
    return [
        c["criterion"]
        for c in spec_check(order, lot)
        if c["result"] != "pass" and not (c["criterion"] == "form" and neither)
    ]


def _event(
    tx: RecordTransaction, kind: str, offer: dict[str, Any], kg: int, lot: dict[str, Any]
) -> None:
    after = _kg(lot) - _committed(tx, lot["id"], "")[0]
    row = {
        "id": f"evt-{uuid.uuid4().hex[:12]}",
        "seq": len([e for e in tx.items(EVENT) if e["listing_id"] == lot["id"]]) + 1,
        "kind": kind,
        "listing_id": lot["id"],
        "offer_id": offer["id"],
        "kg": kg,
        "available_after_kg": after,
        "at": now_iso(),
    }
    tx.put(EVENT, row["id"], row, URL)


def stock_events(listing_id: str) -> list[dict[str, Any]]:
    rows = [e for e in _STORE.items(EVENT) if e["listing_id"] == listing_id]
    return sorted(rows, key=lambda e: e["seq"])


def reconciliation() -> list[dict[str, Any]]:
    rows = [x for x in listings() if x["needs_reconciliation"]]
    every = offers()
    return [
        {
            "listing_id": x["id"],
            "qty_kg": x["qty_kg"],
            "committed_kg": x["committed_kg"],
            "over_kg": x["committed_kg"] - x["qty_kg"],
            "offers": [
                o["id"] for o in every if o["listing_id"] == x["id"] and o["status"] in HELD
            ],
        }
        for x in rows
    ]


def cancel(actor: str, offer_id: str, reason: Any) -> dict[str, Any]:
    why = str(reason or "").strip()[:200]
    if not why:
        raise ValueError("give a reason for the cancellation")
    with _STORE.transaction() as tx:
        offer = tx.get(OFFER, offer_id)
        if not offer:
            raise KeyError("unknown offer")
        lot = tx.get(LISTING, offer["listing_id"])
        if actor != offer["buyer"] and not may_sell(tx, actor, lot):
            raise PermissionError("only the buyer or the farmer on this offer can cancel it")
        if offer["status"] == "cancelled":
            return offer
        if offer["status"] == "delivered":
            raise AllocationConflict("a delivered offer cannot be cancelled")
        held = held_kg(offer, "listing_id")
        saved = {
            **offer,
            "status": "cancelled",
            "cancelled_at": now_iso(),
            "cancelled_by": "buyer" if actor == offer["buyer"] else "farmer",
            "cancel_reason": why,
        }
        tx.put(OFFER, offer_id, saved, URL)
        if lot and offer["status"] == "selected":
            _event(tx, "cancelled", saved, held, lot)
            if held and lot.get("visible_to_buyers"):
                tx.put(LISTING, lot["id"], _consented(lot, "sale cancelled", False), URL)
        if pickup := tx.get(PICKUP, offer_id):
            tx.put(PICKUP, offer_id, {**pickup, "cancelled_at": now_iso()}, URL)
        for row in tx.items(RESERVE):
            if row.get("offer_id") == offer_id:
                tx.put(RESERVE, row["id"], {**row, "status": "cancelled"}, URL)
    clear_cache()
    return saved


def _kg(body: dict[str, Any]) -> int:
    value = body.get("qty_kg")
    if isinstance(value, bool) or (isinstance(value, float) and not value.is_integer()):
        raise ValueError("qty_kg must be a whole number of kg")
    try:
        kg = int(body.get("qty_kg"))
    except (TypeError, ValueError) as exc:
        raise ValueError("qty_kg must be a whole number of kg") from exc
    if not 0 < kg <= MAX_KG:
        raise ValueError(f"qty_kg must be between 1 and {MAX_KG:,}")
    return kg


def _save(source: str, record: dict[str, Any]) -> dict[str, Any]:
    _STORE.update(source, record["id"], lambda _old: record, URL)
    return record


def km_between(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    p1, p2 = math.radians(lat1), math.radians(lat2)
    a = (
        math.sin((p2 - p1) / 2) ** 2
        + math.cos(p1) * math.cos(p2) * math.sin(math.radians(lon2 - lon1) / 2) ** 2
    )
    return 6371.0 * 2 * math.asin(math.sqrt(a))


def yield_kg_ha(produce: str) -> float:
    official = baseline.official_yield(baseline.DEFAULT_COUNTRY, produce)
    return official.get("kg_ha") or YIELD_T_HA[produce] * 1000


def counted_kg(produce: str, qty_kg: int, area_ha: float | None) -> int:
    if area_ha is None or area_ha <= 0:
        return qty_kg
    cap = int(area_ha * yield_kg_ha(produce) * LISTING_CAP_FACTOR)
    return min(qty_kg, cap)


def _contributions(raw: Any, kg: int) -> list[dict[str, Any]]:
    if not raw:
        return []
    rows = [
        {"member": str(r.get("member") or "").strip()[:80], "qty_kg": int(r.get("qty_kg") or 0)}
        for r in raw
    ]
    if (
        any(not r["member"] or r["qty_kg"] <= 0 for r in rows)
        or sum(r["qty_kg"] for r in rows) != kg
    ):
        raise ValueError("member amounts must be positive and add up to the listed kg")
    return rows


def _listing_record(farmer: str, body: dict[str, Any]) -> dict[str, Any]:
    produce, kg = _produce(body), _kg(body)
    town, lat, lon = _place(body)
    producer_id = body.get("producer_id")
    if producer_id:
        from . import producers

        producers.require_act(farmer, str(producer_id))
    contributions = _contributions(body.get("contributions"), kg)
    area = body.get("area_ha")
    area_ha = float(area) if area not in (None, "") else None
    if area_ha is not None and not 0 < area_ha < 1e6:
        raise ValueError("area_ha must be a positive number")
    ready = _day(body.get("ready_on"), "ready_on").isoformat()
    demo = bool(body.get("demo", False))
    share = body.get("visible_to_buyers")
    if share is not None and not isinstance(share, bool):
        raise ValueError("visible_to_buyers must be true or false")
    record = {
        "id": f"lst-{uuid.uuid4().hex[:12]}",
        "farmer": farmer,
        "farmer_name": body.get("farmer_name"),
        "producer_id": producer_id,
        "contributions": contributions,
        "produce": produce,
        "qty_kg": kg,
        "counted_kg": counted_kg(produce, kg, area_ha),
        "area_ha": area_ha,
        "ready_on": ready,
        "town": town,
        "lat": lat,
        "lon": lon,
        "ask_mmk_kg": price_mmk(body.get("ask_mmk_kg"), "ask_mmk_kg"),
        "form": _form(body, produce),
        "source_lot": _source_lot(body.get("lot")),
        "visible_to_buyers": demo if demo and share is None else share,
        "outcome": None,
        "demo": demo,
        "created_at": now_iso(),
    }
    return record


def _source_lot(raw: Any) -> str | None:
    if not raw:
        return None
    if not isinstance(raw, dict) or not raw.get("farm_id") or not raw.get("lot_id"):
        raise ValueError("lot needs farm_id and lot_id")
    return f"{raw['farm_id']}|{raw['lot_id']}"


def post_listing(farmer: str, body: dict[str, Any]) -> dict[str, Any]:
    record = _listing_record(farmer, body)
    with _STORE.transaction() as tx:
        saved = _write_listing(tx, record, seen=body.get("seen_revision"))
    _purge(record["town"], record["produce"])
    producer_id = record["producer_id"]
    if producer_id:
        from . import producers

        producers.log_listing(str(producer_id), farmer, saved["id"])
    return saved


def _same_listing(old: dict[str, Any], new: dict[str, Any]) -> bool:
    fields = ("qty_kg", "area_ha", "ask_mmk_kg", "contributions")
    return all(old.get(k) == new[k] for k in fields) and (
        new["visible_to_buyers"] in (None, shared(old))
    )


def _write_listing(
    tx: RecordTransaction, record: dict[str, Any], *, reuse: bool = False, seen: Any = None
) -> dict[str, Any]:
    if not may_sell(tx, record["farmer"], record):
        raise PermissionError("you cannot act for this farmer")
    fields = ["producer_id", "produce", "ready_on", "town", "form", "source_lot"]
    if not record["producer_id"]:
        fields.append("farmer")
    actor = record["farmer"]
    matches = [
        row
        for row in tx.items(LISTING)
        if row["demo"] == record["demo"] and all(row.get(k) == record[k] for k in fields)
    ]
    if len(matches) > 1:
        raise AllocationConflict("duplicate listings need reconciliation")
    existing = matches[0] if matches else None
    if existing:
        used = _committed(tx, existing["id"], "")[0]
        if used > existing["qty_kg"]:
            raise AllocationConflict("overallocated lot needs reconciliation")
        if reuse:
            return existing
        if seen is not None and seen != existing.get("revision", 1):
            if _same_listing(existing, record):
                return existing
            raise AllocationConflict(
                "this harvest was changed on another device. Check it, then save again"
            )
        if used and existing["qty_kg"] != record["qty_kg"]:
            raise AllocationConflict("cannot resize a committed lot")
        kept = (
            "id",
            "farmer",
            "outcome",
            "created_at",
            "consent",
            "consent_log",
            "inspection",
            "inspection_log",
        )
        record.update({k: existing[k] for k in kept if k in existing})
    record["revision"] = existing.get("revision", 1) + 1 if existing else 1
    if record["source_lot"]:
        from . import lots

        lots.check_listing(tx, record)
    if not record["demo"]:
        share = record["visible_to_buyers"]
        if share is None:
            record["visible_to_buyers"] = bool(existing and existing.get("visible_to_buyers"))
        elif share and existing and shared(existing):
            pass
        elif share or record.get("consent"):
            record.update(_consented(record, actor, share))
    tx.put(LISTING, record["id"], record, URL)
    return record


def channel_for(buyer_kind: str) -> str:
    if buyer_kind in BULK_KINDS:
        return "bulk"
    if buyer_kind in DIRECT_KINDS:
        return "direct"
    raise ValueError(f"buyer_kind must be one of {', '.join(sorted(BULK_KINDS | DIRECT_KINDS))}")


def _preorder_record(buyer: str, buyer_kind: str, body: dict[str, Any]) -> dict[str, Any]:
    produce, kg = _produce(body), _kg(body)
    town, lat, lon = _place(body)
    record = {
        "id": f"pre-{uuid.uuid4().hex[:12]}",
        "buyer": buyer,
        "buyer_name": body.get("buyer_name"),
        "buyer_kind": buyer_kind,
        "channel": channel_for(buyer_kind),
        "produce": produce,
        "qty_kg": kg,
        "needed_by": _day(body.get("needed_by"), "needed_by").isoformat(),
        "town": town,
        "lat": lat,
        "lon": lon,
        "price_offer_mmk_kg": price_mmk(body.get("price_offer_mmk_kg"), "price_offer_mmk_kg"),
        "form": _form(body, produce),
        "spec": _spec(body.get("spec")),
        "target_listing_ids": list(body.get("target_listing_ids") or []),
        "status": "open",
        "demo": bool(body.get("demo", False)),
        "created_at": now_iso(),
    }
    return record


def post_preorder(buyer: str, buyer_kind: str, body: dict[str, Any]) -> dict[str, Any]:
    record = _preorder_record(buyer, buyer_kind, body)
    saved = _save(PREORDER, record)
    _purge(record["town"], record["produce"])
    return saved


def mark_buyer_verified(buyer: str) -> None:
    _STORE.update(BUYER, buyer, lambda old: {**(old or {}), "buyer": buyer, "verified": True}, URL)


def buyer_verified(buyer: str) -> bool:
    record = _STORE.get(BUYER, buyer)
    return bool(record and record["payload"].get("verified"))


def _committed(tx: RecordTransaction, listing_id: str, preorder_id: str) -> tuple[int, int]:
    def total(field: str, key: str) -> int:
        if not key:
            return 0
        rows = tx.conn.execute(
            f"SELECT payload FROM records WHERE source='offer' "
            f"AND json_extract(payload,'$.{field}')=?",
            (key,),
        )
        return sum(held_kg(json.loads(row[0]), field) for row in rows)

    return total("listing_id", listing_id), total("preorder_id", preorder_id)


def _balances(source: str) -> list[dict[str, Any]]:
    key = "listing_id" if source == LISTING else "preorder_id"
    with _STORE.transaction(write=False) as tx:
        rows = tx.items(source)
        used: Counter[str] = Counter()
        for offer in tx.items(OFFER):
            if held := held_kg(offer, key):
                used[offer[key]] += held
        seasons = {s["id"]: s for s in tx.items("season_order")} if source == PREORDER else {}
    seasonal_use: Counter[str] = Counter()
    for row in rows:
        if season_id := row.get("season_order_id"):
            seasonal_use[season_id] += used[row["id"]]
    for row in rows:
        committed = used[row["id"]]
        row["committed_kg"] = committed
        row["available_kg"] = max(0, row["qty_kg"] - committed)
        row["needs_reconciliation"] = committed > row["qty_kg"]
        if season_id := row.get("season_order_id"):
            season = seasons.get(season_id)
            remaining = season["total_kg"] - seasonal_use[season_id] if season else 0
            row["needs_reconciliation"] |= season is None or remaining < 0
            if not season or season["status"] != "open":
                remaining = 0
            row["available_kg"] = min(row["available_kg"], max(0, remaining))
    return rows


def listings() -> list[dict[str, Any]]:
    return _balances(LISTING)


def buyer_listings() -> list[dict[str, Any]]:
    return [row for row in listings() if shared(row)]


def town_stock(buyer_view: bool) -> list[dict[str, Any]]:
    if not buyer_view:
        return listings()
    return [row for row in buyer_listings() if in_reach(row, math.inf)]


def preorders() -> list[dict[str, Any]]:
    return _balances(PREORDER)


def offers() -> list[dict[str, Any]]:
    return [live_offer(o) for o in _STORE.items(OFFER)]


def get_preorder(preorder_id: str) -> dict[str, Any]:
    hit = _STORE.get(PREORDER, preorder_id)
    if hit is None:
        raise KeyError(f"no pre-order {preorder_id}")
    return hit["payload"]


def list_preorders(
    town: str | None = None,
    produce: str | None = None,
    channel: str | None = None,
    lat: float | None = None,
    lon: float | None = None,
    farmer: str | None = None,
) -> list[dict[str, Any]]:
    mine = {x["id"] for x in my_listings(farmer)} if farmer else set()
    rows = [
        p
        for p in preorders()
        if p["status"] == "open"
        and p["available_kg"] > 0
        and (not p["target_listing_ids"] or mine & set(p["target_listing_ids"]))
        and (town is None or p["town"].lower() == town.lower())
        and (produce is None or p["produce"] == produce)
        and (channel is None or p["channel"] == channel)
    ]
    rows.sort(key=lambda p: p["created_at"], reverse=True)
    out = []
    for p in rows[:50]:
        item = {k: v for k, v in p.items() if k not in ("lat", "lon")}
        item["qty_kg"] = p["available_kg"]
        if lat is not None and lon is not None:
            item["km"] = round(km_between(lat, lon, p["lat"], p["lon"]))
        out.append(item)
    return out


def apply(farmer: str, preorder_id: str, body: dict[str, Any]) -> dict[str, Any]:
    with _STORE.transaction() as tx:
        order = tx.get(PREORDER, preorder_id)
        if not order:
            raise KeyError("unknown pre-order")
        listing = tx.get(LISTING, str(body.get("listing_id") or ""))
        kg = _kg(body)
        details = {"preorder": preorder_id, "listing": listing and listing["id"], "kg": kg}
        return once(
            tx,
            farmer,
            body.get("request_id"),
            details,
            lambda: _write_offer(tx, farmer, order, listing, kg),
        )


def _write_offer(
    tx: RecordTransaction,
    farmer: str,
    order: dict[str, Any],
    listing: dict[str, Any] | None,
    kg: int,
) -> dict[str, Any]:
    if order["status"] != "open":
        raise AllocationConflict("this pre-order is no longer open")
    if not listing or not may_sell(tx, farmer, listing):
        raise PermissionError("that listing is not yours")
    if order["target_listing_ids"] and listing["id"] not in order["target_listing_ids"]:
        raise PermissionError("this order was sent to other farms")
    if listing["produce"] != order["produce"]:
        raise ValueError("produce must match the pre-order")
    if "form" in _unmet(order, listing):
        raise ValueError(
            f"rice form must match: the order asks for {order.get('form') or 'an unstated form'}, "
            f"this lot is {listing.get('form') or 'an unstated form'}"
        )
    if kg > min(order["qty_kg"], listing["qty_kg"]):
        raise AllocationConflict("offer exceeds the listing or order quantity")
    record = {
        "id": f"off-{uuid.uuid4().hex[:12]}",
        "preorder_id": order["id"],
        "listing_id": listing["id"],
        "farmer": listing["farmer"],
        "offered_by": farmer,
        "ask_mmk_kg": listing.get("ask_mmk_kg"),
        "buyer": order["buyer"],
        "qty_kg": kg,
        "status": "candidate",
        "created_at": now_iso(),
    }
    tx.put(OFFER, record["id"], record, URL)
    return record


def _check_selection(
    tx: RecordTransaction, order: dict[str, Any], offer: dict[str, Any], lot: dict[str, Any] | None
) -> None:
    if order["status"] != "open" or offer["status"] != "candidate":
        raise AllocationConflict("the order or offer is no longer open")
    if not lot or lot["farmer"] != offer["farmer"] or lot["produce"] != order["produce"]:
        raise AllocationConflict("listing no longer matches the order")
    if not may_sell(tx, offer.get("offered_by", offer["farmer"]), lot):
        raise AllocationConflict("whoever made this offer can no longer sell for this farmer")
    if order["target_listing_ids"] and lot["id"] not in order["target_listing_ids"]:
        raise AllocationConflict("listing is outside the order")
    if unmet := _unmet(order, lot):
        raise AllocationConflict(f"the lot does not meet the order: {', '.join(unmet)}")
    kg = _kg(offer)
    sold, filled = _committed(tx, lot["id"], order["id"])
    if sold + kg > _kg(lot) or filled + kg > _kg(order):
        raise AllocationConflict(
            "not enough stock or demand left. Refresh and agree a new quantity"
        )
    if order.get("season_order_id"):
        season_id = order["season_order_id"]
        season = tx.get("season_order", season_id)
        ids = {p["id"] for p in tx.items(PREORDER) if p.get("season_order_id") == season_id}
        committed = sum(
            held_kg(o, "preorder_id") for o in tx.items(OFFER) if o["preorder_id"] in ids
        )
        if not season or season["status"] != "open" or committed + kg > season["total_kg"]:
            raise AllocationConflict("not enough seasonal demand left")


def candidate_snapshot(
    buyer: str, preorder_id: str
) -> tuple[dict[str, Any], list[tuple[dict[str, Any], dict[str, Any] | None]]]:
    with _STORE.transaction(write=False) as tx:
        order = tx.get(PREORDER, preorder_id)
        if not order:
            raise KeyError("unknown pre-order")
        if order["buyer"] != buyer:
            raise PermissionError("only the buyer who posted this pre-order can see its offers")
        rows = []
        for (payload,) in tx.conn.execute(
            "SELECT payload FROM records WHERE source='offer' "
            "AND json_extract(payload,'$.preorder_id')=?",
            (preorder_id,),
        ):
            offer = live_offer(json.loads(payload))
            if offer["buyer"] != buyer:
                continue
            lot = tx.get(LISTING, offer["listing_id"])
            try:
                _check_selection(tx, order, offer, lot)
            except AllocationConflict:
                offer["selectable"] = False
            else:
                offer["selectable"] = True
            rows.append((offer, lot))
        return order, rows


def agreed_price(
    offer: dict[str, Any], lot: dict[str, Any], order: dict[str, Any]
) -> tuple[int | None, str | None]:
    if "agreed_mmk_kg" in offer:
        return offer["agreed_mmk_kg"], offer["agreed_basis"]
    if ask := offer.get("ask_mmk_kg", lot.get("ask_mmk_kg")):
        return ask, "ask"
    if order.get("price_offer_mmk_kg"):
        return order["price_offer_mmk_kg"], "offer"
    return None, None


def select(buyer: str, preorder_id: str, offer_id: str, hold_hours: Any = None) -> dict[str, Any]:
    hold = None if hold_hours is None else _number(hold_hours, "hold_hours", 1, MAX_HOLD_HOURS)
    with _STORE.transaction() as tx:
        order = tx.get(PREORDER, preorder_id)
        if not order:
            raise KeyError("unknown pre-order")
        if order["buyer"] != buyer:
            raise PermissionError("only the buyer who posted this pre-order can select")
        offer = tx.get(OFFER, offer_id)
        if not offer or offer["preorder_id"] != preorder_id or offer["buyer"] != buyer:
            raise KeyError("no such offer on this pre-order")
        if offer["status"] == "delivered":
            raise ValueError("a delivered offer cannot be selected again")
        if live_offer(offer)["status"] == "expired":
            raise AllocationConflict("this hold expired. Ask the farmer to offer again")
        if offer["status"] == "selected":
            return offer
        lot = tx.get(LISTING, offer["listing_id"])
        _check_selection(tx, order, offer, lot)
        price, basis = agreed_price(offer, lot, order)
        saved = {
            **offer,
            "status": "selected",
            "selected_at": now_iso(),
            "agreed_mmk_kg": price,
            "agreed_basis": basis,
        }
        if hold is not None:
            saved["hold_until"] = later_iso(hold)
        tx.put(OFFER, offer_id, saved, URL)
        _event(tx, "selected", saved, _kg(saved), lot)
    clear_cache()
    return saved


def _in_window(day: str, on: date) -> bool:
    return abs((date.fromisoformat(day) - on).days) <= WINDOW_DAYS


def _balance(
    town: str, produce: str, on: date, stock: list[dict[str, Any]] | None = None
) -> dict[str, Any]:
    town_l = town.lower()
    supply = [
        x
        for x in (listings() if stock is None else stock)
        if x["available_kg"]
        and x["town"].lower() == town_l
        and x["produce"] == produce
        and _in_window(x["ready_on"], on)
    ]
    demand = [
        x
        for x in preorders()
        if x["status"] == "open"
        and x["available_kg"]
        and x["town"].lower() == town_l
        and x["produce"] == produce
        and _in_window(x["needed_by"], on)
    ]
    unique = {}
    for order in demand:
        key = order.get("season_order_id") or order["id"]
        if key not in unique or order["available_kg"] > unique[key]["available_kg"]:
            unique[key] = order
    demand = list(unique.values())
    supply_kg = sum(min(x["counted_kg"], x["available_kg"]) for x in supply)
    demand_kg = int(
        sum(
            x["available_kg"] * (1.0 if buyer_verified(x["buyer"]) else UNVERIFIED_WEIGHT)
            for x in demand
        )
    )
    if demand_kg == 0:
        level, ratio = ("no-buyers" if supply_kg else "no-data"), None
    else:
        ratio = round(supply_kg / demand_kg, 2)
        level = "short" if ratio < SHORT_BELOW else "glut" if ratio > GLUT_ABOVE else "balanced"
    places = supply + demand
    centre = (
        (sum(p["lat"] for p in places) / len(places), sum(p["lon"] for p in places) / len(places))
        if places
        else None
    )
    return {
        "town": town,
        "supply_kg": supply_kg,
        "demand_kg": demand_kg,
        "unmet_kg": max(demand_kg - supply_kg, 0),
        "ratio": ratio,
        "level": level,
        "listings": len(supply),
        "farmers": len({x["farmer"] for x in supply}),
        "buyers": len({x["buyer"] for x in demand}),
        "bulk_orders": sum(1 for x in demand if x["channel"] == "bulk"),
        "centre": centre,
    }


def towns_balance(
    produce: str, on: str, today: date | None = None, *, buyer_view: bool = False
) -> list[dict[str, Any]]:
    produce = produce.strip().lower()
    if produce not in PRODUCE:
        raise ValueError(f"produce must be one of {', '.join(sorted(PRODUCE))}")
    on_day = _day(on, "on")
    key = f"towns|{produce}|{on_day.isoformat()}"
    hit = None if buyer_view else _OUTLOOKS.get(key)
    if hit and hit[0] > time.time():
        return hit[1]
    stock = town_stock(buyer_view)
    names = {x["town"] for x in stock if x["produce"] == produce}
    names |= {p["town"] for p in preorders() if p["produce"] == produce and p["status"] == "open"}
    rows = []
    for town in sorted(names):
        here = _balance(town, produce, on_day, stock)
        if here["level"] == "no-data" or not here["centre"]:
            continue
        rows.append(
            {
                "town": town,
                "level": here["level"],
                "supply_kg": here["supply_kg"],
                "demand_kg": here["demand_kg"],
                "listings": here["listings"],
                "buyers": here["buyers"],
                "lat": round(here["centre"][0], 2),
                "lon": round(here["centre"][1], 2),
            }
        )
    if not buyer_view:
        _remember(key, rows)
    return rows


def coverage(listing_count: int, buyer_count: int) -> str:
    if listing_count < 10 or buyer_count < 3:
        return "early"
    return "some" if listing_count <= 30 else "good"


def outlook(
    town: str, produce: str, on: str, today: date | None = None, *, buyer_view: bool = False
) -> dict[str, Any]:
    produce = produce.strip().lower()
    if produce not in PRODUCE:
        raise ValueError(f"produce must be one of {', '.join(sorted(PRODUCE))}")
    on_day, today = _day(on, "on"), today or date.today()
    key = f"{town.lower()}|{produce}|{on_day.isoformat()}|{today.isoformat()}"
    hit = None if buyer_view else _OUTLOOKS.get(key)
    if hit and hit[0] > time.time():
        return hit[1]

    stock = town_stock(buyer_view)
    here = _balance(town, produce, on_day, stock)
    towns = {
        x["town"]
        for x in stock + preorders()
        if x["produce"] == produce and x["town"].lower() != town.lower()
    }
    nearby = []
    if here["centre"]:
        for other in sorted(towns):
            there = _balance(other, produce, on_day, stock)
            if not there["centre"]:
                continue
            km = km_between(*here["centre"], *there["centre"])
            if km <= NEARBY_KM:
                nearby.append(
                    {
                        "town": other,
                        "km": round(km, 1),
                        "level": there["level"],
                        "unmet_kg": there["unmet_kg"],
                    }
                )
    nearby.sort(key=lambda n: n["km"])

    price = (
        prices.trend(produce, *here["centre"])
        if here["centre"]
        else {"field": "price", "reason": "no place known yet"}
    )
    label = coverage(here["listings"], here["buyers"])
    level = here["level"]
    advice: list[dict[str, Any]] = []
    if level == "glut" and here["bulk_orders"]:
        advice.append({"id": "presell-bulk", "params": {"orders": here["bulk_orders"]}})
    for n in nearby:
        if n["unmet_kg"] > 0 and n["level"] in ("short", "balanced"):
            advice.append(
                {
                    "id": "try-nearby",
                    "params": {"town": n["town"], "km": n["km"], "unmet_kg": n["unmet_kg"]},
                }
            )
            break
    if level == "glut" and produce in STORABLE:
        advice.append({"id": "stagger-harvest", "params": {}})
    change = price.get("change_3m_pct") if isinstance(price, dict) else None
    if change is not None and change < PRICE_FELL_PCT:
        advice.append({"id": "price-fell", "params": {"pct": change, "months": 3}})
    if level == "glut" and (on_day - today).days > PLANTING_AHEAD_DAYS:
        advice.append({"id": "plant-other", "params": {"share": "part"}})
    no_reach = None
    if level in ("no-buyers", "glut") and here["centre"]:
        from . import reach

        found = reach.processors(produce, *here["centre"], on_day, today)
        if found:
            advice.append(
                {
                    "id": "reach-processors",
                    "params": {"n": len(found), "km": max(r["road_km"] for r in found)},
                }
            )
        else:
            no_reach = {"options": reach.no_reach_options(produce)}

    result = {
        "town": town,
        "produce": produce,
        "on": on_day.isoformat(),
        "window_days": WINDOW_DAYS,
        "supply_kg": here["supply_kg"],
        "demand_kg": here["demand_kg"],
        "ratio": here["ratio"],
        "level": level,
        "verdict": f"early-{level}" if label == "early" else level,
        "coverage": {
            "listings": here["listings"],
            "farmers": here["farmers"],
            "buyers": here["buyers"],
            "label": label,
        },
        "price": price,
        "advice": advice,
        "nearby": nearby,
        "baseline": baseline.summary(baseline.DEFAULT_COUNTRY, produce, today),
        "market_open": market_open(town),
        **({"no_reach": no_reach} if no_reach else {}),
        "yield_status": YIELD_STATUS,
    }
    if not buyer_view:
        _remember(key, result)
    return result


DEMO_TOWNS: tuple[
    tuple[str, float, float, str, tuple[int, ...], tuple[tuple[str, int], ...]], ...
] = (
    ("Nyaungshwe", 20.66, 96.935, "tomato", (1500, 2000, 2500, 3000), (("processor", 2000),)),
    ("Taunggyi", 20.78, 97.03, "tomato", (300,), (("factory", 3000), ("restaurant", 200))),
    (
        "Aungban",
        20.66,
        96.63,
        "potato",
        (800, 800),
        (("factory", 5000), ("processor", 2000), ("household", 20)),
    ),
    (
        "Maubin",
        16.73,
        95.65,
        "rice",
        (2000, 2000, 2000, 2000),
        (("cooperative", 6000), ("retail", 500)),
    ),
    ("Hmawbi", 17.10, 96.05, "tomato", (900, 900), (("restaurant", 400), ("household", 30))),
    ("Taikkyi", 17.32, 95.97, "tomato", (100,), (("processor", 1500),)),
)


DEMO_SEED_VERSION = "2"


def _clear_demo() -> None:
    gone = {x["id"] for x in listings() + preorders() if x.get("demo")}
    orphans = [o["id"] for o in offers() if {o["listing_id"], o["preorder_id"]} & gone]
    conn, lock = connect("contracts.sqlite")
    with lock:
        conn.execute(
            "DELETE FROM records WHERE source IN (?, ?) AND json_extract(payload, '$.demo') = 1",
            (LISTING, PREORDER),
        )
        for offer_id in orphans:
            conn.execute("DELETE FROM records WHERE source = ? AND key = ?", (OFFER, offer_id))
        conn.commit()
    clear_cache()


def seed_demo() -> int:
    marker = _STORE.get("demo_seed", "version")
    if marker and marker["payload"].get("version") == DEMO_SEED_VERSION:
        return 0
    _clear_demo()
    _STORE.update("demo_seed", "version", lambda _old: {"version": DEMO_SEED_VERSION}, URL)
    added = 0
    ready = (date.today() + timedelta(days=21)).isoformat()
    for t, (town, lat, lon, produce, supply, demand) in enumerate(DEMO_TOWNS):
        for j, kg in enumerate(supply):
            body = {
                "produce": produce,
                "qty_kg": kg,
                "ready_on": ready,
                "town": town,
                "lat": lat + 0.008 * j,
                "lon": lon - 0.006 * j,
                "demo": True,
                "farmer_name": f"Demo farm {t + 1}.{j + 1}",
            }
            post_listing(f"demo-farmer-{t}-{j}", body)
            added += 1
        for k, (kind, kg) in enumerate(demand):
            buyer = f"demo-buyer-{t}-{k}"
            body = {
                "produce": produce,
                "qty_kg": kg,
                "needed_by": ready,
                "town": town,
                "lat": lat + 0.01,
                "lon": lon + 0.01,
                "demo": True,
                "buyer_name": f"Demo {kind} {t + 1}.{k + 1}",
            }
            post_preorder(buyer, kind, body)
            mark_buyer_verified(buyer)
            added += 1
    return added
