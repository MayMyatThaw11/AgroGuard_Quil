import hashlib
import json

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from agriquill.api import benchmarks as api


@pytest.fixture
def release(tmp_path, monkeypatch):
    path = tmp_path / "snapshot.json"
    row = dict(
        benchmark_id="sample",
        crop_name="Paddy",
        crop_id="paddy",
        region_id="A",
        reporting_period="2024-2025",
        season="unspecified",
        yield_tonnes_per_ha=3,
    )
    payload = dict(schema=1, rows={"sample": row}, metrics=[], runs=[], floods={})
    path.write_text(json.dumps(payload), encoding="utf8")
    monkeypatch.setattr(api, "SNAPSHOT", path)
    monkeypatch.setattr(api, "VERSION", hashlib.sha256(path.read_bytes()).hexdigest())
    app = FastAPI()
    app.include_router(api.router)
    return TestClient(app)


def test_exact_record_and_conflicting_filters(release):
    response = release.get("/regional/benchmarks?benchmark_id=sample").json()
    assert response["rows"] == [api.resolve("sample", response["version"])]
    assert response["coverage"] == 1
    for query in ("region_id=B", "crop_id=maize", "reporting_period=2020", "season=winter"):
        result = release.get("/regional/benchmarks?" + query).json()
        assert result["coverage"] == 0 and result["reason"] and not result["rows"]


def test_changed_revision(release):
    with pytest.raises(HTTPException) as error:
        api.resolve("sample", "old")
    assert error.value.status_code == 409


def test_broken_and_missing_snapshot(release):
    assert release.get("/regional/benchmarks").status_code == 200
    api.SNAPSHOT.write_text("{}")
    assert release.get("/regional/benchmarks").status_code == 503
    api.SNAPSHOT.unlink()
    assert release.get("/regional/benchmarks").status_code == 503


@pytest.mark.skipif(not api.SNAPSHOT.exists(), reason="Local research archive unavailable")
def test_reviewed_release():
    result = api.benchmarks()
    assert len(result["regions"]) == 15 and "Tanintharyi" not in result["floods"]
    row = api.resolve("Ayeyarwady/paddy/2024-2025/unspecified", result["version"])
    assert row["source_page"] == 106
    assert row["yield_tonnes_per_ha"] == pytest.approx(9953729 * 1.016 / (5124596 * 0.4047))
    assert len(api.snapshot()["rows"]) == 3143


def test_nearest_earlier_scoped_signed_and_gaps(release, monkeypatch):
    data = json.loads(api.SNAPSHOT.read_text())
    current = data["rows"]["sample"]
    for name, overrides in {
        "earlier": dict(reporting_period="2021-2022", yield_tonnes_per_ha=4),
        "older": dict(reporting_period="2017-2018", yield_tonnes_per_ha=1),
        "future": dict(reporting_period="2025-2026", yield_tonnes_per_ha=9),
        "other_crop": dict(crop_id="maize", reporting_period="2023-2024"),
        "other_region": dict(region_id="B", reporting_period="2023-2024"),
        "other_season": dict(season="winter", reporting_period="2023-2024"),
    }.items():
        data["rows"][name] = dict(current, **dict(overrides, benchmark_id=name))
    api.SNAPSHOT.write_text(json.dumps(data))
    monkeypatch.setattr(api, "VERSION", hashlib.sha256(api.SNAPSHOT.read_bytes()).hexdigest())
    response = release.get("/regional/benchmarks?benchmark_id=sample").json()
    comparison = response["comparisons"]["sample"]
    assert comparison["previous"]["benchmark_id"] == "earlier"
    assert comparison["previous"]["version"] == response["version"]
    assert comparison["change_tonnes_per_ha"] == -1
    assert comparison["reason"] is None
    data["rows"]["duplicate"] = dict(data["rows"]["earlier"], benchmark_id="duplicate")
    ambiguous = api.historical_change(current, list(data["rows"].values()))
    assert ambiguous["change_tonnes_per_ha"] is None
    assert ambiguous["reason"] == "ambiguous_earlier_records"


def test_missing_earlier_record_is_not_zero(release):
    comparison = release.get("/regional/benchmarks").json()["comparisons"]["sample"]
    assert comparison == dict(previous=None, change_tonnes_per_ha=None, reason="no_earlier_record")


@pytest.mark.parametrize("value, expected", [(2, 1), (3, 0), (4, -1)])
def test_historical_change_direction(value, expected):
    current = dict(
        region_id="A",
        crop_id="paddy",
        season="unspecified",
        reporting_period="2024-2025",
        yield_tonnes_per_ha=3,
    )
    previous = dict(current, reporting_period="2020-2021", yield_tonnes_per_ha=value)
    assert api.historical_change(current, [previous, current])["change_tonnes_per_ha"] == expected


@pytest.mark.skipif(not api.SNAPSHOT.exists(), reason="Local research archive unavailable")
def test_recount_prior_matches_on_the_reviewed_release():
    rows = list(api.snapshot()["rows"].values())
    scopes = {}
    for row in rows:
        scopes.setdefault((row["region_id"], row["crop_id"], row["season"]), []).append(row)
    changes = [
        (row, api.historical_change(row, group)) for group in scopes.values() for row in group
    ]
    matched = [(row, c["previous"]) for row, c in changes if c["previous"]]
    long_gaps = [
        1
        for row, previous in matched
        if int(row["reporting_period"][:4]) - int(previous["reporting_period"][:4]) > 1
    ]
    assert (len(rows), len(matched), len(rows) - len(matched)) == (3143, 2678, 465)
    assert len(long_gaps) == 71
    assert len({row["crop_id"] for row in rows}) == 41
