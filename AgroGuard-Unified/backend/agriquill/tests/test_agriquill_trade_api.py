import pytest

from agriquill import haul, live, lots, producers

from .test_agriquill_lots import CONTRACT, READING
from .test_agriquill_market_api import (  # noqa: F401
    BASE,
    BUYER,
    FARMER,
    FARMER_B,
    READY,
    client,
    isolated,
    offer_flow,
)


@pytest.fixture(autouse=True)
def no_weather(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(haul, "_weather_day", lambda *a, **k: None)


def call(path: str, body: dict, who=FARMER):
    return client.post(f"{BASE}{path}", json=body, headers=who)


def test_receipt_decision_and_payments_agree_for_both_accounts() -> None:
    _, order, offer = offer_flow()
    oid = offer["id"]
    assert call(f"/preorders/{order['id']}/offers/{oid}/select", {}, BUYER).status_code == 200
    receipt = {"arrived_kg": 400, "rejected_kg": 20, "reason": "bruised"}
    first = call(f"/offers/{oid}/delivery", receipt, BUYER)
    assert first.json()["accepted_kg"] == 380
    assert call(f"/offers/{oid}/delivery", receipt, BUYER).json() == first.json()
    decision = {"decision": "return-to-stock", "note": "resorted"}
    assert call(f"/offers/{oid}/rejected", decision, FARMER_B).status_code == 403
    assert call(f"/offers/{oid}/rejected", decision).json()["returned_kg"] == 20
    entry = {"kind": "payment", "reference": "K-1", "mmk": 1000}
    assert call(f"/offers/{oid}/settlement", entry, FARMER_B).status_code == 403
    mine = call(f"/offers/{oid}/settlement", entry).json()
    [seen] = client.get(f"{BASE}/preorders/{order['id']}/offers", headers=BUYER).json()
    [row] = client.get(f"{BASE}/offers/mine", headers=FARMER).json()
    assert mine == seen["settlement"] == row["settlement"]
    assert mine["received_mmk"] == 1000 and mine["outstanding_mmk"] is None


def test_a_listing_uses_the_farm_profile_point_not_the_posted_one() -> None:
    crops = [{"produce": "rice", "area_ha": 1, "harvest_month": 11}]
    body = {"kind": "individual", "name": "Aung", "lat": 17.1, "lon": 96.05, "crops": crops}
    farm = producers.create("ag:1", None, {**body, "township": "Hmawbi"})
    listing = {
        "producer_id": farm["id"],
        "produce": "rice",
        "form": "paddy",
        "qty_kg": 500,
        "ready_on": READY,
        "town": "Hmawbi",
        "lat": 20.0,
        "lon": 97.0,
    }
    made = call("/listings", listing).json()
    assert (made["lat"], made["lon"], made["visible_to_buyers"]) == (17.1, 96.05, False)
    assert call("/listings", {**listing, "produce": "tomato", "form": None}).status_code == 422
    assert call("/listings", listing, FARMER_B).status_code == 403
    shared = call(f"/listings/{made['id']}/consent", {"share": True, "radius_km": 25})
    assert shared.json()["consent"]["radius_km"] == 25
    producers._change(farm["id"], lambda row: {**row, "owner": "ag:9"})
    assert call(f"/listings/{made['id']}/consent", {"share": True}).status_code == 403
    assert call("/listings", listing).status_code == 403


def test_lot_moves_need_the_farm_owner() -> None:
    live.register("farm_l", CONTRACT, "Ann")
    lots.record(
        "farm_l",
        {"id": "L1", "parcels": ["other"], "harvested_on": "2026-11-20", "mass_kg": 100.0},
        "Ann",
    )
    lots.add_moisture("farm_l", "L1", READING, "Ann")
    body = {
        "farm_id": "farm_l",
        "parents": [{"lot": "L1", "kg": 100}],
        "children": [{"id": "A", "mass_kg": 60}, {"id": "B", "mass_kg": 40}],
        "request_id": "x",
    }
    assert call("/lots/derive", body, BUYER).status_code == 403
    assert call("/lots/derive", body).status_code == 403
    assert lots.farm_lots_raw("farm_l")[0]["balance"]["free_kg"] == 100
