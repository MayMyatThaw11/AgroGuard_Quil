import asyncio
import json
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr

from agriquill import followups, incidents, jobs, live, obs, store, telemetry
from agriquill.api import main
from agriquill.config import get_settings
from agriquill.ledger import get_ledger
from tests.test_agriquill_reports import text

client = TestClient(main.create_app())
BASE = "/api/v1/agriquill"
ADMIN = {"X-AgriQuill-Write-Token": "admin-code"}
SECOND = {"X-AgriQuill-Write-Token": "second-code"}
BUYER = {"X-AgriQuill-Write-Token": "code-d"}
USERS = (
    "Admin:admin-code:it; Second:second-code:it; Ann:code-a:farmer:farm_a;"
    "Bo:code-b:farmer,manager:farm_b; Dee:code-d:buyer"
)


@pytest.fixture(autouse=True)
def clean(tmp_path: Path) -> Iterator[None]:
    settings = get_settings()
    saved = (
        settings.data_dir,
        settings.ledger_path,
        settings.public_farms,
        settings.farm_market_enabled,
    )
    store.close_all()
    settings.data_dir = str(tmp_path / "data")
    settings.ledger_path = str(tmp_path / "data" / "ledger.jsonl")
    settings.public_farms = "farm_ayeyarwady_demo"
    settings.users = SecretStr(USERS)
    jobs._RUNS.clear()
    obs.reset()
    for farm in ("farm_a", "farm_b", "farm_c"):
        live.register(farm, text(farm), "tester")
    yield
    store.close_all()
    jobs._RUNS.clear()
    (
        settings.data_dir,
        settings.ledger_path,
        settings.public_farms,
        settings.farm_market_enabled,
    ) = saved


def farmer(code: str) -> dict[str, str]:
    headers = {"X-AgriQuill-Write-Token": code}
    me = client.get(f"{BASE}/auth/me", headers=headers).json()
    return {**headers, "X-AgriQuill-Assignment": f"{me['account']}@{me['assignment_revision']}"}


def reading(farm: str, hours: float, cm: float, source: str = "lorawan:ttn"):
    at = datetime.now(UTC) - timedelta(hours=hours)
    telemetry.ingest(
        f"{farm}-F-01-tube", at.isoformat(), {"water_depth_cm": cm}, source, reporter="Secret Name"
    )


def signals() -> list[dict]:
    return client.get(f"{BASE}/admin/incidents", headers=ADMIN).json()["signals"]


def open_case(signal: str, reviewer: str = "code:Admin", headers=ADMIN):
    return client.post(
        f"{BASE}/admin/incidents", headers=headers, json={"signal_id": signal, "reviewer": reviewer}
    )


def recovery() -> dict:
    response = client.get(f"{BASE}/admin/recovery", headers=ADMIN)
    assert response.status_code == 200, response.text
    return response.json()


def test_recovery_view_separates_a_healthy_api_from_a_stopped_service(monkeypatch):
    get_settings().farm_market_enabled = False
    monkeypatch.setattr(main._BREAKERS[0], "threshold", 1)
    try:
        with pytest.raises(ConnectionError):
            main._BREAKERS[0].call(lambda: (_ for _ in ()).throw(ConnectionError("down")))
        view = recovery()
    finally:
        main._BREAKERS[0].reset()
    assert client.get(f"{BASE}/health").json() == {"status": "ok"}
    assert view["market"]["state"] == "off"
    states = {s["name"]: s["state"] for s in view["services"]}
    assert states["gfw_forest"] == "open" and states["gleam"] == "closed"


def test_recovery_view_names_the_farm_with_a_stale_feed():
    reading("farm_a", 30, 2)
    reading("farm_b", 1, 2)
    feeds = {f["farm_id"]: f["state"] for f in recovery()["feeds"]["rows"]}
    assert feeds == {"farm_a": "stale", "farm_c": "never_received"}


def test_recovery_view_counts_sensor_reports_missing_since_the_first_one():
    for hours in (3, 2.75, 2.5, 1, 0.75, 0.5, 0.25):
        reading("farm_a", hours, 2)
    reading("farm_b", 5, 2, "manual")
    view = recovery()["gaps"]
    [row] = view["rows"]
    assert view["every_min"] == 15
    assert (row["farm_id"], row["expected"], row["missing"]) == ("farm_a", 12, 5)
    assert row["longest"]["missing"] == 5


