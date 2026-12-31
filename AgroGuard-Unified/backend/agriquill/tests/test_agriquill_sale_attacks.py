from concurrent.futures import ThreadPoolExecutor
from typing import Any

import pytest
from pydantic import SecretStr

from agriquill import cropvalue, haul, live, lots, market, producers, season_match, settlement
from agriquill.config import get_settings
from agriquill.ledger import get_ledger

from .test_agriquill_lots import CONTRACT, READING
from .test_agriquill_market_api import BASE, BUYER, FARMER, client
from .test_agriquill_market_api import isolated as signed_in  # noqa: F401
from .test_agriquill_producers import FARMER as OWNER
from .test_agriquill_producers import READY
from .test_agriquill_seller_rights import COOP, PLACE, chosen, claimed, listed, ordered, pay


@pytest.fixture(autouse=True)
def no_weather(signed_in: None, monkeypatch: pytest.MonkeyPatch) -> None:  # noqa: F811
    monkeypatch.setattr(haul, "_weather_day", lambda *a, **k: None)


def bid(who: str, lot: dict[str, Any], demand: dict[str, Any], kg: int = 500) -> dict[str, Any]:
    return market.apply(who, demand["id"], {"listing_id": lot["id"], "qty_kg": kg})


@pytest.mark.parametrize("price", [-900, 0, True, 10.5, 10**13, "ten", [900], float("inf")])
def test_a_price_that_is_not_whole_kyat_is_refused(price: Any) -> None:
    with pytest.raises(ValueError, match="mmk"):
        listed(None, OWNER, ask_mmk_kg=price)
    with pytest.raises(ValueError, match="mmk"):
        ordered(price_offer_mmk_kg=price)
    season = {
        **PLACE,
        "produce": "tomato",
        "total_kg": 100,
        "delivery_months": [3],
        "price": {"kind": "fixed", "mmk_kg": price},
    }
    with pytest.raises(ValueError, match="mmk"):
        season_match.post_order("buyer", "processor", season)
    assert market.listings() == [] == market.preorders()


def test_a_buyer_whose_hold_ran_out_cannot_hide_the_lot_from_others(monkeypatch) -> None:
    lot = listed(None, OWNER, visible_to_buyers=True)
    demand = ordered()
    row = bid(OWNER, lot, demand)
    market.select("buyer", demand["id"], row["id"], hold_hours=1)
    real = market.now_iso
    monkeypatch.setattr(market, "now_iso", lambda: market_later(real()))
    market.cancel("buyer", row["id"], "too late")
    assert [x["id"] for x in market.buyer_listings()] == [lot["id"]]


def market_later(stamp: str) -> str:
    from datetime import datetime, timedelta

    return (datetime.fromisoformat(stamp) + timedelta(hours=2)).isoformat(timespec="seconds")


def test_a_lot_shared_within_a_radius_stays_out_of_every_buyers_town_totals() -> None:
    lot = listed(None, OWNER)
    market.set_consent(OWNER, lot["id"], {"share": True, "radius_km": 25})
    assert market.towns_balance("tomato", READY, buyer_view=True) == []
    assert market.outlook("Hmawbi", "tomato", READY, buyer_view=True)["supply_kg"] == 0
    market.set_consent(OWNER, lot["id"], {"share": True})
    assert market.outlook("Hmawbi", "tomato", READY, buyer_view=True)["supply_kg"] == 500


def test_an_open_offer_from_a_removed_cooperative_no_longer_binds_the_farmer() -> None:
    pid = claimed()
    lot, demand = listed(pid, ask_mmk_kg=10), ordered()
    row = bid(COOP, lot, demand)
    producers.revoke_manager(OWNER, pid)
    [(seen, _)] = market.candidate_snapshot("buyer", demand["id"])[1]
    assert seen["selectable"] is False
    with pytest.raises(market.AllocationConflict, match="no longer"):
        market.select("buyer", demand["id"], row["id"])
    fresh = bid(OWNER, lot, demand)
    assert market.select("buyer", demand["id"], fresh["id"])["status"] == "selected"


def test_a_cooperative_removed_while_it_publishes_creates_nothing(monkeypatch) -> None:
    pid = claimed()
    real = market._listing_record

    def slow(*args: Any) -> dict[str, Any]:
        record = real(*args)
        producers.revoke_manager(OWNER, pid)
        return record

    monkeypatch.setattr(market, "_listing_record", slow)
    with pytest.raises(PermissionError):
        listed(pid)
    assert market.listings() == []


