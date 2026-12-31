from collections.abc import Iterator
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr

from agriquill import live, onboard, personas, store, telemetry
from agriquill.api.main import create_app
from agriquill.config import get_settings
from agriquill.ledger import get_ledger
from tests.test_agriquill_live import mock, open_meteo, tube

client = TestClient(create_app())
FARM = "farm_ayeyarwady_demo"
BASE = "/api/v1/agriquill"
OWNER = {"X-AgriQuill-Write-Token": "admin-code"}
BLOCK = "ANIMALS_PRESENT: harvest or move shrimp SHRIMP-07 before draining"


@pytest.fixture(autouse=True)
def isolated(tmp_path: Path) -> Iterator[None]:
    settings = get_settings()
    saved = settings.data_dir, settings.ledger_path, settings.weather_cache_ttl_s
    store.close_all()
    settings.data_dir = str(tmp_path / "data")
    settings.ledger_path = str(tmp_path / "data" / "ledger.jsonl")
    settings.users = SecretStr("Admin:admin-code:crew,manager")
    yield
    store.close_all()
    settings.data_dir, settings.ledger_path, settings.weather_cache_ttl_s = saved


def drains(tasks: list[dict]) -> list[tuple[str, str | None]]:
    return [
        (t["schedule"]["status"], t["blocked_reason"])
        for t in tasks
        if t["paddy_id"] == "PD-07" and "Drain" in t["title"]
    ]


def replay(parcel: str):
    spec = live.load(FARM)[1]
    body = {
        "context": {
            "mode": "authorized",
            "farm_id": FARM,
            "parcel_id": parcel,
            "contract_hash": spec["sha256"],
            "region_id": None,
            "crop_id": "paddy",
            "scenario_id": "rerun",
        },
        "revision": 1,
        "origin": "replay",
        "days": [{"date": "2026-10-15", "p10_cm": 5, "p50_cm": 6, "p90_cm": 7, "rain_mm": 0}],
        "action_day": 0,
        "target_cm": 8,
        "floor_cm": -15,
        "area_ha": 1,
    }
    return client.post(f"{BASE}/simulations/water", json=body, headers=OWNER)


def test_a_blocked_drain_stays_blocked_through_refresh_cached_weather_and_replay():
    get_settings().weather_cache_ttl_s = 0
    tube("PD-07-tube", 6.0)
    expected = [("blocked", BLOCK)]
    assert drains(live.build_live(FARM, mock(open_meteo()))["tasks"]) == expected
    assert drains(live.build_live(FARM, mock(open_meteo(rain=0.2)))["tasks"]) == expected

    cached = live.build_live(FARM, mock(None))
    assert cached["status"] == "OK" and cached["weather"]["stale"] is True
    assert drains(cached["tasks"]) == expected

    get_settings().weather_cache_ttl_s = 3600
    live.build_live(FARM, mock(open_meteo()))
    plans = personas.run(
        FARM,
        [
            {"persona": "manual", "crew": 4, "label": "hand"},
            {"persona": "tech", "crew": 4, "label": "machine"},
        ],
    )["plans"]
    assert [drains(p["tasks"]) for p in plans] == [expected, expected]

    assert replay("PD-07").status_code == 422
    simulated = replay("PD-02").json()
    assert simulated["simulated"] is True and simulated["actuated"] is False
    for _ in range(2):
        out = live.watch(FARM, mock(open_meteo()))
        assert drains(out["live"]["tasks"]) == expected
    assert [p for p in live.proposals(FARM) if "Drain PD-07" in p["text"]] == []


def test_a_rehearsal_leaves_no_reading_proposal_or_outcome():
    kinds = len(get_ledger(get_settings().ledger_path).entries())
    assert replay("PD-02").status_code == 200
    assert telemetry.latest("PD-02-tube", "water_depth_cm") is None
    assert live.proposals(FARM) == []
    assert live.decisions(live.proposals(FARM))["mean_abs_error_cm"] is None
    assert len(get_ledger(get_settings().ledger_path).entries()) == kinds


