from copy import deepcopy
from types import SimpleNamespace

import pytest
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient

from agriquill import live
from agriquill.api.water_replay import build

BODY = {
    "context": {
        "mode": "example",
        "farm_id": "AQ-MM-0001",
        "parcel_id": "AQ-MM-0001-F01",
        "contract_hash": None,
        "region_id": "Ayeyarwady",
        "crop_id": "paddy",
        "scenario_id": "case",
    },
    "revision": 3,
    "origin": "replay",
    "days": [
        {"date": "2026-10-15", "p10_cm": -17, "p50_cm": -16, "p90_cm": -15, "rain_mm": 0},
        {"date": "2026-10-16", "p10_cm": -18, "p50_cm": -17, "p90_cm": -16, "rain_mm": 10},
    ],
    "action_day": 0,
    "target_cm": 0,
    "floor_cm": -15,
    "area_ha": 1,
}


@pytest.fixture
def client():
    app = FastAPI()
    app.include_router(build(Depends(lambda: SimpleNamespace(farms={"allowed"}))))
    return TestClient(app)


def test_water_only_projects(client, monkeypatch):
    def forbidden(*args, **kwargs):
        pytest.fail("rehearsal attempted to persist a result")

    monkeypatch.setattr(live, "watch", forbidden)
    monkeypatch.setattr(live, "decide", forbidden)
    monkeypatch.setattr(type(live._STORE), "put", forbidden)
    response = client.post("/simulations/water", json=BODY)
    assert response.status_code == 200, response.text
    data = response.json()
    assert data["simulated"] and not data["actuated"]
    assert data["water_m3"] == 1600
    assert data["branches"]["act"]["p50"] == [0, -1]
    assert data["branches"]["hold"]["p50"] == [-16, -17]
    assert data["branches"]["dry"]["p50"] == [0, -2]
    assert data["revision"] == 3


def test_water_denied_before_read_and_stale_revision(client, monkeypatch):
    body = deepcopy(BODY)
    body["context"].update(mode="authorized", contract_hash="old", region_id=None)
    calls = []

    def load(farm):
        calls.append(farm)
        return "", {"is_valid": True, "contract": {"parcels": []}, "sha256": "new"}

    monkeypatch.setattr(live, "load", load)
    assert client.post("/simulations/water", json=body).status_code == 403
    assert not calls
    body["context"]["farm_id"] = "allowed"
    assert client.post("/simulations/water", json=body).status_code == 409
    assert calls == ["allowed"]


@pytest.mark.parametrize(
    "changes",
    [
        {"origin": "measured"},
        {"device_id": "other-farm"},
        {"area_ha": 0},
        {"days": []},
        {"action_day": 2},
        {"action_day": 1},
        {"target_cm": -16},
        {"floor_cm": True},
    ],
)
def test_no_device_or_invalid_replay(client, changes):
    assert client.post("/simulations/water", json=BODY | changes).status_code == 422


@pytest.mark.parametrize(
    "changes",
    [
        {"date": "2026-10-18"},
        {"p10_cm": 2},
        {"p90_cm": -14},
        {"rain_mm": None},
    ],
)
def test_bad_band(client, changes):
    body = deepcopy(BODY)
    body["days"][1].update(changes)
    assert client.post("/simulations/water", json=body).status_code == 422


@pytest.mark.parametrize("farm", ["AQ-MM-0045", "AQ-MM-0046", "AQ-MM-0049"])
def test_ambiguous_region_cannot_transfer(client, farm):
    from agriquill.api.scenario import EXAMPLES

    body = deepcopy(BODY)
    crop = EXAMPLES[farm]["crops"][0]
    body["context"].update(
        farm_id=farm, parcel_id=f"{farm}-F01", crop_id="paddy" if crop == "rice" else crop
    )
    assert client.post("/simulations/water", json=body).status_code == 422
    body["context"]["region_id"] = None
    assert client.post("/simulations/water", json=body).status_code == 200


def test_duplicate_contract_parcel(client, monkeypatch):
    body = deepcopy(BODY)
    body["context"].update(
        mode="authorized", farm_id="allowed", parcel_id="P1", contract_hash="new", region_id=None
    )
    parcel = {"id": "P1", "crop_id": "rice_lowland"}
    record = {"is_valid": True, "contract": {"parcels": [parcel, parcel]}, "sha256": "new"}
    monkeypatch.setattr(live, "load", lambda farm: ("", record))
    assert client.post("/simulations/water", json=body).status_code == 409
    record["contract"]["parcels"].pop()
    assert client.post("/simulations/water", json=body).status_code == 200


def test_water_replay_rejects_maize(client):
    body = deepcopy(BODY)
    body["context"].update(
        farm_id="AQ-MM-0086", parcel_id="AQ-MM-0086-F02", region_id="Mandalay", crop_id="maize"
    )
    assert client.post("/simulations/water", json=body).status_code == 422


def test_next_day_forecasts_match_each_branch_without_future_reading(client):
    data = client.post("/simulations/water", json=BODY).json()
    for choice in ("hold", "act"):
        assert data["next_day_forecasts"][choice] == {
            "date": "2026-10-16",
            "sequence": 2,
            "p50_cm": data["branches"][choice]["p50"][1],
            "source": "replay-preset-v1",
        }
    assert "reading_cm" not in str(data)
    one_day = deepcopy(BODY)
    one_day["days"] = one_day["days"][:1]
    assert client.post("/simulations/water", json=one_day).json()["next_day_forecasts"] is None
