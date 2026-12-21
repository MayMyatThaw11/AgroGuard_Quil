import hashlib
import json
from collections.abc import Iterable
from functools import lru_cache
from pathlib import Path

from fastapi import APIRouter, HTTPException

router = APIRouter()
SNAPSHOT = Path.home() / "AgriQillData" / "regional-v1.json"
VERSION = "4711c39165d1ad6e5ce99bc09f5d998122675535acee42451dafdd230198c069"


@lru_cache(maxsize=1)
def _load(path: Path, mtime: int, size: int, version: str) -> dict:
    payload = path.read_bytes()
    if hashlib.sha256(payload).hexdigest() != version:
        raise ValueError("Unverified release")
    data = json.loads(payload)
    if data["schema"] != 1:
        raise ValueError("Unsupported release")
    rows = data["rows"].values()
    data.update(
        regions=sorted({r["region_id"] for r in rows}),
        crops={r["crop_id"]: r["crop_name"] for r in rows},
        periods=sorted({r["reporting_period"] for r in rows}, reverse=True),
    )
    return data


def snapshot() -> dict:
    try:
        stat = SNAPSHOT.stat()
        return _load(SNAPSHOT, stat.st_mtime_ns, stat.st_size, VERSION)
    except (OSError, ValueError, KeyError, TypeError) as exc:
        raise HTTPException(503, "Regional snapshot unavailable or unverified") from exc


def resolve(benchmark_id: str, version: str) -> dict:
    row = snapshot()["rows"].get(benchmark_id)
    if version != VERSION or not row:
        raise HTTPException(409, "Review regional benchmark again")
    return dict(row, version=VERSION)


def historical_change(row: dict, records: Iterable[dict]) -> dict:
    candidates = [
        r
        for r in records
        if r["region_id"] == row["region_id"]
        and r["crop_id"] == row["crop_id"]
        and r["season"] == row["season"]
        and r["reporting_period"] < row["reporting_period"]
    ]
    if not candidates:
        return dict(previous=None, change_tonnes_per_ha=None, reason="no_earlier_record")
    period = max(r["reporting_period"] for r in candidates)
    nearest = [r for r in candidates if r["reporting_period"] == period]
    if len(nearest) != 1:
        return dict(previous=None, change_tonnes_per_ha=None, reason="ambiguous_earlier_records")
    previous = nearest[0]
    return dict(
        previous=dict(previous, version=VERSION),
        change_tonnes_per_ha=row["yield_tonnes_per_ha"] - previous["yield_tonnes_per_ha"],
        reason=None,
    )


@router.get("/regional/benchmarks")
def benchmarks(
    region_id: str | None = None,
    crop_id: str | None = None,
    reporting_period: str | None = None,
    season: str | None = None,
    benchmark_id: str | None = None,
) -> dict:
    data = snapshot()
    filters = dict(
        region_id=region_id,
        crop_id=crop_id,
        reporting_period=reporting_period,
        season=season,
        benchmark_id=benchmark_id,
    )
    if benchmark_id is None:
        filters["crop_id"] = "paddy" if crop_id is None else crop_id
        filters["reporting_period"] = (
            data["periods"][0] if reporting_period is None else reporting_period
        )
    rows = [
        dict(row, version=VERSION)
        for row in data["rows"].values()
        if all(v is None or row[k] == v for k, v in filters.items())
    ]
    metrics = [
        m
        for m in data["metrics"]
        if m["group"] == "all"
        or (m["group"] == "crop_id" and m["label"] == filters["crop_id"])
        or m["group"] == "region_id"
    ]
    return dict(
        version=VERSION,
        schema=data["schema"],
        rows=rows,
        comparisons={r["benchmark_id"]: historical_change(r, data["rows"].values()) for r in rows},
        metrics=metrics,
        runs=data["runs"],
        regions=data["regions"],
        crops=data["crops"],
        periods=data["periods"],
        floods=data["floods"],
        coverage=len({r["region_id"] for r in rows}),
        reason=None if rows else "No reconciled observations for these filters",
        warnings=["Historical only", "Catalogue date is an availability proxy"],
    )