def test_recovery_view_shows_a_rejected_sync_without_personal_data():
    telemetry.ingest(
        "farm_a-F-01-tube",
        datetime.now(UTC).isoformat(),
        {"water_depth_cm": 3, "rain_mm": 900},
        "manual",
        reporter="Secret Name",
        event="private-event-key",
        submission_id="phone-entry-1",
    )
    view = recovery()
    [row] = view["rejected"]["rows"]
    assert row["farm_id"] == "farm_a" and row["fields"] == ["rain_mm"]
    dumped = json.dumps(view)
    assert "Secret Name" not in dumped and "private-event-key" not in dumped
    assert "900" not in dumped


def test_a_refused_upload_is_counted_even_when_no_receipt_exists():
    body = {
        "device_id": "farm_b-F-01-tube",
        "observed_at": datetime.now(UTC).isoformat(),
        "values": {"water_depth_cm": 3},
        "reporter": "Ann",
    }
    url = f"{BASE}/telemetry/readings"
    assert client.post(url, headers=farmer("code-a"), json=body).status_code == 403
    assert recovery()["rejected"]["refused_since_start"] == 1


def test_only_it_reads_recovery_and_incidents():
    for path in ("/admin/recovery", "/admin/incidents"):
        for headers in (farmer("code-a"), BUYER):
            assert client.get(f"{BASE}{path}", headers=headers).status_code == 403
        assert client.get(f"{BASE}{path}").status_code in {401, 403}


def broken() -> dict:
    raise RuntimeError("token=private-secret")


def test_failed_job_survives_restart_and_is_retried_once(monkeypatch):
    calls = []
    monkeypatch.setitem(jobs.JOBS, "fixture_job", ("fixture", broken))
    failed = asyncio.run(jobs.run_now("fixture_job"))
    jobs._RUNS.clear()
    store.close_all()
    monkeypatch.setitem(jobs.JOBS, "fixture_job", ("fixture", lambda: calls.append(1) or {}))
    [row] = recovery()["jobs"]["rows"]
    assert row["run_id"] == failed["run_id"] and row["error"] == "RuntimeError"
    assert "private-secret" not in json.dumps(recovery())
    url = f"{BASE}/admin/recovery/jobs/{failed['run_id']}/retry"

    async def twice() -> tuple[dict, dict]:
        first = jobs.retry(failed["run_id"])
        second = jobs.retry(failed["run_id"])
        await jobs._TASKS[first["run_id"]]
        return first, second

    first, second = asyncio.run(twice())
    assert first["run_id"] == second["run_id"] and calls == [1]
    jobs._RUNS.clear()
    assert client.post(url, headers=ADMIN).json()["run_id"] == first["run_id"]
    assert calls == [1]
    assert recovery()["jobs"]["rows"] == []
    assert client.post(url, headers=BUYER).status_code == 403


def test_a_finished_job_cannot_be_retried(monkeypatch):
    monkeypatch.setitem(jobs.JOBS, "fixture_job", ("fixture", lambda: {}))
    done = asyncio.run(jobs.run_now("fixture_job"))
    url = f"{BASE}/admin/recovery/jobs"
    assert client.post(f"{url}/{done['run_id']}/retry", headers=ADMIN).status_code == 409
    assert client.post(f"{url}/job_missing/retry", headers=ADMIN).status_code == 404


def test_two_schedulers_share_one_run_per_period(monkeypatch):
    calls = []
    monkeypatch.setitem(jobs.JOBS, "fixture_job", ("fixture", lambda: calls.append(1) or {}))

    async def both():
        return await asyncio.gather(
            jobs.run_period("fixture_job", "p1"), jobs.run_period("fixture_job", "p1")
        )

    results = asyncio.run(both())
    assert sorted(r is None for r in results) == [False, True] and calls == [1]
    jobs._RUNS.clear()
    store.close_all()
    assert asyncio.run(jobs.run_period("fixture_job", "p1")) is None
    assert asyncio.run(jobs.run_period("fixture_job", "p2")) is not None
    assert calls == [1, 1]


