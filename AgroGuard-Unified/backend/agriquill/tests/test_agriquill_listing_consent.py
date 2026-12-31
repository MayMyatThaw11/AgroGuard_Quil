import pytest

from agriquill import haul, market

from .test_agriquill_market_api import BASE, FARMER, client
from .test_agriquill_market_api import isolated as signed_in  # noqa: F401
from .test_agriquill_reservations import free, lot, offer, order


@pytest.fixture(autouse=True)
def no_weather(signed_in, monkeypatch) -> None:  # noqa: F811
    monkeypatch.setattr(haul, "_weather_day", lambda *a, **k: None)


def test_saving_a_shared_lot_again_leaves_its_consent_untouched() -> None:
    stock = lot()
    assert stock["visible_to_buyers"] is False
    before = market.set_consent("farmer", stock["id"], {"share": True, "radius_km": 25, "days": 7})
    for again in ({}, {"visible_to_buyers": None}, {"visible_to_buyers": True}):
        saved = lot(4000, ask_mmk_kg=900, **again)
        assert (saved["id"], saved["qty_kg"]) == (stock["id"], 4000)
        for field in ("visible_to_buyers", "consent", "consent_log"):
            assert saved[field] == before[field]
    hidden = lot(4000, visible_to_buyers=False)
    assert hidden["consent"] is None and not market.shared(hidden)
    assert len(hidden["consent_log"]) == 2
    assert lot(4000)["visible_to_buyers"] is False
    assert len(market.listings()[0]["consent_log"]) == 2


def test_an_expired_consent_is_not_renewed_by_saving_without_a_choice(monkeypatch) -> None:
    stock = lot(visible_to_buyers=True)
    monkeypatch.setattr(market, "now_iso", lambda: "2099-01-01T00:00:00+00:00")
    assert lot()["consent"] == stock["consent"] and market.buyer_listings() == []
    renewed = lot(visible_to_buyers=True)
    assert renewed["consent"]["version"] == 2 and market.shared(renewed)


def test_only_a_real_yes_shares_a_lot() -> None:
    with pytest.raises(ValueError, match="visible_to_buyers"):
        lot(visible_to_buyers="false")


def test_my_listings_say_how_much_is_left_to_sell() -> None:
    stock = lot(farmer="ag:1")

    def left() -> int:
        [row] = client.get(f"{BASE}/listings/mine", headers=FARMER).json()
        return row["left_kg"]

    assert left() == 5000
    a, b = order(), order("buyer-b", 1000)
    first, second = offer(stock, a), offer(stock, b, 1000)
    assert left() == 5000
    market.select("buyer-a", a["id"], first["id"])
    assert left() == 1000 == free(stock["id"])
    haul.confirm_delivery("buyer-a", first["id"], None, 250, "wet", arrived_kg=4000)
    market.select("buyer-b", b["id"], second["id"])
    assert left() == 0
    haul.decide_rejected("ag:1", first["id"], "return-to-stock", "dried again")
    assert left() == 250
    market._STORE.update(market.LISTING, stock["id"], lambda old: {**old, "qty_kg": 100}, "test")
    assert left() == 0
