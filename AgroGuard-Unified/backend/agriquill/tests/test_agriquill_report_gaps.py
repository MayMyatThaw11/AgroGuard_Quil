import sqlite3
import threading
import time
from collections.abc import Iterator
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta, timezone
from pathlib import Path

import httpx
import pytest

from agriquill import cache, store, telemetry
from agriquill.config import get_settings
from agriquill.data import weather

START = datetime(2026, 7, 1, tzinfo=UTC)
END = START + timedelta(hours=72)
DEVICE = "gateway-1-tube"
METRIC = "water_depth_cm"


@pytest.fixture(autouse=True)
def isolated(tmp_path: Path) -> Iterator[None]:
    settings = get_settings()
    saved = settings.data_dir, settings.ledger_path
    store.close_all()
    settings.data_dir = str(tmp_path)
    settings.ledger_path = str(tmp_path / "ledger.jsonl")
    yield
    store.close_all()
    settings.data_dir, settings.ledger_path = saved


def send(slots, source: str = "lorawan:ttn", late_s: int = 0) -> None:
    for slot in slots:
        at = START + timedelta(minutes=15 * slot, seconds=late_s)
        telemetry.ingest(DEVICE, at.isoformat(), {METRIC: 3 + slot % 5}, source)


def seen() -> dict:
    return telemetry.report_gaps(DEVICE, METRIC, START, END)


def test_a_full_buffer_accounts_for_288_reports_over_72_hours():
    send(range(288))
    assert seen() == {"expected": 288, "received": 288, "missing": 0, "gaps": []}


def test_missing_reports_are_shown_as_intervals_and_a_late_backfill_closes_them():
    send(s for s in range(288) if not 100 <= s < 110 and s < 286)
    out = seen()
    assert (out["received"], out["missing"]) == (276, 12)
    assert [g["missing"] for g in out["gaps"]] == [10, 2]
    assert out["gaps"][0]["from"] == (START + timedelta(minutes=15 * 99)).isoformat()
    assert out["gaps"][0]["to"] == (START + timedelta(minutes=15 * 110)).isoformat()
    send(range(100, 110))
    assert [g["missing"] for g in seen()["gaps"]] == [2]


def test_repeats_clock_drift_and_hand_readings_do_not_hide_or_invent_a_gap():
    send(range(0, 288, 2), late_s=20)
    send(range(1, 288, 2))
    send(range(50))
    assert seen()["missing"] == 0
    store.close_all()
    get_settings().data_dir += "-second"
    send(range(280))
    send(range(280, 288), source="manual")
    assert seen()["missing"] == 8


def test_a_backfilled_reading_never_renews_or_replaces_the_newest_one():
    now = datetime.now(UTC)
    telemetry.ingest(DEVICE, (now - timedelta(hours=10)).isoformat(), {METRIC: 9.0}, "lorawan:ttn")
    telemetry.ingest(DEVICE, (now - timedelta(hours=70)).isoformat(), {METRIC: 1.0}, "lorawan:ttn")
    assert telemetry.latest(DEVICE, METRIC)["value"] == 9.0
    state = telemetry.health(DEVICE, METRIC)
    assert state["status"] == "attention" and "stale" in state["issues"][0]


def answer(rain: float) -> httpx.Response:
    hours = [f"2026-07-01T{h:02d}:00" for h in range(24)]
    return httpx.Response(
        200,
        json={
            "utc_offset_seconds": 23400,
            "hourly_units": {
                "time": "iso8601",
                "temperature_2m": "°C",
                "precipitation": "mm",
                "wind_speed_10m": "m/s",
                "relative_humidity_2m": "%",
                "shortwave_radiation": "W/m²",
            },
            "hourly": {
                "time": hours,
                **{
                    name: [rain if name == "precipitation" else 20.0] * 24
                    for name in weather.HOURLY
                },
            },
        },
    )


def test_a_slow_old_forecast_cannot_replace_a_newer_one(monkeypatch):
    key = "16.7:95.6:14:8"

    def slow(request: httpx.Request) -> httpx.Response:
        newer = weather.parse_hourly(answer(5.0).json())
        weather._RECORDS.put("openmeteo_hourly", key, newer, "other-server", "new", 3600)
        return answer(1.0)

    with httpx.Client(transport=httpx.MockTransport(slow)) as client:
        out = weather.fetch_hourly(16.7, 95.6, client=client)
    kept = weather._RECORDS.get("openmeteo_hourly", key)
    assert kept["sha256"] == "new" and kept["payload"]["hourly"]["precipitation"][0] == 5.0
    assert out["hourly"]["precipitation"][0] == 5.0


