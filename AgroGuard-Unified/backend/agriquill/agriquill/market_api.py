from __future__ import annotations

from collections.abc import Callable
from typing import Any

from fastapi import APIRouter, Body, Depends, HTTPException, Query

from . import (
    cropvalue,
    cues,
    haul,
    lots,
    market,
    market_signals,
    producers,
    reach,
    season_match,
    settlement,
    supply,
)
from .config import get_settings
from .data import regions
from .store import RecordConflict


def require_market() -> None:
    if not get_settings().farm_market_enabled:
        raise HTTPException(status_code=404, detail="Not found")


_BODY = Body(...)
_OPTIONAL_BODY = Body(None)
public = APIRouter(prefix="/market")


@public.get("/enabled")
async def enabled() -> dict[str, bool]:
    return {"enabled": get_settings().farm_market_enabled}


def account_of(caller: Any) -> str:
    return caller.account or f"code:{caller.name or 'shared'}"


def _farmer(caller: Any) -> str:
    if not {"crew", "manager"} & set(caller.roles):
        raise HTTPException(status_code=403, detail="only farmer accounts can do this")
    return account_of(caller)


def _buyer(caller: Any) -> tuple[str, str]:
    if "buyer" not in caller.roles:
        raise HTTPException(status_code=403, detail="only buyer accounts can do this")
    return account_of(caller), caller.buyer_kind or "bulk"


def _may_use_farm(caller: Any, farm_id: str) -> None:
    allowed = "manager" in caller.roles if caller.farms is None else farm_id in caller.farms
    if not allowed:
        raise HTTPException(status_code=403, detail="that farm is not assigned to this account")


def _from_profile(farmer: str, body: dict[str, Any]) -> dict[str, Any]:
    producer_id = body.get("producer_id")
    if not producer_id:
        if not isinstance(body.get("lot"), dict):
            raise ValueError("choose the farm profile this harvest comes from")
        return body
    record = producers.require_act(farmer, str(producer_id))
    if record["crops"] and body.get("produce") not in {c["produce"] for c in record["crops"]}:
        raise ValueError("this farm profile does not grow that crop")
    return {**body, "lat": record["lat"], "lon": record["lon"]}


def _run(fn: Callable[..., Any], *args: Any) -> Any:
    try:
        return fn(*args)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except (haul.NotSelected, market.AllocationConflict, RecordConflict) as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except producers.PlanLimit as exc:
        raise HTTPException(status_code=402, detail=str(exc)) from exc
    except producers.NearbyProfile as exc:
        raise HTTPException(
            status_code=409, detail={"message": str(exc), "profile": exc.profile}
        ) from exc
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc).strip("'")) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


def _for_buyer(offer: dict[str, Any]) -> dict[str, Any]:
    return {k: v for k, v in offer.items() if k not in ("farmer", "offered_by")}


def _settled(actor: str, offer: dict[str, Any]) -> dict[str, Any] | None:
    return settlement.statement(actor, offer["id"]) if offer["status"] == "delivered" else None


def _mine(farmer: str) -> list[dict[str, Any]]:
    out = []
    mine = {row["id"]: row for row in market.my_listings(farmer)}
    for offer in market.offers():
        if offer["listing_id"] not in mine:
            continue
        order = market.get_preorder(offer["preorder_id"])
        row = {
            **offer,
            "settlement": _settled(farmer, offer),
            "produce": order["produce"],
            "buyer_name": order.get("buyer_name"),
            "buyer_kind": order["buyer_kind"],
            "channel": order["channel"],
            "town": order["town"],
            "needed_by": order["needed_by"],
            "price_offer_mmk_kg": order["price_offer_mmk_kg"],
            "goods_price_mmk_kg": market.agreed_price(offer, mine[offer["listing_id"]], order)[0],
            "buyer_km": round(haul.route_km(offer), 1),
            "pickup": haul.farmer_view(haul.pickup_for(offer["id"])),
        }
        if offer["status"] in ("selected", "delivered"):
            row["buyer_lat"], row["buyer_lon"] = order["lat"], order["lon"]
        out.append(row)
    return sorted(out, key=lambda r: r["created_at"], reverse=True)