def test_scheduled_failures_stop_after_the_retry_limit(monkeypatch):
    calls = []

    def fail():
        calls.append(1)
        raise ConnectionError("down")

    monkeypatch.setitem(jobs.JOBS, "fixture_job", ("fixture", fail))
    for _ in range(jobs.MAX_ATTEMPTS + 2):
        asyncio.run(jobs.run_period("fixture_job", "p1"))
    assert len(calls) == jobs.MAX_ATTEMPTS
    assert len(recovery()["jobs"]["rows"]) == 1


def test_an_abandoned_run_is_shown_as_stalled(monkeypatch):
    monkeypatch.setitem(jobs.JOBS, "fixture_job", ("fixture", lambda: {}))
    old = (datetime.now(UTC) - timedelta(hours=3)).isoformat(timespec="seconds")
    jobs._save({"run_id": "job_old", "job": "fixture_job", "status": "RUNNING", "queued_at": old})
    [row] = recovery()["jobs"]["rows"]
    assert row["status"] == "STALLED" and row["waiting_s"] >= 3 * 3600 - 5


def test_shared_sensor_failure_is_not_reported_as_low_water():
    for farm in ("farm_a", "farm_b"):
        reading(farm, 20, -25)
    [signal] = signals()
    assert signal["kind"] == "shared_sensor_failure" and signal["source"] == "lorawan:ttn"
    assert [f["farm_id"] for f in signal["farms"]] == ["farm_a", "farm_b"]


def test_low_water_needs_a_person_to_confirm_it():
    reading("farm_a", 1, -20)
    [signal] = signals()
    assert signal["kind"] == "low_water_unconfirmed"
    reading("farm_a", 0.5, -21, "manual")
    [signal] = signals()
    assert signal["kind"] == "low_water_confirmed"
    reading("farm_a", 0.1, 4)
    assert signals() == []


def test_confirmed_low_water_stays_visible_inside_a_shared_failure():
    for farm in ("farm_a", "farm_b"):
        reading(farm, 20, 1)
    reading("farm_a", 1, -20, "manual")
    assert {s["kind"] for s in signals()} == {"shared_sensor_failure", "low_water_confirmed"}


def test_old_separate_silences_are_not_joined():
    reading("farm_a", 20, 1)
    reading("farm_b", 60, 1)
    assert [s["kind"] for s in signals()] == ["sensor_failure", "sensor_failure"]


def test_case_has_one_reviewer_and_opening_twice_keeps_one_case():
    for farm in ("farm_a", "farm_b"):
        reading(farm, 20, 1)
    signal = signals()[0]["id"]
    assert open_case(signal, "code:Dee").status_code == 422
    first = open_case(signal).json()
    again = open_case(signal, "code:Second", SECOND).json()
    assert again["id"] == first["id"] and again["reviewer"] == "code:Admin"
    url = f"{BASE}/admin/incidents/{first['id']}"
    move = {"reviewer": "code:Second", "expected_revision": 1, "reason": "shift change"}
    assert client.put(f"{url}/reviewer", headers=ADMIN, json=move).json()["reviewer"] == (
        "code:Second"
    )
    assert client.put(f"{url}/reviewer", headers=ADMIN, json=move).status_code == 409
    assert open_case("missing").status_code == 404


def test_each_farmer_sees_only_their_own_follow_up():
    for farm in ("farm_a", "farm_b"):
        reading(farm, 20, 1)
    case = open_case(signals()[0]["id"]).json()
    open_case(signals()[0]["id"])
    ann, bo = farmer("code-a"), farmer("code-b")
    mine_url, other_url = (f"{BASE}/contracts/{f}/followups" for f in ("farm_a", "farm_b"))
    [mine] = client.get(mine_url, headers=ann).json()["followups"]
    [other] = client.get(other_url, headers=bo).json()["followups"]
    assert mine["title"].startswith("Check the water sensor")
    dumped = json.dumps(mine)
    assert "farm_b" not in dumped and case["id"] not in dumped and "Admin" not in dumped
    assert client.get(other_url, headers=ann).status_code == 403
    done = {"evidence": "Battery changed"}
    url = f"{other_url}/{other['id']}/resolve"
    assert client.post(url, headers=ann, json=done).status_code == 403
    assert client.post(url, headers=bo, json=done).status_code == 200
    [after] = client.get(f"{BASE}/admin/incidents", headers=ADMIN).json()["cases"]
    assert after["followups"]["farm_b"] == {"status": "done", "evidence": "Battery changed"}
    assert after["followups"]["farm_a"]["status"] == "open"
    assert sorted(t["event"] for t in after["timeline"]) == ["farm_replied", "opened"]


