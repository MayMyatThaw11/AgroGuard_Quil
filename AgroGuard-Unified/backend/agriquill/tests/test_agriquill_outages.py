import asyncio
import sqlite3
from datetime import UTC, datetime
from pathlib import Path

import pytest

from agriquill import incidents, obs, outages, store, telemetry
from tests.test_agriquill_recovery import ADMIN, BASE, clean, client, recovery

__all__ = ["clean"]


def at(clock: str) -> float:
    return datetime.fromisoformat(f"2026-12-01T{clock}:00+00:00").timestamp()


def down(path: str, start: str, end: str, verified: bool = True) -> dict:
    return {"path": path, "started": at(start), "ended": at(end), "verified": verified}


def show(value: float) -> str:
    return datetime.fromtimestamp(value, UTC).strftime("%H:%M")


def clock(path: str, end: str, *rows: dict) -> tuple[str, int, int, bool]:
    found = outages.wait(path, at("08:00"), at(end), rows)
    return (
        show(found["adjusted_deadline"]),
        found["waited_s"] // 60,
        found["counted_s"] // 60,
        found["late"],
    )


def test_both_paths_down_for_an_hour_moves_both_deadlines_by_an_hour():
    rows = [down("records", "08:00", "09:00"), down("photos", "08:00", "09:00")]
    assert clock("records", "09:30", *rows) == ("09:30", 90, 30, False)
    assert clock("photos", "15:00", *rows) == ("15:00", 420, 360, False)


def test_a_photo_outage_gives_no_extra_time_for_readings():
    rows = [down("photos", "08:10", "08:30")]
    assert clock("records", "08:31", *rows) == ("08:30", 31, 31, True)
    assert clock("photos", "14:20", *rows) == ("14:20", 380, 360, False)


def test_overlapping_reports_of_one_outage_pause_the_clock_once():
    rows = [down("records", "08:05", "08:15"), down("records", "08:10", "08:20")]
    assert clock("records", "08:45", *rows) == ("08:45", 45, 30, False)
    assert clock("records", "08:45", *rows, *rows) == ("08:45", 45, 30, False)
    assert clock("photos", "14:00", *rows) == ("14:00", 360, 360, False)


def test_unverified_time_and_outages_after_a_missed_deadline_do_not_count():
    assert clock("records", "08:31", down("records", "08:05", "08:15", False))[3] is True
    assert clock("records", "09:30", down("records", "08:40", "09:20")) == ("08:30", 90, 90, True)


def test_only_uploads_can_be_paused():
    for other in ("recovery", "dashboard"):
        with pytest.raises(KeyError):
            outages.wait(other, at("08:00"), at("08:10"), [])


def test_a_failed_photo_store_is_found_without_blaming_readings(monkeypatch):
    def full(_data: bytes) -> str:
        raise OSError("disk full")

    outages.check(at("08:00"))
    with monkeypatch.context() as broken:
        broken.setattr(telemetry, "save_photo", full)
        outages.check(at("08:01"))
        outages.check(at("08:02"))
        assert [(p["path"], p["state"]) for p in outages.paths(at("08:02"))] == [
            ("records", "working"),
            ("photos", "down"),
        ]
    outages.check(at("08:03"))
    [row] = outages.history(0)
    assert (row["path"], show(row["started"]), show(row["ended"])) == ("photos", "08:01", "08:03")
    assert row["verified"] is True


def test_one_failed_check_needs_a_second_sign_before_it_is_verified(monkeypatch):
    def fail(_data: bytes) -> str:
        raise OSError("disk full")

    monkeypatch.setattr(telemetry, "save_photo", fail)
    outages.check(at("08:01"))
    assert outages.history(0)[0]["verified"] is False
    obs.record_request("PUT", f"{BASE}/telemetry/readings/photo", 500, 3, "r")
    outages.check(at("08:01") + 1)
    assert outages.history(0)[0]["failed_uploads"] == 1


def test_time_the_server_was_switched_off_is_recorded_when_it_returns():
    outages.check(at("08:00"))
    store.close_all()
    outages.check(at("08:30"))
    rows = outages.history(0)
    assert [(r["path"], show(r["started"]), show(r["ended"])) for r in rows] == [
        ("photos", "08:01", "08:30"),
        ("records", "08:01", "08:30"),
    ]
    assert all(r["verified"] and r["cause"] == "no_check" for r in rows)
    outages.check(at("08:31"))
    outages.check(at("08:31"))
    assert len(outages.history(0)) == 2


def test_checks_leave_nothing_in_farm_records():
    outages.check(at("08:00"))
    conn, _ = telemetry._conn()
    for table in ("readings", "field_readings", "field_receipts", "audit_work"):
        assert conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0] == 0
    assert list(store.data_path("evidence").iterdir()) == []
    assert recovery()["rejected"]["rows"] == []


def test_recovery_view_keeps_the_original_time_beside_the_adjusted_one():
    telemetry.ingest(
        "farm_a-F-01-tube",
        "2026-12-01T07:59:00+00:00",
        {"water_depth_cm": 3},
        "manual",
        reporter="Secret Name",
        event="private-event-key",
        submission_id="phone-entry-1",
        photo_pending=True,
    )
    now = datetime.now(UTC).timestamp()
    outages.note("photos", True, now - 100)
    outages.note("photos", False, now - 60)
    outages.note("photos", False, now - 30)
    view = client.get(f"{BASE}/admin/recovery", headers=ADMIN).json()["uploads"]
    assert view["state"] == "ok"
    assert {p["path"]: p["state"] for p in view["rows"]} == {
        "records": "not_checked",
        "photos": "down",
    }
    [outage] = view["outages"]
    repair = datetime.fromisoformat(outage["repair_due"])
    assert (repair - datetime.fromisoformat(outage["started"])).total_seconds() == 3600
    assert outage["ended"] is None and outage["verified"] is True
    [photo] = view["photos_waiting"]
    assert photo["farm_id"] == "farm_a" and photo["late"] is False
    assert photo["deadline"] < photo["adjusted_deadline"]
    assert "Secret Name" not in str(view) and "private-event-key" not in str(view)


def test_a_broken_monitor_store_does_not_hide_the_rest_of_recovery(monkeypatch):
    def fail(*_):
        raise sqlite3.OperationalError("locked")

    monkeypatch.setattr(outages, "paths", fail)
    view = recovery()
    assert view["uploads"]["state"] == "unavailable" and view["feeds"]["rows"]


def test_the_running_server_checks_uploads_by_itself():
    async def once() -> None:
        task = asyncio.create_task(outages.watch())
        for _ in range(100):
            await asyncio.sleep(0.05)
            if outages.paths()[0]["state"] == "working":
                break
        task.cancel()
        await asyncio.gather(task, return_exceptions=True)

    asyncio.run(once())
    assert [p["state"] for p in outages.paths()] == ["working", "working"]
    assert incidents.recovery([])["uploads"]["outages"] == []
    assert Path(store.data_path("service.sqlite")).exists()