def test_one_payment_typed_two_ways_is_counted_once() -> None:
    row = chosen(claimed())
    haul.confirm_delivery("buyer", row["id"], 500, 0)
    pay("buyer", row["id"], "KBZ-1")
    pay(OWNER, row["id"], "kbz-1")
    out = pay(OWNER, row["id"], " KBZ - 1 ")
    assert (out["received_mmk"], out["reported_mmk"], len(out["entries"])) == (1000, 0, 1)
    undo = {"reference": "R-1", "kind": "reversal", "reverses": "Kbz-1", "note": "wrong"}
    assert settlement.record(OWNER, row["id"], undo)["received_mmk"] == 0
    with pytest.raises(market.AllocationConflict, match="reversed"):
        pay(OWNER, row["id"], "KBZ-1")


def test_booking_a_pickup_twice_keeps_one_booking() -> None:
    row = chosen(claimed())
    with ThreadPoolExecutor(max_workers=2) as pool:
        booked = list(pool.map(lambda _: haul.book_pickup(OWNER, row["id"]), range(2)))
    assert booked[0] == booked[1] == haul.pickup_for(row["id"])


def test_a_pickup_cannot_be_booked_for_a_sale_cancelled_meanwhile(monkeypatch) -> None:
    row = chosen(claimed())
    real = haul.route_km

    def slow(offer: dict[str, Any]) -> float:
        market.cancel("buyer", row["id"], "factory closed")
        return real(offer)

    monkeypatch.setattr(haul, "route_km", slow)
    with pytest.raises(haul.NotSelected):
        haul.book_pickup(OWNER, row["id"])
    assert haul.pickup_for(row["id"]) is None


def test_a_form_opened_before_another_device_saved_is_held_for_review() -> None:
    first = listed(None, OWNER, seen_revision=0, ask_mmk_kg=900)
    assert first["revision"] == 1
    assert listed(None, OWNER, seen_revision=0, ask_mmk_kg=900) == first
    with pytest.raises(market.AllocationConflict, match="another device"):
        listed(None, OWNER, seen_revision=0, qty_kg=300)
    second = listed(None, OWNER, seen_revision=1, qty_kg=400, ask_mmk_kg=900)
    assert second["revision"] == 2
    with pytest.raises(market.AllocationConflict, match="another device"):
        listed(None, OWNER, seen_revision=1, ask_mmk_kg=100)
    [kept] = market.listings()
    assert (kept["qty_kg"], kept["ask_mmk_kg"], kept["revision"]) == (400, 900, 2)
    assert market.my_listings(OWNER)[0]["revision"] == 2


@pytest.fixture
def lot_farm(monkeypatch: pytest.MonkeyPatch) -> str:
    monkeypatch.setattr(cropvalue, "_yield", lambda *a: {"t_ha": None, "reason": "test"})
    live.register("farm_l", CONTRACT, "Ann")
    harvest = {"id": "L1", "parcels": ["other"], "harvested_on": "2026-11-20", "mass_kg": 1000.0}
    lots.record("farm_l", harvest, "Ann")
    lots.add_moisture("farm_l", "L1", READING, "Ann")
    return "farm_l"


def from_lot(farm: str, **extra: Any) -> dict[str, Any]:
    named = {"farm_id": farm, "lot_id": "L1"}
    return listed(None, OWNER, **{"produce": "rice", "form": "paddy", "lot": named, **extra})


def test_a_rice_lot_cannot_be_sold_as_another_crop_or_as_milled(lot_farm: str) -> None:
    with pytest.raises(ValueError, match="rice"):
        from_lot(lot_farm, produce="tomato", form=None)
    with pytest.raises(ValueError, match="mill"):
        from_lot(lot_farm, form="milled")
    live.update_contract(
        lot_farm, lambda text, _: text.replace('crop: "rice"', 'crop: "maize"'), "Ann"
    )
    assert from_lot(lot_farm)["qty_kg"] == 500


def test_a_lot_cannot_be_sold_under_another_farms_profile(lot_farm: str) -> None:
    pid = claimed()
    producers._change(pid, lambda row: {**row, "contract_id": "farm_z"})
    with pytest.raises(ValueError, match="another farm"):
        from_lot(lot_farm, producer_id=pid)
    producers._change(pid, lambda row: {**row, "contract_id": lot_farm})
    assert from_lot(lot_farm, producer_id=pid)["producer_id"] == pid


def test_repeated_splits_never_add_weight(lot_farm: str) -> None:
    body = {"parents": [{"lot": "L1", "kg": 1}], "children": [{"id": "A", "mass_kg": 1.4}]}
    with pytest.raises(ValueError, match="add up"):
        lots.derive(lot_farm, body, "Ann")
    thirds = [{"id": x, "mass_kg": 333.3} for x in "BCD"]
    whole = {"parents": [{"lot": "L1", "kg": 1000}], "children": thirds}
    lots.derive(lot_farm, whole, "Ann")