def test_case_closes_only_with_new_evidence_from_every_device():
    for farm in ("farm_a", "farm_b"):
        reading(farm, 20, 1)
    case = open_case(signals()[0]["id"]).json()
    url = f"{BASE}/admin/incidents/{case['id']}/resolve"
    done = {"note": "Gateway power restored"}
    reading("farm_a", 0, 1)
    refused = client.post(url, headers=ADMIN, json=done)
    assert refused.status_code == 409 and "farm_b" in refused.json()["detail"]
    reading("farm_b", 0, 1)
    assert client.post(url, headers=SECOND, json=done).status_code == 403
    closed = client.post(url, headers=ADMIN, json=done).json()
    assert closed["status"] == "resolved"
    assert closed["timeline"][-1]["event"] == "resolved"


def test_it_recovery_reads_and_retries_are_in_the_access_audit():
    recovery()
    client.post(f"{BASE}/admin/recovery/jobs/job_missing/retry", headers=ADMIN)
    path = Path(get_settings().data_dir) / "access-audit.jsonl"
    purposes = {e["payload"]["purpose"] for e in get_ledger(path).entries()}
    assert purposes == {
        "GET /admin/recovery",
        "POST /admin/recovery/jobs/{run_id}/retry",
    }


def test_one_broken_section_does_not_hide_the_others(monkeypatch):
    def fail(*_):
        raise OSError("disk")

    monkeypatch.setattr(incidents, "rejected_rows", fail)
    view = recovery()
    assert view["rejected"]["state"] == "unavailable" and view["feeds"]["rows"]


FUEL = {
    "id": "r-1",
    "paddy_id": "F-01",
    "title": "Pump water into F-01",
    "reason": "no_fuel",
    "note": "",
    "reported_at": "2026-12-29T08:00:00+06:30",
}


def test_a_farmer_reports_and_lists_a_blocked_task_on_their_own_farm_only():
    url = f"{BASE}/contracts/farm_a/followups"
    ann, bo = farmer("code-a"), farmer("code-b")
    first = client.post(url, headers=ann, json={**FUEL, "reported_by": "Someone else"})
    assert first.status_code == 200 and first.json()["reported_by"] == "Ann"
    again = client.post(url, headers=ann, json={**FUEL, "id": "r-2"})
    assert again.json()["id"] == "r-1"
    assert [r["id"] for r in client.get(url, headers=ann).json()["followups"]] == ["r-1"]
    assert client.get(url, headers=ADMIN).status_code == 200
    for headers in (bo, BUYER):
        assert client.get(url, headers=headers).status_code == 403
        assert client.post(url, headers=headers, json=FUEL).status_code == 403
    assert client.post(url, headers=ADMIN, json=FUEL).status_code == 403


def test_only_a_manager_closes_a_follow_up_with_evidence():
    url = f"{BASE}/contracts/farm_b/followups"
    bo = farmer("code-b")
    client.post(url, headers=bo, json=FUEL)
    own = f"{BASE}/contracts/farm_a/followups"
    ann = farmer("code-a")
    client.post(own, headers=ann, json=FUEL)
    done = {"evidence": "Fuel arrived"}
    assert client.post(f"{own}/r-1/resolve", headers=ann, json=done).status_code == 403
    assert client.post(f"{url}/r-1/resolve", headers=ADMIN, json=done).status_code == 403
    assert client.post(f"{url}/nope/resolve", headers=bo, json=done).status_code == 404
    assert client.post(f"{url}/r-1/resolve", headers=bo, json={"evidence": " "}).status_code == 422
    assert client.post(f"{url}/r-1/resolve", headers=bo, json=done).json()["resolved_by"] == "Bo"


