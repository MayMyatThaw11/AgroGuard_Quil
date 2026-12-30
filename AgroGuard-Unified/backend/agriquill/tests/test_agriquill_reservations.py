import json
import sqlite3
from collections.abc import Iterator
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from pathlib import Path

import pytest

from agriquill import haul, market, market_signals, season_match, store, supply
from agriquill.config import get_settings

DAY = (date.today() + timedelta(days=20)).isoformat()
PLACE = {"town": "Hmawbi", "lat": 17.1, "lon": 96.05}


@pytest.fixture(autouse=True)
def isolated(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    settings = get_settings()
    store.close_all()
    monkeypatch.setattr(settings, "data_dir", str(tmp_path))
    monkeypatch.setattr(settings, "ledger_path", str(tmp_path / "ledger.jsonl"))
    monkeypatch.setattr(market.prices, "trend", lambda *a, **k: {})
    market.clear_cache()
    yield
    store.close_all()
    market.clear_cache()


def lot(kg: int = 5000, produce: str = "tomato", farmer: str = "farmer", **extra) -> dict:
    body = {**PLACE, "produce": produce, "qty_kg": kg, "ready_on": DAY, **extra}
    return market.post_listing(farmer, body)


def order(buyer: str = "buyer-a", kg: int = 4000, produce: str = "tomato", **extra) -> dict:
    body = {**PLACE, "produce": produce, "qty_kg": kg, "needed_by": DAY, **extra}
    return market.post_preorder(buyer, "processor", body)


def offer(listing: dict, demand: dict, kg: int = 4000, **extra) -> dict:
    body = {"listing_id": listing["id"], "qty_kg": kg, **extra}
    return market.apply(listing["farmer"], demand["id"], body)


def free(listing_id: str) -> int:
    return next(x["available_kg"] for x in market.listings() if x["id"] == listing_id)


def test_expired_hold_returns_the_stock_and_cannot_be_delivered(monkeypatch) -> None:
    stock, a, b = lot(), order(), order("buyer-b")
    first, second = offer(stock, a), offer(stock, b)
    held = market.select("buyer-a", a["id"], first["id"], hold_hours=1)
    assert free(stock["id"]) == 1000
    with pytest.raises(market.AllocationConflict):
        market.select("buyer-b", b["id"], second["id"])
    monkeypatch.setattr(market, "now_iso", lambda: "2099-01-01T00:00:00+00:00")
    assert held["hold_until"] < market.now_iso()
    assert free(stock["id"]) == 5000
    market.select("buyer-b", b["id"], second["id"])
    assert free(stock["id"]) == 1000
    with pytest.raises(haul.NotSelected):
        haul.confirm_delivery("buyer-a", first["id"], 4000, 0)
    with pytest.raises(market.AllocationConflict):
        market.select("buyer-a", a["id"], first["id"])


def test_a_repeated_request_id_returns_one_offer_and_refuses_changed_details() -> None:
    stock, demand = lot(), order()
    with ThreadPoolExecutor(max_workers=2) as pool:
        rows = list(pool.map(lambda _: offer(stock, demand, request_id="r-1"), range(2)))
    assert rows[0] == rows[1] and len(market.offers()) == 1
    with pytest.raises(market.AllocationConflict, match="request"):
        offer(stock, demand, 3000, request_id="r-1")


def test_selection_writes_one_stock_event_with_the_balance() -> None:
    stock, demand = lot(), order()
    row = offer(stock, demand)
    for _ in range(2):
        market.select("buyer-a", demand["id"], row["id"])
    [event] = market.stock_events(stock["id"])
    assert (event["kind"], event["kg"], event["available_after_kg"]) == ("selected", 4000, 1000)


def test_a_cancelled_sale_frees_the_stock_once_and_makes_the_lot_private() -> None:
    stock, demand = lot(visible_to_buyers=True), order()
    row = offer(stock, demand)
    market.select("buyer-a", demand["id"], row["id"])
    with pytest.raises(PermissionError):
        market.cancel("buyer-b", row["id"], "changed plan")
    with pytest.raises(ValueError, match="reason"):
        market.cancel("buyer-a", row["id"], " ")
    done = market.cancel("buyer-a", row["id"], "factory closed")
    assert market.cancel("buyer-a", row["id"], "factory closed") == done
    assert free(stock["id"]) == 5000
    assert market.buyer_listings() == []
    assert season_match.buyer_reliability("buyer-a")["cancelled"] == 1
    assert [e["kind"] for e in market.stock_events(stock["id"])] == ["selected", "cancelled"]


def test_nothing_is_shown_to_buyers_without_recorded_consent() -> None:
    stock = lot()
    assert market.buyer_listings() == [] and market.listings()[0]["id"] == stock["id"]
    with pytest.raises(PermissionError):
        market.set_consent("stranger", stock["id"], {"share": True})
    market.set_consent("farmer", stock["id"], {"share": True, "radius_km": 30, "days": 7})
    [shown] = market.buyer_listings()
    assert (shown["consent"]["by"], shown["consent"]["version"]) == ("farmer", 1)
    assert supply.supply("tomato", 17.1, 96.05)["groups"]
    assert supply.supply("tomato", 17.5, 96.05, radius_km=100)["groups"] == []
    market.set_consent("farmer", stock["id"], {"share": False})
    assert market.buyer_listings() == []
    log = market.listings()[0]["consent_log"]
    assert [(e["version"], e["share"]) for e in log] == [(1, True), (2, False)]


def test_consent_expires(monkeypatch) -> None:
    stock = lot()
    market.set_consent("farmer", stock["id"], {"share": True, "days": 1})
    monkeypatch.setattr(market, "now_iso", lambda: "2099-01-01T00:00:00+00:00")
    assert market.buyer_listings() == []


def test_paddy_and_milled_rice_never_match() -> None:
    paddy, milled = lot(produce="rice", form="paddy"), order(produce="rice", form="milled")
    with pytest.raises(ValueError, match="paddy"):
        offer(paddy, milled)
    unknown = lot(produce="rice", farmer="other")
    with pytest.raises(ValueError, match="form"):
        offer(unknown, milled)
    assert market.offers() == []
    fine = order(produce="rice", form="paddy")
    assert offer(paddy, fine)["status"] == "candidate"
    with pytest.raises(ValueError, match="form"):
        order(produce="rice", form="brown")


def test_two_forms_of_rice_are_two_lots() -> None:
    assert lot(produce="rice", form="paddy")["id"] != lot(produce="rice", form="milled")["id"]


def test_unmet_or_missing_evidence_blocks_selection_until_an_inspection_passes() -> None:
    stock = lot(produce="rice", form="paddy")
    demand = order(produce="rice", form="paddy", spec={"grade": "A", "max_moisture_pct": 14})
    row = offer(stock, demand)
    checks = market.spec_check(demand, market.listings()[0])
    assert {c["criterion"]: c["result"] for c in checks} == {
        "form": "pass",
        "grade": "unknown",
        "moisture": "unknown",
    }
    with pytest.raises(market.AllocationConflict, match="grade"):
        market.select("buyer-a", demand["id"], row["id"])
    good = {
        "outcome": "accepted",
        "grade": "A",
        "moisture_pct": 13.5,
        "inspected_on": date.today().isoformat(),
        "valid_days": 10,
        "evidence": "slip 12",
    }
    with pytest.raises(PermissionError):
        market.record_inspection("farmer", stock["id"], good)
    market.record_inspection("inspector", stock["id"], {**good, "outcome": "rejected"})
    with pytest.raises(market.AllocationConflict, match="grade"):
        market.select("buyer-a", demand["id"], row["id"])
    market.record_inspection("inspector", stock["id"], {**good, "moisture_pct": 15})
    with pytest.raises(market.AllocationConflict, match="moisture"):
        market.select("buyer-a", demand["id"], row["id"])
    market.record_inspection("inspector", stock["id"], good)
    assert market.select("buyer-a", demand["id"], row["id"])["status"] == "selected"
    assert len(market.listings()[0]["inspection_log"]) == 3


def test_a_leaf_alert_asks_for_an_inspection_and_sets_no_grade() -> None:
    out = market_signals.grade_route("high")
    assert out["inspection_needed"] is True and "grade" not in out


def test_an_old_store_opens_with_every_row_and_keeps_its_commitments(tmp_path: Path) -> None:
    store.close_all()
    path = tmp_path / "contracts.sqlite"
    path.unlink(missing_ok=True)
    listing = {
        **PLACE,
        "id": "lst-old",
        "farmer": "farmer",
        "producer_id": None,
        "produce": "tomato",
        "qty_kg": 5000,
        "counted_kg": 5000,
        "ready_on": DAY,
        "visible_to_buyers": True,
        "outcome": None,
        "demo": False,
        "created_at": "2026-01-01T00:00:00+00:00",
    }
    old_offers = [
        {
            "id": f"off-{n}",
            "listing_id": "lst-old",
            "preorder_id": f"pre-{n}",
            "farmer": "farmer",
            "buyer": f"b{n}",
            "qty_kg": 4000,
            "status": "selected",
            "created_at": "2026-01-02T00:00:00+00:00",
        }
        for n in range(2)
    ]
    with sqlite3.connect(path) as conn:
        conn.execute(store.SCHEMA)
        for source, rows in (("listing", [listing]), ("offer", old_offers)):
            for row in rows:
                conn.execute(
                    "INSERT INTO records VALUES (?,?,0,NULL,'x','x',?)",
                    (source, row["id"], json.dumps(row)),
                )
    conn.close()
    [seen] = market.listings()
    assert seen["needs_reconciliation"] and seen["committed_kg"] == 8000
    assert market.offers() == old_offers
    assert market.buyer_listings() == []
    [issue] = market.reconciliation()
    assert (issue["listing_id"], issue["over_kg"], len(issue["offers"])) == ("lst-old", 3000, 2)


def test_an_expired_inspection_stops_the_sale_and_keeps_the_listing(monkeypatch) -> None:
    stock = lot(produce="rice", form="paddy")
    demand = order(produce="rice", form="paddy", spec={"grade": "A"})
    row = offer(stock, demand)
    slip = {
        "outcome": "accepted",
        "grade": "A",
        "inspected_on": date.today().isoformat(),
        "valid_days": 10,
        "evidence": "slip 12",
    }
    market.record_inspection("inspector", stock["id"], slip)
    assert market.candidate_snapshot("buyer-a", demand["id"])[1][0][0]["selectable"]
    monkeypatch.setattr(market, "now_iso", lambda: f"{DAY}T00:00:00+00:00")
    assert not market.candidate_snapshot("buyer-a", demand["id"])[1][0][0]["selectable"]
    with pytest.raises(market.AllocationConflict, match="grade"):
        market.select("buyer-a", demand["id"], row["id"])
    [kept] = market.listings()
    assert (kept["id"], kept["available_kg"]) == (stock["id"], 5000)
    assert kept["inspection"]["evidence"] == "slip 12"


@pytest.mark.parametrize("ending", ["cancelled", "expired"])
def test_a_sale_ending_while_two_buyers_choose_never_oversells(monkeypatch, ending: str) -> None:
    stock, orders = lot(), [order(f"buyer-{x}") for x in "abc"]
    rows = [offer(stock, o) for o in orders]
    market.select("buyer-a", orders[0]["id"], rows[0]["id"], hold_hours=1)
    if ending == "expired":
        monkeypatch.setattr(market, "now_iso", lambda: "2099-01-01T00:00:00+00:00")

    def act(i: int) -> str:
        try:
            if i == 0:
                return str(market.cancel("buyer-a", rows[0]["id"], "factory closed")["status"])
            return str(market.select(f"buyer-{'abc'[i]}", orders[i]["id"], rows[i]["id"])["status"])
        except (market.AllocationConflict, ValueError):
            return "refused"

    with ThreadPoolExecutor(max_workers=3) as pool:
        done = list(pool.map(act, range(3)))
    chosen = done[1:].count("selected")
    assert chosen <= 1
    if ending == "expired":
        assert chosen == 1
    assert free(stock["id"]) == 5000 - 4000 * chosen