def _candidates(buyer: str, preorder_id: str) -> list[dict[str, Any]]:
    order, candidates = market.candidate_snapshot(buyer, preorder_id)
    rows = []
    for offer, listing in candidates:
        row = {
            **_for_buyer(offer),
            "farmer_name": listing.get("farmer_name") if listing else None,
            "ready_on": listing["ready_on"] if listing else None,
            "farm_town": listing["town"] if listing else None,
            "pickup": haul.pickup_for(offer["id"]),
            "settlement": _settled(buyer, offer),
            "goods_price_mmk_kg": market.agreed_price(offer, listing or {}, order)[0],
        }
        if listing:
            row["checks"] = market.spec_check(order, listing)
            pid = listing.get("producer_id")
            row["reliability"] = season_match.farmer_reliability(pid) if pid else None
            exact = offer["status"] in ("selected", "delivered")
            row["km"] = round(haul.route_km(offer), 1 if exact else 0)
            row.update(_transport(listing, order, offer, 0.0 if exact else 1.0))
            if exact:
                row["farm_lat"], row["farm_lon"] = listing["lat"], listing["lon"]
                row["pool"] = haul.pool(offer["id"])
        rows.append(row)
    return rows


def _transport(
    listing: dict[str, Any], order: dict[str, Any], offer: dict[str, Any], widen_km: float
) -> dict[str, Any]:
    options = haul.estimate(
        (listing["lat"], listing["lon"]),
        (order["lat"], order["lon"]),
        offer["qty_kg"],
        listing["produce"],
        listing["ready_on"],
        widen_km=widen_km,
    )
    price, basis = market.agreed_price(offer, listing, order)
    best = options[0]
    accepted = haul.accepted_kg(offer) if offer["status"] == "delivered" else offer["qty_kg"]
    return {
        "landed": haul.landed_cost(
            price,
            accepted,
            accepted,
            (best["low_mmk"], best["high_mmk"]),
            offer.get("freight_quote"),
        ),
        "transport": options,
        "landed_basis": basis,
        "landed_low": None if price is None else price + best["low_per_kg"],
        "landed_high": None if price is None else price + best["high_per_kg"],
    }