def test_a_lot_split_on_another_device_stops_the_stale_sale_without_a_trace(lot_farm: str) -> None:
    split = {"parents": [{"lot": "L1", "kg": 700}], "children": [{"id": "A", "mass_kg": 700}]}
    lots.derive(lot_farm, split, "Ann")
    before = lots.get(lot_farm, "L1")
    with pytest.raises(market.AllocationConflict, match="left"):
        from_lot(lot_farm, qty_kg=1000)
    assert market.listings() == [] and lots.get(lot_farm, "L1") == before


def test_two_devices_cannot_list_one_lot_twice(lot_farm: str) -> None:
    def post(day: str) -> str:
        try:
            return str(from_lot(lot_farm, qty_kg=700, ready_on=day)["id"])
        except market.AllocationConflict:
            return "refused"

    with ThreadPoolExecutor(max_workers=2) as pool:
        done = list(pool.map(post, ["2026-11-25", "2026-11-26"]))
    assert done.count("refused") == 1 and len(market.listings()) == 1


@pytest.mark.parametrize("change", ["owner", "lot"])
def test_a_sale_opened_before_the_owner_or_lot_changed_creates_nothing(
    lot_farm: str, monkeypatch, change: str
) -> None:
    settings = get_settings()
    monkeypatch.setattr(settings, "users", SecretStr("Ann:code-a:crew,manager:farm_l"))
    ann = {"X-AgriQuill-Write-Token": "code-a"}
    pid = producers.create("code:Ann", None, {**BODY, "contract_id": lot_farm})["id"]
    sale = {
        **PLACE,
        "produce": "rice",
        "form": "paddy",
        "qty_kg": 1000,
        "ready_on": READY,
        "producer_id": pid,
        "lot": {"farm_id": lot_farm, "lot_id": "L1"},
    }
    if change == "owner":
        producers._change(pid, lambda row: {**row, "owner": "code:Ben"})
    else:
        split = {"parents": [{"lot": "L1", "kg": 1}], "children": [{"id": "A", "mass_kg": 1}]}
        lots.derive(lot_farm, split, "Ann")
    reply = client.post(f"{BASE}/listings", json=sale, headers=ann)
    assert reply.status_code == (403 if change == "owner" else 409)
    assert market.listings() == [] and not lots.get(lot_farm, "L1").get("listed")
    kinds = [e["kind"] for e in get_ledger(settings.ledger_path).entries()]
    assert "listing_posted" not in kinds


def test_a_card_phone_sells_only_from_its_own_profile(lot_farm: str) -> None:
    record = producers.create(COOP, "cooperative", BODY)
    out = producers.claim(None, record["id"], record["claim_code"], "1234")
    phone = {"X-AgriQuill-Producer-Token": out["device_token"]}
    sale = {**PLACE, "produce": "rice", "form": "paddy", "qty_kg": 100, "ready_on": READY}
    named = {**sale, "lot": {"farm_id": lot_farm, "lot_id": "L1"}}
    url = f"{BASE}/listings"
    assert client.post(url, json=named, headers=phone).status_code == 403
    refused = client.post(url, json=sale, headers=phone)
    assert refused.status_code == 422 and "farm profile" in refused.json()["detail"]
    assert market.listings() == []
    ok = client.post(url, json={**sale, "producer_id": record["id"]}, headers=phone)
    assert ok.status_code == 201


BODY = {
    "kind": "household",
    "name": "Daw Mya",
    "lat": 17.5,
    "lon": 96.4,
    "township": "Hmawbi",
    "crops": [{"produce": "rice", "area_ha": 1, "harvest_month": 11}],
    "consent": {"by": "U Tun", "read_aloud": True, "text_version": "v1"},
}


def test_a_buyer_never_receives_the_sellers_account() -> None:
    farm = producers.create(OWNER, None, {**BODY, "consent": None})
    sale = {**PLACE, "produce": "rice", "form": "paddy", "qty_kg": 500}
    lot = client.post(
        f"{BASE}/listings",
        json={**sale, "ready_on": READY, "producer_id": farm["id"]},
        headers=FARMER,
    ).json()
    order = client.post(
        f"{BASE}/preorders", json={**sale, "needed_by": READY}, headers=BUYER
    ).json()
    offer = f"{BASE}/preorders/{order['id']}/offers"
    row = client.post(offer, json={"listing_id": lot["id"], "qty_kg": 500}, headers=FARMER).json()
    replies = [
        client.get(offer, headers=BUYER).json()[0],
        client.post(f"{offer}/{row['id']}/select", json={}, headers=BUYER).json(),
        client.post(
            f"{BASE}/offers/{row['id']}/delivery", json={"arrived_kg": 500}, headers=BUYER
        ).json(),
    ]
    for reply in replies:
        assert reply.get("id") == row["id"], reply
        assert not {"farmer", "offered_by"} & set(reply)
