from collections.abc import Callable
from typing import Any

import pytest

from agriquill import haul, market, producers, reach, season_match, settlement

from .test_agriquill_market_api import BASE, BUYER, FARMER, FARMER_B, client
from .test_agriquill_market_api import isolated as signed_in  # noqa: F401
from .test_agriquill_producers import CONSENT, COOP, READY, body
from .test_agriquill_producers import FARMER as OWNER

PLACE = {"town": "Hmawbi", "lat": 17.1, "lon": 96.05}
CROP = {**PLACE, "produce": "tomato", "ready_on": READY}


@pytest.fixture(autouse=True)
def no_weather(signed_in: None, monkeypatch: pytest.MonkeyPatch) -> None:  # noqa: F811
    monkeypatch.setattr(haul, "_weather_day", lambda *a, **k: None)


def claimed() -> str:
    record = producers.create(COOP, "cooperative", body(consent=CONSENT))
    producers.claim(OWNER, record["id"], record["claim_code"], "1234")
    return str(record["id"])


def listed(pid: str | None, who: str = COOP, **extra: Any) -> dict[str, Any]:
    return market.post_listing(who, {**CROP, "qty_kg": 500, "producer_id": pid, **extra})


def ordered(**extra: Any) -> dict[str, Any]:
    demand = {**PLACE, "produce": "tomato", "qty_kg": 500, "needed_by": READY, **extra}
    return market.post_preorder("buyer", "processor", demand)


def chosen(pid: str) -> dict[str, Any]:
    lot, demand = listed(pid, ask_mmk_kg=900), ordered()
    row = market.apply(COOP, demand["id"], {"listing_id": lot["id"], "qty_kg": 500})
    return market.select("buyer", demand["id"], row["id"])


def pay(who: str, offer_id: str, ref: str) -> dict[str, Any]:
    return settlement.record(who, offer_id, {"reference": ref, "kind": "payment", "mmk": 1000})


AFTER_SALE: list[Callable[[str, dict[str, Any]], Any]] = [
    lambda who, row: haul.trip(who, row["id"]),
    lambda who, row: haul.book_pickup(who, row["id"]),
    lambda who, row: market.set_consent(who, row["listing_id"], {"share": False}),
    lambda who, row: market.cancel(who, row["id"], "rain damage"),
]
AFTER_DELIVERY: list[Callable[[str, dict[str, Any]], Any]] = [
    lambda who, row: settlement.statement(who, row["id"]),
    lambda who, row: pay(who, row["id"], "KBZ-1"),
    lambda who, row: haul.decide_rejected(who, row["id"], "written-off", "spoiled"),
    lambda who, row: season_match.mark_paid(who, row["id"]),
]


@pytest.mark.parametrize("delivered", [False, True])
def test_a_removed_cooperative_loses_the_sale_and_the_farmer_keeps_it(delivered: bool) -> None:
    pid = claimed()
    row = chosen(pid)
    if delivered:
        haul.confirm_delivery("buyer", row["id"], None, 20, "bruised", arrived_kg=500)
    producers.revoke_manager(OWNER, pid)
    for act in AFTER_DELIVERY if delivered else AFTER_SALE:
        with pytest.raises(PermissionError):
            act(COOP, row)
        act(OWNER, row)


def test_the_farmer_sees_and_offers_what_the_cooperative_listed() -> None:
    pid = claimed()
    lot, demand = listed(pid), ordered()
    producers.revoke_manager(OWNER, pid)
    wanted = {"listing_id": lot["id"], "qty_kg": 500}
    with pytest.raises(PermissionError):
        market.apply(COOP, demand["id"], wanted)
    row = market.apply(OWNER, demand["id"], wanted)
    assert [o["id"] for o in client.get(f"{BASE}/offers/mine", headers=FARMER).json()] == [
        row["id"]
    ]
    assert market.select("buyer", demand["id"], row["id"])["status"] == "selected"
    aimed = ordered(target_listing_ids=[lot["id"]])
    assert aimed["id"] in {p["id"] for p in market.list_preorders(farmer=OWNER)}
    assert aimed["id"] not in {p["id"] for p in market.list_preorders(farmer=COOP)}