def test_follow_up_refuses_a_stale_assignment_and_a_time_without_a_zone():
    url = f"{BASE}/contracts/farm_a/followups"
    ann = farmer("code-a")
    stale = {**ann, "X-AgriQuill-Assignment": ann["X-AgriQuill-Assignment"][:-1] + "9"}
    assert client.post(url, headers=stale, json=FUEL).status_code == 403
    naive = {**FUEL, "reported_at": "2026-12-29T08:00:00"}
    assert client.post(url, headers=ann, json=naive).status_code == 422


def test_follow_ups_of_an_unknown_farm_are_not_found():
    get_settings().users = SecretStr(USERS + "; All:code-all:crew,manager")
    url = f"{BASE}/contracts/missing/followups"
    headers = {"X-AgriQuill-Write-Token": "code-all"}
    assert client.get(url, headers=headers).status_code == 404
    assert client.post(url, headers=headers, json=FUEL).status_code == 404


def test_a_sensor_added_to_an_open_case_reaches_the_farm(monkeypatch):
    at = (datetime.now(UTC) - timedelta(hours=20)).isoformat()

    def signal(*devices: str) -> dict:
        farms = [{"farm_id": "farm_a", "devices": list(devices)}]
        kind = "shared_sensor_failure"
        return {"id": devices[-1], "kind": kind, "source": None, "since": at, "farms": farms}

    monkeypatch.setattr(incidents, "signals", lambda: [signal("d1"), signal("d1", "d2")])
    for wanted in ("d1", "d2", "d2"):
        case = incidents.open_case(wanted, "code:Admin", "code:Admin", {"code:Admin"})
    rows = followups.listing("farm_a")
    assert sorted(r["title"] for r in rows) == [
        "Check the water sensor: d1",
        "Check the water sensor: d2",
    ]
    first = next(r for r in rows if r["title"].endswith("d1"))
    followups.resolve("farm_a", first["id"], "Battery changed", "Ann")
    [case] = incidents.cases()
    assert case["followups"]["farm_a"] == {"status": "open", "evidence": "Battery changed"}


def test_field_cases_never_load_a_whole_sensor_history(monkeypatch):
    for hours in range(20, 30):
        reading("farm_a", hours, 1)
    reading("farm_b", 60, 1)

    def whole_history(*_args):
        raise AssertionError("the whole history was read")

    monkeypatch.setattr(telemetry, "series", whole_history)
    assert [s["kind"] for s in signals()] == ["sensor_failure", "sensor_failure"]


def stored_case(change) -> str:
    for farm in ("farm_a", "farm_b"):
        reading(farm, 20, 1)
    case = open_case(signals()[0]["id"]).json()["id"]
    incidents._STORE.update("incident", case, change, "test")
    return case


def test_a_farm_that_was_never_asked_is_shown_as_not_sent():
    def lose(old: dict) -> dict:
        return {**old, "followups": {"farm_a": old["followups"]["farm_a"]}}

    stored_case(lose)
    [case] = incidents.cases()
    assert case["followups"]["farm_b"] == {"status": "missing", "evidence": None}
    assert case["followups"]["farm_a"]["status"] == "open"
    open_case(signals()[0]["id"])
    [case] = incidents.cases()
    assert case["followups"]["farm_b"]["status"] == "open"
    assert len(followups.listing("farm_b")) == 1


def test_a_case_saved_before_sensors_had_their_own_tasks_still_opens():
    def older(old: dict) -> dict:
        ids = {farm: next(iter(sent.values())) for farm, sent in old["followups"].items()}
        return {**old, "followups": ids}

    stored_case(older)
    [case] = incidents.cases()
    assert {r["status"] for r in case["followups"].values()} == {"open"}
    open_case(signals()[0]["id"])
    assert len(followups.listing("farm_a")) == 1


def test_a_farm_added_by_someone_else_keeps_its_task():
    for farm in ("farm_a", "farm_b"):
        reading(farm, 20, 1)
    case = open_case(signals()[0]["id"]).json()["id"]
    stored = incidents._STORE.get("incident", case)["payload"]
    behind = {**stored, "followups": {}, "farms": [stored["farms"][0]]}
    after = incidents._issue(behind)
    assert set(after["followups"]) == {"farm_a", "farm_b"}
