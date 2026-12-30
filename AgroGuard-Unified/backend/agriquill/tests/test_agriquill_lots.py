from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr

from agriquill import cropvalue, live, lots, market, store
from agriquill.api.main import create_app
from agriquill.config import get_settings

client = TestClient(create_app())
URL = "/api/v1/agriquill/farms/farm_l/lots"
ANN = {"X-AgriQuill-Write-Token": "code-a"}
CONTRACT = """farm farm_l {
    name: "Lot farm"
    country: MM
}

parcel paw {
    area: 1 ha
    crop: "Paw San Hmwe"
}

parcel other {
    area: 2 ha
    crop: "rice"
}
"""


@pytest.fixture(autouse=True)
def isolated(tmp_path: Path, monkeypatch) -> Iterator[None]:
    settings = get_settings()
    saved = settings.data_dir, settings.ledger_path
    store.close_all()
    settings.data_dir = str(tmp_path / "data")
    settings.ledger_path = str(tmp_path / "data" / "ledger.jsonl")
    monkeypatch.setattr(settings, "users", SecretStr("Ann:code-a:crew,manager:farm_l"))
    monkeypatch.setattr(settings, "public_farms", "")
    monkeypatch.setattr(settings, "builtin_user", None)
    monkeypatch.setattr(
        cropvalue, "_yield", lambda iso3, item: {"t_ha": 3.9, "t_ha_5y": [3.8, 4.0], "year": 2024}
    )
    live.register("farm_l", CONTRACT, "Ann")
    yield
    store.close_all()
    settings.data_dir, settings.ledger_path = saved


def lot(lot_id="L1", parcels=("paw",), mass=3000.0, certifier=None):
    return {
        "id": lot_id,
        "parcels": list(parcels),
        "harvested_on": "2026-11-20",
        "mass_kg": mass,
        "certifier": certifier,
    }


def test_a_lot_heavier_than_its_plots_plus_tolerance_is_flagged():
    ok = lots.record("farm_l", lot(mass=3700), "Ann")
    assert ok["estimate"]["limit_kg"] == round(3370 * 1.1) and ok["flags"] == []
    heavy = lots.record("farm_l", lot("L2", mass=4000), "Ann")
    assert heavy["flags"] and heavy["flags"][0].startswith("heavier than its plots")
    mixed = lots.record("farm_l", lot("L3", ("paw", "other"), mass=11000), "Ann")
    assert mixed["estimate"]["kg"] == 3370 + 8000 and mixed["flags"] == []


def test_one_lot_has_one_certification_body():
    lots.record("farm_l", lot(certifier="CertA"), "Ann")
    assert lots.record("farm_l", lot(certifier="CertA"), "Ann")["certifier"] == "CertA"
    with pytest.raises(lots.LotConflict, match="one certification body"):
        lots.record("farm_l", lot(certifier="CertB"), "Ann")


def test_storing_above_14_percent_moisture_warns():
    lots.record("farm_l", lot(), "Ann")
    reading = {"measured_at": "2026-11-21T08:00:00+06:30", "drying_method": "sun"}
    drying = lots.add_moisture(
        "farm_l", "L1", {**reading, "moisture_pct": 18.0, "storage": None}, "Ann"
    )
    assert drying["flags"] == []
    stored = lots.add_moisture(
        "farm_l",
        "L1",
        {
            **reading,
            "measured_at": "2026-11-22T08:00:00+06:30",
            "moisture_pct": 16.0,
            "storage": "sack",
        },
        "Ann",
    )
    assert any("above 14" in f for f in stored["flags"])


def test_a_lot_over_the_buyers_broken_percent_is_flagged_before_sale():
    lots.record("farm_l", lot(), "Ann")
    out = lots.add_mill("farm_l", "L1", {"broken_pct": 7.0, "buyer_max_broken_pct": 5.0}, "Ann")
    assert any("over the buyer's 5.0" in f for f in out["flags"])


def test_the_wettest_lot_facing_the_most_rain_dries_first():
    rows = [
        {"id": "a", "farm_id": "f1", "moisture_now": 18.0},
        {"id": "b", "farm_id": "f2", "moisture_now": 22.0},
        {"id": "c", "farm_id": "f3", "moisture_now": 18.0},
        {"id": "d", "farm_id": "f1", "moisture_now": 13.0},
    ]
    order = lots.drying_order(rows, {"f1": 2.0, "f2": 0.0, "f3": 30.0})
    assert [o["lot"] for o in order] == ["b", "c", "a"]


def test_api_records_lots_and_refuses_a_second_certifier():
    body = {**lot(certifier="CertA"), "recorded_by": "Ann"}
    assert client.post(URL, json=body, headers=ANN).status_code == 200
    second = client.post(URL, json={**body, "certifier": "CertB"}, headers=ANN)
    assert second.status_code == 409 and second.json()["code"] == "CONFLICT"
    unknown = client.post(
        f"{URL}/nope/mill", json={"broken_pct": 1, "recorded_by": "Ann"}, headers=ANN
    )
    assert unknown.status_code == 404


def test_lot_scope_and_paging():
    live.register("farm_private", CONTRACT.replace("farm_l", "farm_private"), "Bob")
    for name in ("one", "two", "three"):
        lots.record("farm_l", lot(name), "Ann")
    lots.void("farm_l", "two", "duplicate", "Ann")
    seen = []
    for offset in (0, 1):
        response = client.get(URL, params={"limit": 1, "offset": offset}, headers=ANN)
        assert response.status_code == 200
        page = response.json()
        assert (page["total"], page["offset"], page["limit"]) == (2, offset, 1)
        assert len(page["lots"]) == 1
        assert page["lots"][0]["farm_id"] == "farm_l"
        seen.append(page["lots"][0]["id"])
    assert sorted(seen) == ["one", "three"]
    for path in (URL, "/api/v1/agriquill/contracts/farm_l/model-card"):
        denied = client.get(path.replace("farm_l", "farm_private"), headers=ANN)
        assert denied.status_code in (403, 404)


