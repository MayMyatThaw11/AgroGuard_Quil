from datetime import date

import pytest

from agriquill import haul, market, market_api, season_match, settlement, supply

from .test_agriquill_reservations import DAY, free, isolated, lot, offer, order  # noqa: F401


@pytest.fixture(autouse=True)
def no_weather(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(haul, "_weather_day", lambda *a, **k: None)


def sold(kg: int = 5000, price: int | None = 1000) -> tuple[dict, dict]:
    stock = lot(kg, **({"ask_mmk_kg": price} if price else {}))
    demand = order(kg=kg)
    row = offer(stock, demand, kg)
    return stock, market.select("buyer-a", demand["id"], row["id"])


def receive(row: dict, arrived: int = 5000, bad: int = 250, reason: str | None = "wet bags"):
    return haul.confirm_delivery("buyer-a", row["id"], None, bad, reason, arrived_kg=arrived)


def test_receipt_shows_4750_accepted_with_a_reason_and_a_duplicate_changes_nothing() -> None:
    stock, row = sold()
    with pytest.raises(ValueError, match="reason"):
        receive(row, reason=None)
    done = receive(row)
    assert (done["arrived_kg"], done["rejected_kg"], done["accepted_kg"]) == (5000, 250, 4750)
    assert done["reason"] == "wet bags" and done["disputed_kg"] == 250
    events = market.stock_events(stock["id"])
    assert receive(row) == done
    assert market.stock_events(stock["id"]) == events
    with pytest.raises(market.AllocationConflict):
        receive(row, bad=100)
    assert free(stock["id"]) == 0


def test_rejected_goods_stay_unavailable_until_the_farmer_decides() -> None:
    stock, row = sold()
    with pytest.raises(haul.NotSelected):
        haul.decide_rejected("farmer", row["id"], "return-to-stock", "dried again")
    receive(row)
    assert free(stock["id"]) == 0
    with pytest.raises(PermissionError):
        haul.decide_rejected("buyer-a", row["id"], "return-to-stock", "dried again")
    for _ in range(2):
        haul.decide_rejected("farmer", row["id"], "return-to-stock", "dried again")
    assert free(stock["id"]) == 250
    with pytest.raises(market.AllocationConflict):
        haul.decide_rejected("farmer", row["id"], "written-off", "spoiled")


def test_goods_that_never_arrived_are_not_released() -> None:
    stock, row = sold()
    done = receive(row, arrived=4900)
    assert (done["accepted_kg"], done["short_kg"]) == (4650, 100)
    haul.decide_rejected("farmer", row["id"], "return-to-stock", "sorted")
    assert free(stock["id"]) == 250


def pay(who: str, offer_id: str, ref: str, kind: str = "payment", mmk: int | None = None, **more):
    return settlement.record(who, offer_id, {"reference": ref, "kind": kind, "mmk": mmk, **more})


def test_both_sides_see_one_outstanding_amount_through_every_entry() -> None:
    _, row = sold()
    oid = row["id"]
    with pytest.raises(ValueError, match="receipt"):
        pay("farmer", oid, "early", mmk=1)
    receive(row)
    due = 4_750_000

    def left() -> int:
        sides = [settlement.statement(who, oid)["outstanding_mmk"] for who in ("farmer", "buyer-a")]
        assert sides[0] == sides[1]
        return sides[0]

    assert left() == due
    pay("buyer-a", oid, "KBZ-1", mmk=2_000_000)
    assert left() == due
    assert settlement.statement("farmer", oid)["reported_mmk"] == 2_000_000
    pay("farmer", oid, "KBZ-1", mmk=2_000_000)
    pay("farmer", oid, "KBZ-1", mmk=2_000_000)
    assert left() == due - 2_000_000
    with pytest.raises(market.AllocationConflict):
        pay("farmer", oid, "KBZ-1", mmk=2_500_000)
    pay("farmer", oid, "CR-1", "credit", 50_000, note="late pickup")
    assert left() == due - 2_050_000
    pay("farmer", oid, "REV-1", "reversal", reverses="KBZ-1", note="typed twice")
    pay("farmer", oid, "REV-1", "reversal", reverses="KBZ-1", note="typed twice")
    assert left() == due - 50_000
    with pytest.raises(market.AllocationConflict):
        pay("farmer", oid, "REV-2", "reversal", reverses="KBZ-1", note="again")
    pay("farmer", oid, "KBZ-2", mmk=due - 50_000)
    final = settlement.statement("buyer-a", oid)
    assert final["outstanding_mmk"] == 0 and final["funds_verified"] is True
    assert len(final["entries"]) == 4


def test_a_paid_marker_alone_never_verifies_funds() -> None:
    _, row = sold()
    receive(row)
    season_match.mark_paid("farmer", row["id"], date.today().isoformat())
    out = settlement.statement("buyer-a", row["id"])
    assert out["paid_marker"] and not out["funds_verified"]
    assert out["outstanding_mmk"] == 4_750_000
    with pytest.raises(PermissionError):
        settlement.statement("buyer-b", row["id"])


def test_no_agreed_price_leaves_the_amount_unknown_with_a_reason() -> None:
    _, row = sold(price=None)
    receive(row)
    out = settlement.statement("farmer", row["id"])
    assert out["outstanding_mmk"] is None and "price" in out["reason"]
    assert out["funds_verified"] is False


def test_the_buyer_cannot_credit_or_reverse_a_confirmed_receipt() -> None:
    _, row = sold()
    receive(row)
    pay("farmer", row["id"], "A", mmk=10)
    with pytest.raises(PermissionError):
        pay("buyer-a", row["id"], "C", "credit", 10, note="x")
    with pytest.raises(PermissionError):
        pay("buyer-a", row["id"], "R", "reversal", reverses="A", note="x")


def test_range_crossing_the_ceiling_is_a_possible_overrun(monkeypatch) -> None:
    assert supply.cost_risk(1035, 1056, 1035) == "possible-overrun"
    assert supply.cost_risk(1000, 1035, 1035) == "within"
    assert supply.cost_risk(1036, 1056, 1035) == "over"
    assert supply.cost_risk(None, None, 1035) is None
    monkeypatch.setattr(
        haul, "estimate_km", lambda *a, **k: [{"low_per_kg": 35, "high_per_kg": 56}]
    )
    lot(produce="rice", form="paddy", ask_mmk_kg=1000, visible_to_buyers=True)
    out = supply.supply("rice", 17.1, 96.05, kg=5000, budget_mmk_kg=1035, form="paddy")
    [row] = out["groups"][0]["listings"]
    assert (row["landed_low"], row["landed_high"]) == (1035, 1056)
    assert (row["band"], row["cost_risk"]) == ("within", "possible-overrun")
    assert (row["overrun_mmk"], row["freight_status"]) == (105_000, "estimated")
    assert supply.supply("rice", 17.1, 96.05, form="milled")["groups"] == []


def test_landed_cost_names_its_basis_and_withholds_zero_accepted() -> None:
    today = date(2027, 1, 10)
    quote = {"mmk": 175_000, "valid_until": "2027-01-09"}
    base = {"price_mmk_kg": 1000, "bought_kg": 5000, "freight_mmk": (175_000, 280_000)}
    assert haul.landed_cost(**base, accepted_kg=5000, today=today) == {
        "low": 1035.0,
        "high": 1056.0,
        "freight_status": "estimated",
        "reason": None,
    }
    stale = haul.landed_cost(**base, accepted_kg=5000, quote=quote, today=today)
    assert (stale["freight_status"], stale["high"]) == ("quote-expired", 1056.0)
    fresh = haul.landed_cost(**base, accepted_kg=4750, quote=quote, today=date(2027, 1, 9))
    assert (fresh["low"], fresh["high"], fresh["freight_status"]) == (1089.47, 1089.47, "quoted")
    none = haul.landed_cost(**base, accepted_kg=0, quote=quote, today=today)
    assert none["low"] is None and "accepted" in none["reason"]
    missing = haul.landed_cost(1000, 5000, 5000, None, today=today)
    assert missing["low"] is None and missing["freight_status"] == "missing"


def test_a_rejection_and_a_new_freight_price_each_change_the_buyer_cost_once(monkeypatch) -> None:
    monkeypatch.setattr(
        haul,
        "estimate",
        lambda *a, **k: [
            {"low_mmk": 175_000, "high_mmk": 280_000, "low_per_kg": 35, "high_per_kg": 56}
        ],
    )
    stock, row = sold()
    demand = market.get_preorder(row["preorder_id"])

    def cost() -> dict:
        now = next(o for o in market.offers() if o["id"] == row["id"])
        return market_api._transport(stock, demand, now, 0)["landed"]

    assert (cost()["low"], cost()["high"]) == (1035.0, 1056.0)
    receive(row)
    assert (cost()["low"], cost()["high"]) == (1036.84, 1058.95)
    assert settlement.statement("buyer-a", row["id"])["outstanding_mmk"] == 4_750_000
    for _ in range(2):
        body = {"mmk": 190_000, "haulier": "Ko Tun", "valid_until": DAY}
        haul.save_quote("buyer-a", row["id"], body)
    assert (cost()["low"], cost()["high"], cost()["freight_status"]) == (1040.0, 1040.0, "quoted")
