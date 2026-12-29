from __future__ import annotations

import json
import math
import time
import uuid
from collections import Counter
from datetime import date, timedelta
from typing import Any

from . import baseline
from .config import get_settings
from .data import prices
from .store import RecordCache, RecordTransaction, connect, now_iso

_STORE = RecordCache("contracts.sqlite")
URL = "agriquill://market"
LISTING, PREORDER, OFFER, BUYER = "listing", "preorder", "offer", "buyer"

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
    ask = body.get("ask_mmk_kg")
    ready = _day(body.get("ready_on"), "ready_on").isoformat()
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
        "ask_mmk_kg": int(ask) if ask not in (None, "") else None,
        "visible_to_buyers": bool(body.get("visible_to_buyers", True)),
        "outcome": None,
        "demo": bool(body.get("demo", False)),
        "created_at": now_iso(),
    }
    return record


def post_listing(farmer: str, body: dict[str, Any]) -> dict[str, Any]:
    record = _listing_record(farmer, body)
    with _STORE.transaction() as tx:
        saved = _write_listing(tx, record)
    _purge(record["town"], record["produce"])
    producer_id = record["producer_id"]
    if producer_id:
        from . import producers

        producers.log_listing(str(producer_id), farmer, saved["id"])
    return saved


def _write_listing(
    tx: RecordTransaction, record: dict[str, Any], *, reuse: bool = False
) -> dict[str, Any]:
    fields = ("farmer", "producer_id", "produce", "ready_on", "town")
    matches = [
        row
        for row in tx.items(LISTING)
        if row["demo"] == record["demo"] and all(row[k] == record[k] for k in fields)
    ]
    if len(matches) > 1:
        raise AllocationConflict("duplicate listings need reconciliation")
    if matches:
        existing = matches[0]
        used = _committed(tx, existing["id"], "")[0]
        if used > existing["qty_kg"]:
            raise AllocationConflict("overallocated lot needs reconciliation")
        if reuse:
            return existing
        if used and existing["qty_kg"] != record["qty_kg"]:
            raise AllocationConflict("cannot resize a committed lot")
        record.update(
            id=existing["id"], outcome=existing["outcome"], created_at=existing["created_at"]
        )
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
    offer = body.get("price_offer_mmk_kg")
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
        "price_offer_mmk_kg": int(offer) if offer not in (None, "") else None,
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
            f"SELECT json_extract(payload,'$.qty_kg') FROM records WHERE source='offer' "
            f"AND json_extract(payload,'$.{field}')=? "
            "AND json_extract(payload,'$.status') IN ('selected','delivered')",
            (key,),
        )
        return sum(_kg({"qty_kg": row[0]}) for row in rows)

    return total("listing_id", listing_id), total("preorder_id", preorder_id)


def _balances(source: str) -> list[dict[str, Any]]:
    key = "listing_id" if source == LISTING else "preorder_id"
    with _STORE.transaction(write=False) as tx:
        rows = tx.items(source)
        used: Counter[str] = Counter()
        for offer in tx.items(OFFER):
            if offer["status"] in ("selected", "delivered"):
                used[offer[key]] += _kg(offer)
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
    return [row for row in listings() if row.get("visible_to_buyers", True)]


def preorders() -> list[dict[str, Any]]:
    return _balances(PREORDER)


def offers() -> list[dict[str, Any]]:
    return _STORE.items(OFFER)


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
    mine = {x["id"] for x in listings() if farmer and x["farmer"] == farmer}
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
        return _write_offer(tx, farmer, order, listing, _kg(body))


def _write_offer(
    tx: RecordTransaction,
    farmer: str,
    order: dict[str, Any],
    listing: dict[str, Any] | None,
    kg: int,
) -> dict[str, Any]:
    if order["status"] != "open":
        raise AllocationConflict("this pre-order is no longer open")
    if not listing or listing["farmer"] != farmer:
        raise PermissionError("that listing is not yours")
    if order["target_listing_ids"] and listing["id"] not in order["target_listing_ids"]:
        raise PermissionError("this order was sent to other farms")
    if listing["produce"] != order["produce"]:
        raise ValueError("produce must match the pre-order")
    if kg > min(order["qty_kg"], listing["qty_kg"]):
        raise AllocationConflict("offer exceeds the listing or order quantity")
    record = {
        "id": f"off-{uuid.uuid4().hex[:12]}",
        "preorder_id": order["id"],
        "listing_id": listing["id"],
        "farmer": farmer,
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
    if order["target_listing_ids"] and lot["id"] not in order["target_listing_ids"]:
        raise AllocationConflict("listing is outside the order")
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
            _kg(o)
            for o in tx.items(OFFER)
            if o["preorder_id"] in ids and o["status"] in ("selected", "delivered")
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
            offer = json.loads(payload)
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


def select(buyer: str, preorder_id: str, offer_id: str) -> dict[str, Any]:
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
        if offer["status"] == "selected":
            return offer
        _check_selection(tx, order, offer, tx.get(LISTING, offer["listing_id"]))
        saved = {**offer, "status": "selected", "selected_at": now_iso()}
        tx.put(OFFER, offer_id, saved, URL)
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
    stock = buyer_listings() if buyer_view else listings()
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

    stock = buyer_listings() if buyer_view else listings()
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