def build(caller_dep: Any, reader_dep: Any) -> APIRouter:
    r = APIRouter(prefix="/market", dependencies=[Depends(require_market)])

    @r.get("/status")
    def status() -> dict[str, bool]:
        return {"enabled": True}

    @r.get("/outlook")
    def outlook(
        town: str = Query(..., max_length=80),
        produce: str = Query(..., max_length=40),
        on: str = Query(..., max_length=10),
        caller: Any = caller_dep,
    ) -> dict[str, Any]:
        return _run(lambda: market.outlook(town, produce, on, buyer_view=caller.roles == {"buyer"}))

    @r.get("/outlook/towns")
    def outlook_towns(
        produce: str = Query(..., max_length=40),
        on: str = Query(..., max_length=10),
        caller: Any = caller_dep,
    ) -> list[dict[str, Any]]:
        return _run(lambda: market.towns_balance(produce, on, buyer_view=caller.roles == {"buyer"}))

    @r.get("/preorders")
    def preorders(
        town: str | None = Query(None, max_length=80),
        produce: str | None = Query(None, max_length=40),
        channel: str | None = Query(None, pattern="^(direct|bulk)$"),
        lat: float | None = Query(None, ge=-90, le=90),
        lon: float | None = Query(None, ge=-180, le=180),
        caller: Any = caller_dep,
    ) -> list[dict[str, Any]]:
        farmer = account_of(caller) if {"crew", "manager"} & set(caller.roles) else None
        return market.list_preorders(town, produce, channel, lat, lon, farmer)

    @r.get("/preorders/mine")
    def my_preorders(caller: Any = caller_dep) -> list[dict[str, Any]]:
        buyer, _ = _buyer(caller)
        rows = [p for p in market.preorders() if p["buyer"] == buyer]
        rows.sort(key=lambda p: p["created_at"], reverse=True)
        sales: dict[str, list[dict[str, Any]]] = {p["id"]: [] for p in rows}
        for offer in market.offers():
            if offer["preorder_id"] in sales:
                sales[offer["preorder_id"]].append(
                    {
                        **{k: offer.get(k) for k in ("status", "disputed_kg", "paid_on")},
                        "pickup": haul.farmer_view(haul.pickup_for(offer["id"])),
                        "settlement": _settled(buyer, offer),
                    }
                )
        return [{**p, "offers": len(sales[p["id"]]), "sales": sales[p["id"]]} for p in rows]

    @r.post("/preorders", status_code=201)
    async def post_preorder(
        body: dict[str, Any] = _BODY, caller: Any = caller_dep
    ) -> dict[str, Any]:
        buyer, kind = _buyer(caller)
        return _run(market.post_preorder, buyer, kind, {**body, "buyer_name": caller.name})

    @r.post("/listings", status_code=201)
    async def post_listing(
        body: dict[str, Any] = _BODY, caller: Any = caller_dep
    ) -> dict[str, Any]:
        farmer = _farmer(caller)
        body = _run(_from_profile, farmer, body)
        if isinstance(body.get("lot"), dict):
            _may_use_farm(caller, str(body["lot"].get("farm_id")))
        listing = _run(
            market.post_listing, farmer, {**body, "farmer_name": caller.name, "demo": False}
        )
        check = None
        if listing.get("producer_id"):
            record = producers.get(listing["producer_id"])
            expected = market_signals.expected_kg(record, listing["produce"])
            check = market_signals.gap(listing["qty_kg"], expected.get("kg"))
        return {**listing, "check": check}

    @r.get("/listings/mine")
    def my_listings(caller: Any = caller_dep) -> list[dict[str, Any]]:
        return market.my_listings(_farmer(caller))

    @r.post("/listings/{listing_id}/consent")
    def listing_consent(
        listing_id: str, body: dict[str, Any] = _BODY, caller: Any = caller_dep
    ) -> dict[str, Any]:
        return _run(market.set_consent, _farmer(caller), listing_id, body)

    @r.post("/listings/{listing_id}/inspection")
    def listing_inspection(
        listing_id: str, body: dict[str, Any] = _BODY, caller: Any = caller_dep
    ) -> dict[str, Any]:
        if "manager" not in caller.roles:
            raise HTTPException(status_code=403, detail="only a farm manager can record this")
        return _run(market.record_inspection, account_of(caller), listing_id, body)

    @r.post("/lots/derive", status_code=201)
    def derive_lots(body: dict[str, Any] = _BODY, caller: Any = caller_dep) -> dict[str, Any]:
        _farmer(caller)
        farm_id = str(body.get("farm_id") or "")
        _may_use_farm(caller, farm_id)
        return _run(lots.derive, farm_id, body, caller.name or account_of(caller))

    @r.get("/cues")
    def producer_cues(
        producer_id: str = Query(..., max_length=40),
        since: str | None = Query(None, max_length=10),
        caller: Any = caller_dep,
    ) -> list[dict[str, Any]]:
        return _run(cues.cues, _farmer(caller), producer_id, since)

    @r.get("/producers/{producer_id}/season")
    def season(producer_id: str, caller: Any = caller_dep) -> dict[str, Any]:
        return _run(season_match.season_record, _farmer(caller), producer_id)

    @r.get("/supply")
    def supply_search(
        produce: str = Query(..., max_length=40),
        lat: float = Query(..., ge=-90, le=90),
        lon: float = Query(..., ge=-180, le=180),
        radius_km: float = Query(supply.DEFAULT_RADIUS_KM, gt=0, le=supply.MAX_RADIUS_KM),
        kg: int | None = Query(None, ge=1),
        budget: float | None = Query(None, gt=0),
        by: str | None = Query(None, max_length=10),
        form: str | None = Query(None, pattern="^(paddy|milled)$"),
        caller: Any = caller_dep,
    ) -> dict[str, Any]:
        _buyer(caller)
        by_date = _run(market._day, by, "by") if by else None
        return _run(supply.supply, produce, lat, lon, radius_km, kg, budget, by_date, None, form)

    @r.post("/saved-searches", status_code=201)
    async def save_search(body: dict[str, Any] = _BODY, caller: Any = caller_dep) -> dict[str, Any]:
        buyer, _ = _buyer(caller)
        return _run(supply.save_search, buyer, body)

    @r.get("/cues/buyer")
    def buyer_cues(
        since: str | None = Query(None, max_length=10), caller: Any = caller_dep
    ) -> list[dict[str, Any]]:
        buyer, _ = _buyer(caller)
        return cues.buyer_cues(buyer, since)

    @r.get("/surplus")
    def surplus(
        produce: str = Query(..., max_length=40),
        lat: float = Query(..., ge=-90, le=90),
        lon: float = Query(..., ge=-180, le=180),
        on: str = Query(..., max_length=10),
        caller: Any = caller_dep,
    ) -> list[dict[str, Any]]:
        _, kind = _buyer(caller)
        if kind not in reach.KINDS:
            raise HTTPException(status_code=403, detail="only food businesses see surplus towns")
        return _run(lambda: reach.surplus(produce, lat, lon, market._day(on, "on")))

    @r.get("/signals")
    def signals(
        producer_id: str = Query(..., max_length=40),
        produce: str = Query(..., max_length=40),
        severity: str | None = Query(None, max_length=20),
        caller: Any = caller_dep,
    ) -> dict[str, Any]:
        record = _run(producers.require_act, _farmer(caller), producer_id)
        return {
            "ready_on": market_signals.ready_on(record, produce),
            "expected_kg": market_signals.expected_kg(record, produce),
            "grade": market_signals.grade_route(severity),
            "market_open": market.market_open(record.get("township") or ""),
        }

    @r.get("/plant-ideas")
    def plant_ideas(
        producer_id: str = Query(..., max_length=40),
        month: int = Query(..., ge=1, le=12),
        caller: Any = caller_dep,
    ) -> list[dict[str, Any]]:
        record = _run(producers.require_act, _farmer(caller), producer_id)
        town = record.get("township") or record.get("village") or ""
        site = cropvalue.site_from_region(regions.get(town)) if town else {}
        return market_signals.what_to_plant(site, month, town)

    @r.post("/preorders/{preorder_id}/offers", status_code=201)
    async def apply(
        preorder_id: str, body: dict[str, Any] = _BODY, caller: Any = caller_dep
    ) -> dict[str, Any]:
        return _run(market.apply, _farmer(caller), preorder_id, body)

    @r.get("/preorders/{preorder_id}/offers")
    def candidates(preorder_id: str, caller: Any = caller_dep) -> list[dict[str, Any]]:
        buyer, _ = _buyer(caller)
        return _run(_candidates, buyer, preorder_id)

    @r.post("/preorders/{preorder_id}/offers/{offer_id}/select")
    async def select(
        preorder_id: str,
        offer_id: str,
        body: dict[str, Any] | None = _OPTIONAL_BODY,
        caller: Any = caller_dep,
    ) -> dict[str, Any]:
        buyer, _ = _buyer(caller)
        hold = (body or {}).get("hold_hours")
        return _for_buyer(_run(market.select, buyer, preorder_id, offer_id, hold))

    @r.get("/offers/mine")
    def mine(caller: Any = caller_dep) -> list[dict[str, Any]]:
        farmer = _farmer(caller)
        season_match.activate()
        return _mine(farmer)

    @r.post("/season-orders", status_code=201)
    async def post_season_order(
        body: dict[str, Any] = _BODY, caller: Any = caller_dep
    ) -> dict[str, Any]:
        buyer, kind = _buyer(caller)
        return _run(season_match.post_order, buyer, kind, {**body, "buyer_name": caller.name})

    @r.get("/season-orders/mine")
    def my_season_orders(caller: Any = caller_dep) -> list[dict[str, Any]]:
        buyer, _ = _buyer(caller)
        return season_match.mine(buyer)

    @r.get("/season-orders/matches")
    def season_matches(
        producer_id: str = Query(..., max_length=40), caller: Any = caller_dep
    ) -> list[dict[str, Any]]:
        farmer = _farmer(caller)
        season_match.activate()
        return _run(season_match.matches, farmer, producer_id)

    @r.post("/season-orders/{order_id}/reserve", status_code=201)
    async def reserve_season(
        order_id: str, body: dict[str, Any] = _BODY, caller: Any = caller_dep
    ) -> dict[str, Any]:
        return _run(
            season_match.reserve,
            _farmer(caller),
            str(body.get("producer_id") or ""),
            order_id,
            body.get("kg"),
            body.get("request_id"),
        )

    @r.post("/offers/{offer_id}/paid")
    async def paid(
        offer_id: str, body: dict[str, Any] = _BODY, caller: Any = caller_dep
    ) -> dict[str, Any]:
        return _run(season_match.mark_paid, _farmer(caller), offer_id, body.get("paid_on"))

    @r.get("/buyers/{account}/reliability")
    def buyer_record(account: str, caller: Any = caller_dep) -> dict[str, Any]:
        if caller.roles == {"buyer"} and account != account_of(caller):
            raise HTTPException(status_code=403, detail="only your own buyer record is available")
        return season_match.buyer_reliability(account)

    @r.get("/offers/{offer_id}/trip")
    def trip(offer_id: str, caller: Any = caller_dep) -> dict[str, Any]:
        return _run(haul.trip, _farmer(caller), offer_id)

    @r.post("/offers/{offer_id}/delivery")
    async def delivery(
        offer_id: str, body: dict[str, Any] = _BODY, caller: Any = caller_dep
    ) -> dict[str, Any]:
        buyer, _ = _buyer(caller)
        return _for_buyer(
            _run(
                haul.confirm_delivery,
                buyer,
                offer_id,
                body.get("received_kg"),
                body.get("rejected_kg", 0),
                body.get("reason"),
                body.get("arrived_kg"),
            )
        )

    @r.post("/offers/{offer_id}/rejected")
    def decide_rejected(
        offer_id: str, body: dict[str, Any] = _BODY, caller: Any = caller_dep
    ) -> dict[str, Any]:
        return _run(
            haul.decide_rejected, _farmer(caller), offer_id, body.get("decision"), body.get("note")
        )

    @r.post("/offers/{offer_id}/cancel")
    def cancel_offer(
        offer_id: str, body: dict[str, Any] = _BODY, caller: Any = caller_dep
    ) -> dict[str, Any]:
        actor = account_of(caller)
        saved = _run(market.cancel, actor, offer_id, body.get("reason"))
        return _for_buyer(saved) if actor == saved["buyer"] else saved

    @r.post("/offers/{offer_id}/freight-quote")
    def freight_quote(
        offer_id: str, body: dict[str, Any] = _BODY, caller: Any = caller_dep
    ) -> dict[str, Any]:
        buyer, _ = _buyer(caller)
        return _for_buyer(_run(haul.save_quote, buyer, offer_id, body))

    @r.get("/offers/{offer_id}/settlement")
    def offer_statement(offer_id: str, caller: Any = caller_dep) -> dict[str, Any]:
        return _run(settlement.statement, account_of(caller), offer_id)

    @r.post("/offers/{offer_id}/settlement")
    def record_settlement(
        offer_id: str, body: dict[str, Any] = _BODY, caller: Any = caller_dep
    ) -> dict[str, Any]:
        return _run(settlement.record, account_of(caller), offer_id, body)

    @r.post("/offers/{offer_id}/pickup", status_code=201)
    async def pickup(offer_id: str, caller: Any = caller_dep) -> dict[str, Any]:
        return haul.farmer_view(_run(haul.book_pickup, _farmer(caller), offer_id))

    @r.post("/producers", status_code=201)
    async def create_producer(
        body: dict[str, Any] = _BODY, caller: Any = caller_dep
    ) -> dict[str, Any]:
        if body.get("on_behalf") is True:
            return _run(producers.create, account_of(caller), caller.buyer_kind or "", body)
        return _run(producers.create, _farmer(caller), None, body)

    @r.get("/producers/plan")
    def plan(caller: Any = caller_dep) -> dict[str, Any]:
        return producers.plan_usage(account_of(caller))

    @r.get("/producers/mine")
    def my_producers(caller: Any = caller_dep) -> list[dict[str, Any]]:
        return producers.mine(account_of(caller))

    @r.patch("/producers/{producer_id}")
    async def update_producer(
        producer_id: str, body: dict[str, Any] = _BODY, caller: Any = caller_dep
    ) -> dict[str, Any]:
        return _run(producers.update, account_of(caller), producer_id, body)

    @r.post("/producers/{producer_id}/members")
    async def join_group(
        producer_id: str, body: dict[str, Any] = _BODY, caller: Any = caller_dep
    ) -> dict[str, Any]:
        return _run(producers.add_member, account_of(caller), producer_id, body)

    @r.post("/producers/{producer_id}/claim")
    async def claim(
        producer_id: str, body: dict[str, Any] = _BODY, caller: Any = reader_dep
    ) -> dict[str, Any]:
        account = account_of(caller) if caller is not None and caller.account else None
        code, pin = str(body.get("code") or ""), str(body.get("pin") or "")
        return _run(producers.claim, account, producer_id, code, pin)

    @r.post("/producers/{producer_id}/pin")
    async def check_pin(
        producer_id: str, body: dict[str, Any] = _BODY, caller: Any = caller_dep
    ) -> dict[str, Any]:
        return _run(
            producers.verify_pin, account_of(caller), producer_id, str(body.get("pin") or "")
        )

    @r.post("/producers/{producer_id}/revoke-manager")
    async def revoke(producer_id: str, caller: Any = caller_dep) -> dict[str, Any]:
        return _run(producers.revoke_manager, account_of(caller), producer_id)

    @r.get("/producers/{producer_id}/activity")
    def activity(producer_id: str, caller: Any = caller_dep) -> list[dict[str, Any]]:
        return _run(producers.activity, account_of(caller), producer_id)

    return r
