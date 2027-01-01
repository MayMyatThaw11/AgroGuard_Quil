from __future__ import annotations

from pathlib import Path

import pytest

from research.myanmar.e21c_audit import (
    as_of_snapshot,
    audit_as_of_editions,
    recount_release_twice,
)


def test_as_of_snapshot_never_leaks_future_revisions() -> None:
    vintages = [
        {
            "region_id": "Ayeyarwady",
            "crop_id": "paddy",
            "season": "unspecified",
            "reporting_period": "2020-2021",
            "year": 2020,
            "yield_tonnes_per_ha": 4.10,
            "harvested_area_ha": 100.0,
            "source_id": "2351",
            "entered_date": "2023-04-28",
        },
        {
            "region_id": "Ayeyarwady",
            "crop_id": "paddy",
            "season": "unspecified",
            "reporting_period": "2020-2021",
            "year": 2020,
            "yield_tonnes_per_ha": 4.25,
            "harvested_area_ha": 100.0,
            "source_id": "2361",
            "entered_date": "2024-03-22",
        },
    ]
    early = as_of_snapshot(vintages, "2023-04-30")
    assert len(early) == 1
    assert early[0]["source_id"] == "2351"
    assert early[0]["yield_tonnes_per_ha"] == 4.10
    later = as_of_snapshot(vintages, "2024-03-31")
    assert len(later) == 1
    assert later[0]["source_id"] == "2361"
    assert later[0]["yield_tonnes_per_ha"] == 4.25


def test_e21c_recount_twice_and_as_of_editions() -> None:
    archive = Path.home() / "AgriQillData"
    if not (archive / "regional-v1.json").is_file():
        pytest.skip("local AgriQillData archive not present")
    recount = recount_release_twice(archive)
    assert recount["identical"] is True
    for run in (recount["run_1"], recount["run_2"]):
        assert run["matches_disk"] is True
        assert run["rows"] == 3143
        assert run["matched"] == 2678
        assert run["unmatched"] == 465
        assert run["long_gaps"] == 71
        assert run["ambiguous"] == 0
    as_of = audit_as_of_editions(archive)
    assert [e["as_of_date"] for e in as_of["editions"]] == [
        "2023-04-28",
        "2024-03-22",
        "2026-06-19",
    ]
    assert as_of["editions"][-1]["rows"] == 3143
    assert as_of["editions"][-1]["matched"] == 2678
    assert as_of["editions"][-1]["long_gaps"] == 71
