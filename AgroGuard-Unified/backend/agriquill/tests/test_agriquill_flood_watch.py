import threading

import pytest
from pydantic import SecretStr

from agriquill import floods, live
from agriquill.config import get_settings
from agriquill.ledger import get_ledger
from tests.test_agriquill_farm_access import ANN, BASE, BEN, A, B, client, two_farms  # noqa: F401
from tests.test_agriquill_recovery import farmer

MAY = {"X-AgriQuill-Write-Token": "code-m"}
LEVELS = {A: "high", B: "low"}


@pytest.fixture(autouse=True)
def outlooks(two_farms, monkeypatch: pytest.MonkeyPatch) -> None:  # noqa: F811
    get_settings().users = SecretStr("Ann:code-a:farmer:farm_a; Ben:code-b:buyer; May:code-m:it")
    floods.clear()

    def risk(farm: str) -> dict:
        level = LEVELS.get(farm, "unknown")
        parcels = [{"id": "F-01", "advice": {"action": "protect", "text": "x"}, "planting": None}]
        return {
            "farm_id": farm,
            "level": level,
            "flood_date": "2027-01-06" if level == "high" else None,
            "parcels": parcels,
            "missing": [],
            "main": {"lat": 16.7},
        }

    monkeypatch.setattr(live, "risk", risk)


def tick(*done: str, farm: str = A, headers: dict | None = None):
    headers = headers or farmer("code-a")
    url = f"{BASE}/contracts/{farm}/flood-ready"
    return client.put(url, json={"done": list(done)}, headers=headers)


def board() -> dict:
    return client.get(f"{BASE}/admin/floods", headers=MAY).json()


def test_it_sees_a_warned_farm_before_and_after_the_farmer_acts() -> None:
    [row] = board()["farms"]
    assert (row["farm_id"], row["level"], row["flood_date"]) == (A, "high", "2027-01-06")
    assert row["ready"] is None
    assert tick().status_code == 200
    assert board()["farms"][0]["ready"]["done"] == []
    assert tick("drains").json()["done"] == ["drains"]
    ready = board()["farms"][0]["ready"]
    assert (ready["done"], ready["by"]) == (["drains"], "Ann")
    assert tick().json()["done"] == []


def test_the_farmer_gets_their_ticks_back_on_another_phone() -> None:
    url = f"{BASE}/contracts/{A}/risk"
    assert client.get(url, headers=ANN).json()["ready"] is None
    tick("seed", "drains", "seed")
    assert client.get(url, headers=ANN).json()["ready"]["done"] == ["drains", "seed"]


def test_ticks_belong_to_one_farm_and_only_it_sees_every_farm() -> None:
    assert tick("drains", farm=B).status_code == 403
    assert tick("drains", headers=BEN).status_code == 403
    assert tick("drains", headers=MAY).status_code == 403
    assert tick("everything").status_code == 422
    for headers in (ANN, BEN):
        assert client.get(f"{BASE}/admin/floods", headers=headers).status_code == 403
    assert board()["farms"][0]["ready"] is None


def test_a_farm_without_an_outlook_is_named_never_dropped() -> None:
    out = board()
    assert set(out["unknown"]) == (set(live.contract_farms()) | set(live.SEEDS)) - {A, B}


def test_a_slow_forecast_does_not_hold_up_the_desk(monkeypatch) -> None:
    gate = threading.Event()
    known = live.risk
    monkeypatch.setattr(live, "risk", lambda farm: gate.wait(20) and known(farm))
    monkeypatch.setattr(floods, "WAIT_S", 0.2)
    try:
        assert A in board()["unknown"]
    finally:
        gate.set()


def test_ticks_from_an_earlier_flood_do_not_count(monkeypatch) -> None:
    monkeypatch.setattr(floods, "now_iso", lambda: "2026-10-01T00:00:00+00:00")
    tick("drains")
    monkeypatch.undo()
    assert floods.ready(A) is None


def test_each_change_is_recorded_once_with_the_person() -> None:
    for _ in range(2):
        tick("drains")
    entries = get_ledger(get_settings().ledger_path).entries()
    seen = [e["payload"] for e in entries if e["kind"] == "flood_ready"]
    assert [(p["farm_id"], p["done"], p["by"]) for p in seen] == [(A, ["drains"], "Ann")]


def test_only_the_declared_fields_leave_the_server(monkeypatch) -> None:
    known = floods.board
    monkeypatch.setattr(
        floods,
        "board",
        lambda: {**known(), "farms": [{**f, "lat": 16.7} for f in known()["farms"]]},
    )
    [row] = board()["farms"]
    assert set(row) == {"farm_id", "level", "flood_date", "parcels", "missing", "ready"}
    assert set(tick("drains").json()) == {"farm_id", "done", "by", "at"}


def test_a_farmer_reads_live_weather_at_their_own_farm_only(monkeypatch) -> None:
    asked = []
    monkeypatch.setattr(
        "agriquill.api.main.fetch_current",
        lambda lat, lon: asked.append((lat, lon)) or {"current": {"wind_speed_10m": 6.0}},
    )
    url = f"{BASE}/contracts/{A}/weather"
    reply = client.get(url, headers=ANN)
    assert reply.status_code == 200 and reply.json()["current"]["wind_speed_10m"] == 6.0
    assert asked == [(16.7, 95.6)]
    assert client.get(f"{BASE}/contracts/{B}/weather", headers=ANN).status_code == 403
    assert client.get(url, headers=BEN).status_code == 403
    assert asked == [(16.7, 95.6)]