def test_missing_stale_and_zero_depth_stay_three_different_answers():
    tube("PD-02-tube", 0.0, hours_ago=0)
    tube("PD-03-tube", 4.0, hours_ago=24 * 15)
    out = live.build_live(FARM, mock(open_meteo()))
    rows = {p["id"]: p for p in out["paddies"]}
    assert rows["PD-02"]["now"] == 0.0
    assert "older than" in rows["PD-03"]["missing"][0]["reason"]
    assert "log one tube reading" in rows["PD-01"]["missing"][0]["reason"]
    assert "now" not in rows["PD-01"] and "now" not in rows["PD-03"]
    assert not [t for t in out["tasks"] if t["paddy_id"] in ("PD-01", "PD-03") and t["water"]]


def test_flowering_and_animals_keep_their_own_water_floor():
    spec = live.load(FARM)[1]["contract"]
    flowering = next(p["id"] for p in spec["parcels"] if p["stage"] == "Flowering")
    tube(f"{flowering}-tube", 3.2)
    tube("PD-04-tube", 10.5)
    out = live.build_live(FARM, mock(open_meteo(et0=0.6)))
    water = {t["paddy_id"]: t["water"] for t in out["tasks"] if t["water"]}
    assert water[flowering]["floor_cm"] == 3.0 and water[flowering]["target_cm"] <= 5.0
    assert water["PD-04"]["floor_cm"] == 10.0


def test_rain_that_was_not_reported_ends_the_forecast_instead_of_reading_as_dry():
    body = open_meteo()
    ends = (datetime.now(UTC) + timedelta(days=2)).date().isoformat()
    hourly = body["hourly"]
    hourly["precipitation"] = [
        None if t[:10] >= ends else r
        for t, r in zip(hourly["time"], hourly["precipitation"], strict=True)
    ]
    out = live.build_live(FARM, mock(body))
    assert [d["date"] for d in out["weather"]["days"]] == [
        (datetime.now(UTC) + timedelta(days=n)).date().isoformat() for n in (0, 1)
    ]
    assert out["hourly"]["time"][-1] < ends
    [gap] = [m for m in out["missing"] if m["field"] == "weather.days"]
    assert ends in gap["reason"]


def test_a_past_day_without_rain_data_is_not_used_as_a_dry_day():
    body = open_meteo()
    gone = (datetime.now(UTC) - timedelta(days=3)).date().isoformat()
    hourly = body["hourly"]
    hourly["precipitation"] = [
        None if t[:10] == gone else r
        for t, r in zip(hourly["time"], hourly["precipitation"], strict=True)
    ]
    out = live.build_live(FARM, mock(body))
    days = [d["date"] for d in out["weather"]["past_days"]]
    assert days and min(days) > gone


def test_a_saved_forecast_that_has_run_out_is_reported_as_no_weather():
    get_settings().weather_cache_ttl_s = 0
    old = open_meteo()
    shift = timedelta(days=30)
    old["hourly"]["time"] = [
        (datetime.fromisoformat(t) - shift).strftime("%Y-%m-%dT%H:%M")
        for t in old["hourly"]["time"]
    ]
    live.weather.fetch_hourly(16.72834, 95.59059, live.PAST_DAYS, live.FORECAST_DAYS, mock(old))
    out = live.build_live(FARM, mock(None))
    assert out["status"] == "NO_WEATHER" and out["tasks"] == []
    assert "ended" in out["missing"][-1]["reason"]


