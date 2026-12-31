import importlib.util
from datetime import date, timedelta
from pathlib import Path

import httpx
import pytest

from agriquill.data import flood, rivers


@pytest.fixture(autouse=True)
def _fresh_cache(monkeypatch):
    kept: dict[tuple[str, str], dict] = {}

    class Memory:
        def get(self, source, key):
            return kept.get((source, key))

        def put(self, source, key, payload, *_):
            kept[(source, key)] = {
                "payload": payload,
                "stale": False,
                "retrieved_at": "2026-08-01T00:00:00+00:00",
            }

    monkeypatch.setattr(flood, "_CACHE", Memory())
    monkeypatch.setattr(flood, "log_fetch", lambda *_: None)
    return kept


def _client(flow_of, calls=None):
    def answer(request: httpx.Request) -> httpx.Response:
        if calls is not None:
            calls.append(request)
        cells = request.url.params["latitude"].split(",")
        body = []
        for i, _ in enumerate(cells):
            flows = flow_of(rivers.STATIONS[i])
            days = [f"2026-08-{d:02d}" for d in range(1, len(flows[0]) + 1)]
            daily = {"time": days, "river_discharge": flows[0]}
            daily |= {f"river_discharge_member{n:02d}": m for n, m in enumerate(flows[1:], 1)}
            body.append({"daily": daily})
        return httpx.Response(200, json=body)

    return httpx.Client(transport=httpx.MockTransport(answer))


def test_every_station_has_an_ordered_pair_of_flood_flows_from_enough_years():
    assert len(rivers.STATIONS) == 17
    for s in rivers.STATIONS:
        assert 0 < s["watch"] < s["high"], s["id"]
        assert s["years"] >= flood.MIN_YEARS
        assert 92 < s["lon"] < 102 and 9 < s["lat"] < 29


def test_the_level_follows_the_chance_of_passing_each_line():
    def flows(s):
        if s["id"] == "pyay":
            return [[s["high"] * 1.1] * 3] * 4
        if s["id"] == "monywa":
            return [[1.0, (s["watch"] + s["high"]) / 2, 1.0], *[[1.0] * 3] * 1]
        return [[s["watch"] * 0.25] * 3] * 4

    out = rivers.outlook(_client(flows))
    by = {s["id"]: s for s in out["stations"]}
    assert by["pyay"]["level"] == "high" and by["pyay"]["first_date"] == "2026-08-01"
    assert by["monywa"]["level"] == "watch" and by["monywa"]["first_date"] == "2026-08-02"
    assert by["hinthada"]["level"] == "low" and by["hinthada"]["first_date"] is None
    assert by["hinthada"]["now_pct"] == 25
    assert out["level"] == "high"


def test_a_failed_forecast_is_unknown_and_never_low():
    def down(_request):
        raise httpx.ConnectError("offline")

    out = rivers.outlook(httpx.Client(transport=httpx.MockTransport(down)))
    assert {s["level"] for s in out["stations"]} == {"unknown"}
    assert out["level"] == "unknown"
    assert out["missing"]


def test_a_station_without_flows_does_not_hide_behind_the_others():
    out = rivers.outlook(
        _client(lambda s: [[None] * 3] * 4 if s["id"] == "bago" else [[s["watch"] * 0.1] * 3] * 4)
    )
    by = {s["id"]: s for s in out["stations"]}
    assert by["bago"]["level"] == "unknown" and by["bago"]["now_pct"] is None
    assert by["pyay"]["level"] == "low"
    assert out["level"] == "low" and out["unknown"] == 1


def test_one_forecast_serves_every_viewer():
    calls: list[httpx.Request] = []
    client = _client(lambda s: [[1.0] * 3] * 4, calls)
    rivers.outlook(client)
    rivers.outlook(client)
    assert len(calls) == 1


def test_the_2015_replay_uses_the_official_readings():
    by = {s["id"]: s for s in rivers.STATIONS}
    assert (by["pyay"]["gauge_2015_cm"], by["pyay"]["danger_cm"]) == (2962, 2900)
    over = {s["id"] for s in rivers.STATIONS if s["gauge_2015_cm"] > s["danger_cm"]}
    assert over == {"nyaung_oo", "magway", "pyay", "hinthada", "madauk", "hpa_an"}


def test_the_published_check_can_be_recomputed_from_the_official_readings():
    path = Path(__file__).resolve().parents[1] / "scripts" / "build_mm_rivers.py"
    spec = importlib.util.spec_from_file_location("build_mm_rivers", path)
    assert spec and spec.loader
    build = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(build)
    assert build.check({s["id"]: s["high"] for s in rivers.STATIONS}) == rivers.CHECK
    assert rivers.CHECK["over"] >= 20
    for s in rivers.STATIONS:
        assert s["watch"] == round(s["high"] * flood.WATCH_SHARE)


def _farm(share_of_two_year_flow: float) -> dict:
    """A farm beside a river whose forecast holds steady at a share of its 2-year flood flow."""
    days, flows = [], []
    for year in range(1984, 2025):
        for n in range(365):
            days.append(str(date(year, 1, 1) + timedelta(days=n)))
            flows.append(1000.0 + 10 * (year % 13) if n == 220 else 100.0)
    fit = flood.gumbel_fit([m["max"] for m in flood.annual_maxima(days, flows)])
    ahead = flood.return_level(fit, 2) * share_of_two_year_flow

    def answer(request: httpx.Request) -> httpx.Response:
        if "elevation" in str(request.url):
            return httpx.Response(200, json={"elevation": [5.0]})
        if "ensemble" in request.url.params:
            daily = {"time": ["2026-08-01", "2026-08-02"], "river_discharge": [ahead] * 2}
        else:
            daily = {"time": days, "river_discharge": flows}
        return httpx.Response(200, json=[{"daily": daily}] * 5)

    ring = [[17.0, 95.0], [17.0, 95.01], [17.01, 95.01], [17.0, 95.0]]
    client = httpx.Client(transport=httpx.MockTransport(answer))
    return flood.site_risk(ring, None, 120, client)


@pytest.mark.parametrize(("share", "level"), [(0.5, "low"), (0.8, "watch"), (1.05, "high")])
def test_a_farm_page_warns_at_the_same_lines_as_the_river_map(share, level):
    out = _farm(share)
    assert out["level"] == level
    assert out["flood_date"] == (None if level == "low" else "2026-08-01")
    assert out["advice"]["action"] == ("none" if level == "low" else "protect")
    levels = out["main"]["levels"]
    assert levels["watch"] == pytest.approx(levels["high"] * flood.WATCH_SHARE, rel=0.01)


def test_the_farm_outlook_gives_each_day_as_a_share_of_the_flood_line():
    river = _farm(0.8)["river"]
    assert river["watch_pct"] == 75
    assert [d["date"] for d in river["days"]] == ["2026-08-01", "2026-08-02"]
    assert river["days"][0]["likely"] == river["days"][0]["could"] == 80


def test_the_daily_outlook_separates_what_is_likely_from_what_could_happen():
    members = {f"m{i}": [float(i * 10), None] for i in range(1, 11)}
    days = flood.daily_share(["2026-08-01", "2026-08-02"], members, 100.0)
    assert days == [{"date": "2026-08-01", "likely": 50, "could": 90}]
