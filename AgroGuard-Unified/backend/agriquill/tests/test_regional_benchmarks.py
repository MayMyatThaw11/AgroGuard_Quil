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