READING = {"moisture_pct": 13.5, "measured_at": "2026-11-21T00:00:00+00:00"}


def dry(lot_id="L1", mass=3000.0):
    lots.record("farm_l", lot(lot_id, mass=mass), "Ann")
    return lots.add_moisture("farm_l", lot_id, READING, "Ann")


def derive(parents, children, loss=0, why=None, **extra):
    body = {"parents": parents, "children": children, "loss_kg": loss, "loss_reason": why, **extra}
    return lots.derive("farm_l", body, "Ann")


def listing(lot_id, kg):
    return market.post_listing(
        "grower",
        {
            "produce": "rice",
            "form": "paddy",
            "qty_kg": kg,
            "ready_on": "2026-11-25",
            "town": "Hmawbi",
            "lat": 17.1,
            "lon": 96.05,
            "lot": {"farm_id": "farm_l", "lot_id": lot_id},
        },
    )


def test_a_split_and_a_combine_never_count_a_harvest_twice():
    dry()
    dry("L2", 1000.0)
    derive(
        [{"lot": "L1", "kg": 3000}],
        [{"id": "A", "mass_kg": 1900}, {"id": "B", "mass_kg": 1000}],
        100,
        "spilled",
    )
    derive([{"lot": "B", "kg": 1000}, {"lot": "L2", "kg": 1000}], [{"id": "C", "mass_kg": 2000}])
    out = lots.farm_lots("farm_l")
    free = {x["id"]: x["balance"]["free_kg"] for x in out["lots"]}
    assert free == {"L1": 0, "L2": 0, "A": 1900, "B": 0, "C": 2000}
    assert out["harvest_mass_kg"] == 4000
    [combined] = [x for x in out["lots"] if x["id"] == "C"]
    assert [p["lot"] for p in combined["parents"]] == ["B", "L2"]


@pytest.mark.parametrize(
    ("children", "loss", "why", "words"),
    [
        ([{"id": "A", "mass_kg": 3100}], 0, None, "add up"),
        ([{"id": "A", "mass_kg": 2900}], 100, None, "reason"),
        ([{"id": "L1", "mass_kg": 3000}], 0, None, "already"),
    ],
)
def test_mass_must_balance_with_a_documented_loss(children, loss, why, words):
    dry()
    with pytest.raises(ValueError, match=words):
        derive([{"lot": "L1", "kg": 3000}], children, loss, why)
    assert len(lots.farm_lots("farm_l")["lots"]) == 1


def test_milling_moves_paddy_into_milled_rice_and_not_back():
    dry()
    derive(
        [{"lot": "L1", "kg": 1000}],
        [{"id": "M", "mass_kg": 650, "form": "milled"}],
        350,
        "husk and bran",
    )
    out = lots.farm_lots("farm_l")
    assert out["harvest_mass_kg"] == 3000
    [milled] = [x for x in out["lots"] if x["id"] == "M"]
    assert milled["form"] == "milled" and milled["moisture"] == []
    with pytest.raises(ValueError, match="milled"):
        derive([{"lot": "M", "kg": 650}], [{"id": "P", "mass_kg": 650, "form": "paddy"}])


def test_an_unmeasured_lot_cannot_be_released_and_a_released_lot_is_capped():
    lots.record("farm_l", lot(), "Ann")
    with pytest.raises(ValueError, match="moisture"):
        listing("L1", 1000)
    lots.add_moisture("farm_l", "L1", READING, "Ann")
    made = listing("L1", 2000)
    assert made["source_lot"] == "farm_l|L1"
    with pytest.raises(market.AllocationConflict):
        listing("L1", 3001)
    with pytest.raises(lots.LotConflict):
        derive([{"lot": "L1", "kg": 1500}], [{"id": "A", "mass_kg": 1500}])
    with pytest.raises(lots.LotConflict):
        lots.void("farm_l", "L1", "typo", "Ann")
    with pytest.raises(lots.LotConflict):
        lots.correct("farm_l", "L1", {"mass_kg": 1500.0}, dict, "typo", "Ann")
    assert lots.farm_lots("farm_l")["lots"][0]["balance"]["listed_kg"] == 2000


def test_a_lot_that_was_split_cannot_be_voided():
    dry()
    derive([{"lot": "L1", "kg": 3000}], [{"id": "A", "mass_kg": 3000}])
    with pytest.raises(lots.LotConflict):
        lots.void("farm_l", "L1", "typo", "Ann")


def test_a_lot_made_from_another_cannot_gain_mass_or_lose_its_source_stock():
    dry()
    derive([{"lot": "L1", "kg": 1000}], [{"id": "A", "mass_kg": 1000}])
    heavier = {"mass_kg": 5000}
    with pytest.raises(lots.LotConflict, match="made from"):
        lots.correct("farm_l", "A", heavier, lambda lot: lot, "typo", "Ann")
    with pytest.raises(lots.LotConflict, match="made from"):
        lots.record("farm_l", lot("A", mass=5000.0), "Ann")
    with pytest.raises(lots.LotConflict, match="made from"):
        lots.void("farm_l", "A", "typo", "Ann")
    assert lots.record("farm_l", lot("A", mass=1000.0), "Ann")["mass_kg"] == 1000