def test_many_farms_in_one_place_make_one_forecast_request():
    requests: list[str] = []
    running: list[int] = []
    peak: list[int] = []
    gate = threading.Lock()

    def provider(request: httpx.Request) -> httpx.Response:
        with gate:
            requests.append(str(request.url))
            running.append(1)
            peak.append(len(running))
        time.sleep(0.05)
        with gate:
            running.pop()
        return answer(4.0)

    with (
        httpx.Client(transport=httpx.MockTransport(provider)) as client,
        ThreadPoolExecutor(24) as pool,
    ):
        outs = list(
            pool.map(
                lambda i: weather.fetch_hourly(16.7 + (i % 3) * 0.1, 95.6, client=client),
                range(48),
            )
        )
    assert len(requests) == 3 and len(set(requests)) == 3 and max(peak) <= 3
    assert {out["hourly"]["precipitation"][0] for out in outs} == {4.0}


def test_an_outage_is_asked_about_once_and_the_old_issue_keeps_its_own_time(monkeypatch):
    requests: list[int] = []
    status = [200]

    def provider(_: httpx.Request) -> httpx.Response:
        requests.append(status[0])
        return answer(4.0) if status[0] == 200 else httpx.Response(503)

    clock = [1000.0]
    monkeypatch.setattr(cache, "monotonic", lambda: clock[0])
    with httpx.Client(transport=httpx.MockTransport(provider)) as client:
        first = weather.fetch_hourly(16.7, 95.6, client=client)
        with weather._RECORDS.transaction() as tx:
            tx.conn.execute("UPDATE records SET expires_at = 1 WHERE source = 'openmeteo_hourly'")
        status[0] = 503
        during = [weather.fetch_hourly(16.7, 95.6, client=client) for _ in range(20)]
        assert requests == [200, 503]
        assert all(out["stale"] and "unavailable" in out["stale_reason"] for out in during)
        assert len({out["source"]["retrieved_at"] for out in during}) == 1
        assert during[0]["source"]["sha256"] == first["source"]["sha256"]
        status[0] = 200
        clock[0] += cache.FAILURE_HOLD_S + 1
        assert weather.fetch_hourly(16.7, 95.6, client=client)["stale"] is False
        assert requests == [200, 503, 200]


def test_an_unreadable_weather_cache_blocks_neither_weather_nor_a_field_reading(tmp_path):
    (tmp_path / "cache.sqlite").write_bytes(b"not a database" * 100)
    with httpx.Client(transport=httpx.MockTransport(lambda _: answer(2.0))) as client:
        out = weather.fetch_hourly(16.7, 95.6, client=client)
    assert out["hourly"]["precipitation"][0] == 2.0 and out["stale"] is False
    telemetry.ingest(DEVICE, datetime.now(UTC).isoformat(), {METRIC: 4.0}, "manual")
    assert telemetry.latest(DEVICE, METRIC)["value"] == 4.0


def test_an_unreadable_record_store_is_still_an_error(tmp_path):
    (tmp_path / "contracts.sqlite").write_bytes(b"not a database" * 100)
    with pytest.raises(sqlite3.DatabaseError):
        store.RecordCache("contracts.sqlite").get("contract", "farm_a")


def test_daily_means_follow_the_farm_day_across_yangon_midnight():
    offset = 23400
    local = timezone(timedelta(seconds=offset))
    midnight = datetime.now(local).replace(hour=0, minute=0, second=0, microsecond=0)
    for moment, value in (
        (midnight - timedelta(days=1, minutes=10), 2.0),
        (midnight - timedelta(days=1) + timedelta(minutes=10), 8.0),
    ):
        telemetry.ingest(DEVICE, moment.isoformat(), {METRIC: value}, "lorawan:ttn")
    assert telemetry.daily_means(DEVICE, METRIC, 3, offset) == [2.0, 8.0, None]
    late = midnight - timedelta(days=1) + timedelta(hours=9)
    telemetry.ingest(DEVICE, late.isoformat(), {METRIC: 4.0}, "lorawan:ttn")
    assert telemetry.daily_means(DEVICE, METRIC, 3, offset) == [2.0, 6.0, None]
