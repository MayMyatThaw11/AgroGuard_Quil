from __future__ import annotations

import hashlib
import json
from pathlib import Path

import pytest

from research.shadow_timeseries.sys33_yield_eval import (
    build_as_of_inputs,
    build_snapshot_bytes,
    evaluate_sys33,
)


def test_sys33_r5_r6_r7_r8_strict_2yr_hash_region_ci_and_per_year_buckets(
    tmp_path: Path,
) -> None:
    archive = Path.home() / "AgriQillData"
    if not (archive / "data/features/yield.csv").is_file():
        pytest.skip("local AgriQillData archive not present")
    snap = tmp_path / "inputs.json"
    report = evaluate_sys33(archive, snapshot_out=snap)
    assert snap.is_file()
    assert report["n_total_scored"] == 430
    # R5: strict consecutive 2-year average excludes gap & 1-season rows and reports them apart
    assert report["n_strict_consecutive_2yr"] + report["n_excluded_from_2yr_avg"] == 430
    assert report["n_excluded_from_2yr_avg"] > 0
    for yr in ("2023", "2024"):
        ov = report["overall_by_origin"][yr]
        assert "strict_consecutive_two_year_avg" in ov
        assert "excluded_from_two_year_avg" in ov
        # R7: region cluster bootstrap CI and paired difference CI present
        m_huber = ov["strict_consecutive_two_year_avg"]["huber_log_resid"]
        assert "region_ci95" in m_huber and "paired_diff_region_ci95" in m_huber
        # R8: data-volume buckets reported separately per year
        assert yr in report["by_data_volume_by_origin"]
        assert all(b["origin"] == int(yr) for b in report["by_data_volume_by_origin"][yr])

    # R6: snapshot contains lag_ha + fit_rows and any mutation changes the SHA-256
    saved = json.loads(snap.read_text(encoding="utf-8"))
    assert "lag_ha" in saved["score_inputs"][0]
    assert len(saved["fit_rows"]) == report["n_total_fit_rows_hashed"] > 0
    score_df, fit_df = build_as_of_inputs(archive)
    orig_hash = hashlib.sha256(build_snapshot_bytes(score_df, fit_df)).hexdigest()
    assert orig_hash == report["snapshot_sha256"]

    score_mut = score_df.copy()
    score_mut.loc[score_mut.index[0], "lag_ha"] += 1.0
    assert hashlib.sha256(build_snapshot_bytes(score_mut, fit_df)).hexdigest() != orig_hash

    fit_mut = fit_df.copy()
    fit_mut.loc[fit_mut.index[0], "actual"] += 0.5
    assert hashlib.sha256(build_snapshot_bytes(score_df, fit_mut)).hexdigest() != orig_hash
