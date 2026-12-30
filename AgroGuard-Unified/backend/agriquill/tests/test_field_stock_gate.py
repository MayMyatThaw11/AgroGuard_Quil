from concurrent.futures import ThreadPoolExecutor
from multiprocessing import get_context
from pathlib import Path
from threading import Barrier

import pytest

from agriquill import haul, market, store, supply
from agriquill.config import get_settings


@pytest.fixture(autouse=True)
def isolated(tmp_path: Path, monkeypatch):
    settings = get_settings()
    store.close_all()
    monkeypatch.setattr(settings, "data_dir", str(tmp_path))
    monkeypatch.setattr(settings, "ledger_path", str(tmp_path / "ledger.jsonl"))
    market.clear_cache()
    monkeypatch.setattr(supply.prices, "trend", lambda *args: {})
    yield
    store.close_all()
    market.clear_cache()


def test_upgrade_preserves_orders_when_switching_record_sources():
    with market._STORE.transaction() as tx:
        for source in ("offer", "season_order", "season_reserve"):
            tx.put(source, "one", {"id": source}, market.URL)
        tx.conn.execute(
            "CREATE INDEX offer_order ON records(source,json_extract(payload,'$.preorder_id')) "
            "WHERE source='offer'"
        )
    store.close_all()
    for source in ("offer", "season_order", "offer", "season_reserve", "season_order"):
        assert market._STORE.items(source) == [{"id": source}]
    with market._STORE.transaction(write=False) as tx:
        names = {row["name"] for row in tx.conn.execute("PRAGMA index_list(records)")}
        assert "offer_order" not in names
        assert {"records_by_listing_id", "records_by_preorder_id"} <= names


def test_two_processors_cannot_select_more_than_one_lot():
    place = {"produce": "tomato", "town": "Hmawbi", "lat": 17.1, "lon": 96.05}
    day = "2027-01-15"
    try:
        lot = market.post_listing("fixture-grower", {**place, "qty_kg": 5000, "ready_on": day})
        pairs = []
        for buyer in ("fixture-a", "fixture-b"):
            order = market.post_preorder(
                buyer, "processor", {**place, "qty_kg": 4000, "needed_by": day}
            )
            offer = market.apply(
                "fixture-grower", order["id"], {"listing_id": lot["id"], "qty_kg": 4000}
            )
            pairs.append((buyer, order["id"], offer["id"]))
        assert len({pair[1] for pair in pairs}) == len({pair[2] for pair in pairs}) == 2
        assert market.select(*pairs[0])["status"] == "selected"
        refused = False
        try:
            market.select(*pairs[1])
        except ValueError:
            refused = True
        store.close_all()
        selected = [
            row
            for row in market.offers()
            if row["listing_id"] == lot["id"] and row["status"] == "selected"
        ]
        total = sum(row["qty_kg"] for row in selected)
        print("lot kg", lot["qty_kg"], "selected kg", total, "balance kg", lot["qty_kg"] - total)
        assert total <= lot["qty_kg"], "persisted selections exceed the lot"
        assert [row["id"] for row in selected] == [pairs[0][2]]
        if not refused:
            pytest.fail("the second buyer received no explicit refusal")
    finally:
        store.close_all()
        market.clear_cache()


PLACE = {"produce": "tomato", "lat": 17.1, "lon": 96.05, "town": "Hmawbi"}
DAY = "2027-01-15"


def listing(farmer="grower", kg=5000):
    return market.post_listing(
        farmer, {**PLACE, "qty_kg": kg, "ready_on": DAY, "visible_to_buyers": True}
    )


def demand(buyer, kg=4000, produce="tomato"):
    return market.post_preorder(
        buyer, "processor", {**PLACE, "produce": produce, "qty_kg": kg, "needed_by": DAY}
    )


def candidate(lot, order, kg=4000):
    offer = market.apply(lot["farmer"], order["id"], {"listing_id": lot["id"], "qty_kg": kg})
    return order["buyer"], order["id"], offer["id"]