def test_a_field_without_an_area_never_reports_zero_water():
    farm = "no_area_farm"
    text, _ = onboard.build_contract(
        farm,
        "No area",
        "MM",
        [
            {
                "id": "F1",
                "crop_id": "rice_lowland",
                "planted": date.today().isoformat(),
                "stage": "Tillering",
                "lat": 16.7,
                "lon": 95.6,
            }
        ],
        {},
        "test",
    )
    live.register(farm, text, "tester")
    tube(onboard.device_for(farm, "F1"), -14.0)
    result = live.watch(farm, mock(open_meteo(et0=0.6)))
    [task] = [t for t in result["live"]["tasks"] if t["title"].startswith("Re-flood F1")]
    assert "0 m3" not in task["detail"] and "not known" in task["detail"]
    assert not any("m3" in line for line in task["evidence"])
    assert task["blocked_reason"] is None
    [proposal] = [p for p in result["proposals"] if p["text"].startswith("Re-flood F1")]
    assert proposal["rehearsal"]["water_m3"] is None
    assert proposal["rehearsal"]["lift_cm"] > 0


def test_an_outlet_that_lowers_water_over_fish_waits_for_a_person():
    fish = {"id": "tank-1", "kind": "fish", "paddy": "PD-07"}
    task = {
        "title": "Open outlet ahead of heavy rain on PD-07",
        "paddy_id": "PD-07",
        "actuation": {"target": "sluice_gate", "command": "open"},
        "blocked_reason": None,
    }
    dry = {**task, "paddy_id": "PD-01", "title": "Open outlet ahead of heavy rain on PD-01"}
    live._protect_animals([task, dry], [fish])
    assert task["blocked_reason"].startswith("ANIMALS_PRESENT: ")
    assert "fish tank-1" in task["blocked_reason"]
    assert dry["blocked_reason"] is None


def approve(monkeypatch, task: dict, **extra):
    built = live.build_live(FARM, mock(open_meteo()))
    monkeypatch.setattr(live, "build_live", lambda farm_id, client=None: built)
    body = {
        "target": task["actuation"]["target"],
        "requested_minutes": 30,
        "farm_id": FARM,
        **extra,
    }
    return client.post(f"{BASE}/actuation/approve", json=body, headers=OWNER).json()


def test_the_server_refuses_to_approve_a_task_its_own_plan_blocks(monkeypatch):
    tube("PD-07-tube", 6.0)
    tasks = [t for t in live.build_live(FARM, mock(open_meteo()))["tasks"] if t["actuation"]]
    held = next(t for t in tasks if t["blocked_reason"] == BLOCK)
    named = {"task_title": held["title"], "paddy_id": held["paddy_id"]}
    for extra in ({}, named):
        out = approve(monkeypatch, held, **extra)
        assert out["status"] == "REJECTED" and "challenge_token" not in out
        assert out["failure"]["code"] == "REJECTED_TASK_BLOCKED"
    assert BLOCK in out["failure"]["detail"]
    last = get_ledger(get_settings().ledger_path).entries()[-1]
    assert last["kind"] == "actuation_evaluated"
    assert last["payload"]["failure"]["code"] == "REJECTED_TASK_BLOCKED"


def test_an_open_task_can_be_approved_and_one_no_longer_in_the_plan_cannot(monkeypatch):
    tube("PD-02-tube", -14.0)
    tasks = live.build_live(FARM, mock(open_meteo()))["tasks"]
    ready = next(t for t in tasks if t["actuation"] and not t["blocked_reason"])
    named = {"task_title": ready["title"], "paddy_id": ready["paddy_id"]}
    assert approve(monkeypatch, ready, **named)["status"] == "PENDING_APPROVAL"
    gone = approve(monkeypatch, ready, **{**named, "task_title": "Drain PD-99"})
    assert gone["failure"]["code"] == "REJECTED_PLAN_CHANGED"


def test_approval_stays_closed_while_the_plan_has_no_weather(monkeypatch):
    monkeypatch.setattr(
        live, "build_live", lambda f, client=None: {"status": "NO_WEATHER", "tasks": []}
    )
    body = {"target": "sluice_gate", "farm_id": FARM}
    out = client.post(f"{BASE}/actuation/approve", json=body, headers=OWNER).json()
    assert out["failure"]["code"] == "REJECTED_PLAN_NOT_READY"