def test_the_same_crop_listed_by_farmer_and_cooperative_is_one_lot() -> None:
    pid = claimed()
    first, second = listed(pid), listed(pid, OWNER)
    assert second["id"] == first["id"]
    assert [x["qty_kg"] for x in market.listings()] == [500]


def test_neither_the_owner_nor_the_manager_inspects_their_own_lot() -> None:
    lot = listed(claimed())
    seen = {"outcome": "accepted", "evidence": "slip 4", "inspected_on": "2026-01-02"}
    for who in (OWNER, COOP):
        with pytest.raises(PermissionError):
            market.record_inspection(who, lot["id"], seen)


def test_the_farmer_can_find_and_hide_a_shared_lot_after_reopening_the_app() -> None:
    lot = listed(claimed(), visible_to_buyers=True)
    url = f"{BASE}/listings/mine"
    [mine] = client.get(url, headers=FARMER).json()
    assert mine["id"] == lot["id"] and mine["shared"] is True
    assert client.get(url, headers=FARMER_B).json() == []
    assert client.get(url, headers=BUYER).status_code == 403
    client.post(f"{BASE}/listings/{lot['id']}/consent", json={"share": False}, headers=FARMER)
    assert client.get(url, headers=FARMER).json()[0]["shared"] is False


def test_the_buyer_pays_the_price_that_was_offered() -> None:
    lot, demand = listed(None, OWNER, ask_mmk_kg=900), ordered()
    row = market.apply(OWNER, demand["id"], {"listing_id": lot["id"], "qty_kg": 500})
    listed(None, OWNER, ask_mmk_kg=1500)
    assert market.select("buyer", demand["id"], row["id"])["agreed_mmk_kg"] == 900


def test_a_sold_crop_keeps_its_agreed_price_in_every_later_view() -> None:
    pid = claimed()
    row = chosen(pid)
    haul.confirm_delivery("buyer", row["id"], 500, 0)
    lot = market.listings()[0]
    market._STORE.update(
        market.LISTING, lot["id"], lambda old: {**old, "ask_mmk_kg": 1500}, market.URL
    )
    assert season_match.season_record(OWNER, pid)["avg_mmk_kg"] == 900
    from agriquill import market_api

    [seen] = market_api._candidates("buyer", row["preorder_id"])
    assert seen["landed_low"] < 1500


def test_a_reversed_reference_is_refused_instead_of_silently_ignored() -> None:
    row = chosen(claimed())
    haul.confirm_delivery("buyer", row["id"], 500, 0)
    pay("buyer", row["id"], "KBZ-1")
    undo = {"reference": "R-1", "kind": "reversal", "reverses": "KBZ-1", "note": "wrong"}
    settlement.record("buyer", row["id"], undo)
    for who in ("buyer", OWNER):
        with pytest.raises(market.AllocationConflict, match="reversed"):
            pay(who, row["id"], "KBZ-1")
    assert pay(OWNER, row["id"], "KBZ-1b")["received_mmk"] == 1000


def test_only_chosen_sales_the_buyer_cancelled_count_against_the_buyer() -> None:
    def deal(select: bool, who: str) -> None:
        lot, demand = listed(None, OWNER, qty_kg=100 + len(market.offers())), ordered()
        row = market.apply(OWNER, demand["id"], {"listing_id": lot["id"], "qty_kg": 100})
        if select:
            market.select("buyer", demand["id"], row["id"])
        market.cancel(who, row["id"], "changed plan")

    deal(False, OWNER)
    deal(True, OWNER)
    seen = season_match.buyer_reliability("buyer")
    assert (seen["orders"], seen["cancelled"]) == (1, 0)
    deal(True, "buyer")
    seen = season_match.buyer_reliability("buyer")
    assert (seen["orders"], seen["cancelled"]) == (2, 1)


def test_surplus_towns_leave_out_lots_shared_only_with_nearer_buyers() -> None:
    lot = listed(None, OWNER)
    market.set_consent(OWNER, lot["id"], {"share": True, "radius_km": 25})
    on = market._day(READY, "on")
    assert [r["town"] for r in reach.surplus("tomato", 17.1, 96.05, on)] == ["Hmawbi"]
    assert reach.surplus("tomato", 17.6, 96.05, on) == []