@pytest.mark.parametrize("same_order", [False, True])
def test_parallel_allocations_are_bounded_on_both_sides(same_order):
    lot = listing()
    order = demand("buyer-a", 5000)
    first = candidate(lot, order)
    second = candidate(
        listing("other") if same_order else lot, order if same_order else demand("buyer-b")
    )
    barrier = Barrier(2)

    def race(args):
        barrier.wait(timeout=10)
        try:
            return market.select(*args)
        except market.AllocationConflict:
            return None

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(race, [first, second]))
    [winner] = [row for row in results if row]
    store.close_all()
    assert market.select(winner["buyer"], winner["preorder_id"], winner["id"]) == winner
    assert sorted(o["status"] for o in market.offers()) == ["candidate", "selected"]
    [row] = market.preorders() if same_order else market.listings()
    assert row["committed_kg"] == 4000 and row["available_kg"] == 1000
    assert not row["needs_reconciliation"]


def _select_in_process(directory, args, start, result):
    settings = get_settings()
    settings.data_dir = directory
    settings.ledger_path = str(Path(directory) / "ledger.jsonl")
    start.wait(timeout=40)
    try:
        result.put(market.select(*args)["qty_kg"])
    except market.AllocationConflict:
        result.put("refused")
    finally:
        store.close_all()


def test_two_server_processes_cannot_overbook_the_same_lot():
    lot = listing()
    pairs = [candidate(lot, demand(buyer)) for buyer in ("buyer-a", "buyer-b")]
    ctx = get_context("spawn")
    start = ctx.Barrier(2)
    result = ctx.Queue()
    processes = [
        ctx.Process(target=_select_in_process, args=(get_settings().data_dir, args, start, result))
        for args in pairs
    ]
    for process in processes:
        process.start()
    for process in processes:
        process.join(timeout=55)
        assert process.exitcode == 0
    assert {result.get(timeout=5), result.get(timeout=5)} == {4000, "refused"}
    store.close_all()
    [saved] = market.listings()
    assert saved["available_kg"] == 1000
    assert sorted(row["status"] for row in market.offers()) == ["candidate", "selected"]


def test_delivery_and_relisting_do_not_release_stock():
    lot = listing()
    order = demand("buyer-a")
    args = candidate(lot, order)
    market.select(*args)
    with pytest.raises(ValueError):
        haul.confirm_delivery("buyer-a", args[2], 4000, 1)
    haul.confirm_delivery("buyer-a", args[2], 3900, 100)
    with pytest.raises(ValueError, match="delivered"):
        market.select(*args)
    assert market.offers()[0]["status"] == "delivered"
    with pytest.raises(market.AllocationConflict):
        listing(kg=3000)
    assert listing()["id"] == lot["id"]
    assert market.list_preorders() == []
    assert supply.supply("tomato", 17.1, 96.05)["groups"][0]["kg_ready"] == 1000
    market.select(*candidate(lot, demand("buyer-b"), 1000))
    assert supply.supply("tomato", 17.1, 96.05)["groups"] == []


def test_wrong_product_and_fractional_kg_are_refused():
    lot = listing()
    with pytest.raises(ValueError, match="produce"):
        candidate(lot, demand("buyer-a", produce="rice"))
    with pytest.raises(ValueError, match="whole"):
        candidate(lot, demand("buyer-b"), 1.5)
    assert not market.offers()


def test_legacy_deficit_is_quarantined_without_rewriting_history():
    lot = listing()
    for buyer in ("a", "b"):
        args = candidate(lot, demand(buyer))
        market._STORE.update(
            market.OFFER, args[2], lambda item: {**item, "status": "selected"}, market.URL
        )
    store.close_all()
    [row] = market.listings()
    assert row["needs_reconciliation"] and row["available_kg"] == 0
    assert row["committed_kg"] == 8000 and len(market.offers()) == 2
    with pytest.raises(market.AllocationConflict):
        market.select(*candidate(lot, demand("c"), 1))
    with pytest.raises(market.AllocationConflict):
        listing(kg=9000)


def test_commit_failure_leaves_candidate_and_balances_intact(monkeypatch):
    args = candidate(listing(), demand("a"))
    original = store.RecordTransaction.put

    def interrupted(*a, **kw):
        original(*a, **kw)
        raise OSError("after update before commit")

    with monkeypatch.context() as patch, pytest.raises(OSError):
        patch.setattr(store.RecordTransaction, "put", interrupted)
        market.select(*args)
    store.close_all()
    assert market.offers()[0]["status"] == "candidate"
    assert market.listings()[0]["available_kg"] == 5000
    assert market.select(*args)["status"] == "selected"
