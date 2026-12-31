from datetime import UTC, date, datetime

import pytest
from pydantic import ValidationError

from agriquill import season_match, store
from agriquill.api.main import HarvestReq
from tests.test_agriquill_reservations import isolated, lot, market, offer, order  # noqa: F401


class JustAfterMidnightInYangon(datetime):
    @classmethod
    def now(cls, tz=None):
        return datetime(2026, 12, 31, 18, 19, tzinfo=UTC).astimezone(tz)


@pytest.fixture(autouse=True)
def night(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(store, "datetime", JustAfterMidnightInYangon)


def harvest(day: str) -> HarvestReq:
    return HarvestReq(
        parcel="F-01",
        harvested_on=date.fromisoformat(day),
        method="whole_field_weighed",
        fresh_kg=100,
        recorded_by="Ann",
    )


def test_todays_harvest_is_accepted_just_after_midnight_and_tomorrows_is_not() -> None:
    assert harvest("2027-01-01").harvested_on == date(2027, 1, 1)
    with pytest.raises(ValidationError, match="in the future"):
        harvest("2027-01-02")


def test_todays_payment_is_accepted_just_after_midnight_and_tomorrows_is_not() -> None:
    demand = order()
    row = offer(lot(), demand)
    market.select("buyer-a", demand["id"], row["id"])
    done = {"status": "delivered", "delivered_at": "2026-12-31T10:00:00+00:00"}
    season_match._STORE.update(market.OFFER, row["id"], lambda old: {**old, **done}, market.URL)
    with pytest.raises(ValueError, match="in the future"):
        season_match.mark_paid("farmer", row["id"], "2027-01-02")
    assert season_match.mark_paid("farmer", row["id"], "2027-01-01")["paid_on"] == "2027-01-01"


def test_an_inspection_dated_today_is_accepted_just_after_midnight() -> None:
    slip = {"outcome": "accepted", "grade": "A", "valid_days": 10, "evidence": "slip 12"}
    stock = lot()
    with pytest.raises(ValueError, match="in the future"):
        market.record_inspection("inspector", stock["id"], {**slip, "inspected_on": "2027-01-02"})
    market.record_inspection("inspector", stock["id"], {**slip, "inspected_on": "2027-01-01"})
