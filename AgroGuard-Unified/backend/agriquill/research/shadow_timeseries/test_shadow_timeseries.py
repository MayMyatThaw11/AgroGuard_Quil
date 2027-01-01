from __future__ import annotations

from pathlib import Path

import numpy as np
import pytest

from agriquill.forecast import ForecastConfig, SeriesInput
from research.shadow_timeseries.water_shadow_eval import (
    bootstrap_ci,
    cluster_bootstrap_ci,
    evaluate_shadow_water,
)
from research.shadow_timeseries.yield_shadow_eval import run_shadow_yield_eval


def _synthetic_paddy_data(days: int = 80, n_series: int = 6):
    rng = np.random.default_rng(7)
    rain = rng.gamma(shape=0.6, scale=8.0, size=days)
    series = []
    for s in range(n_series):
        level = np.zeros(days)
        level[0] = 4.0 - 0.3 * s
        for t in range(1, days):
            level[t] = min(
                10.0,
                level[t - 1]
                + 0.08 * rain[t]
                - (0.45 + 0.04 * s)
                - 0.15 * float(level[t - 1] < 0)
                + rng.normal(0, 0.15),
            )
        series.append(SeriesInput(id=f"P-{s + 1:02d}", target=level))
    return series, rain


def test_shadow_water_blocks_promotion_with_retrospective_rain() -> None:
    series, rain = _synthetic_paddy_data(days=80, n_series=6)
    res = evaluate_shadow_water(series, rain, config=ForecastConfig(horizon=7))
    assert res.rain_mode == "retrospective_observed"
    assert res.promotion_allowed is False
    assert res.ci_method == "paddy_cluster_bootstrap"
    assert len(res.test_cuts) == 3
    assert len(res.val_cuts) == 2
    assert res.test_cuts_skipped == ()
    assert max(res.val_cuts) + 7 <= min(res.test_cuts)
    assert len(res.test_per_horizon_mae[res.selected_on_val]) == 7
    assert res.test_per_origin_mae is not None
    assert set(res.test_per_origin_mae[res.selected_on_val]) == set(res.test_cuts)
    assert res.test_per_paddy_mae is not None
    assert len(res.test_per_paddy_mae[res.selected_on_val]) == 6
    assert res.test_pairs == 6 * 7 * len(res.test_cuts)


def test_shadow_water_allows_promotion_only_with_prospective_issued_rain() -> None:
    series, rain = _synthetic_paddy_data(days=80, n_series=6)
    h = 7
    rng = np.random.default_rng(11)
    val_cuts = [45, 52]
    test_cuts = [59, 66, 73]
    issued_val = {
        c: np.maximum(0.0, rain[c : c + h] + rng.normal(0, 0.5, size=h)) for c in val_cuts
    }
    issued_test = {
        c: np.maximum(0.0, rain[c : c + h] + rng.normal(0, 0.5, size=h)) for c in test_cuts
    }
    res = evaluate_shadow_water(
        series,
        rain,
        rain_issued_val=issued_val,
        rain_issued_test=issued_test,
        config=ForecastConfig(horizon=h),
    )
    assert res.rain_mode == "prospective_issued"
    assert res.test_cuts == tuple(test_cuts)
    assert res.val_cuts == tuple(val_cuts)
    assert res.selected_on_val == "water-balance-regression"
    assert res.test_mae["water-balance-regression"] < res.test_mae["persistence"]
    assert res.promotion_allowed is True


def test_r1_overlapping_or_duplicate_start_dates_refused() -> None:
    series, rain = _synthetic_paddy_data(days=80, n_series=4)
    with pytest.raises(ValueError, match="overlap"):
        evaluate_shadow_water(
            series, rain, val_cuts=[40], test_cuts=[60, 64], config=ForecastConfig(horizon=7)
        )
    with pytest.raises(ValueError, match="duplicates"):
        evaluate_shadow_water(
            series, rain, val_cuts=[40], test_cuts=[60, 60], config=ForecastConfig(horizon=7)
        )


def test_r2_all_irrigated_start_date_listed_as_skipped_not_scored() -> None:
    series, rain = _synthetic_paddy_data(days=80, n_series=4)
    # Inject a +6 cm irrigation jump on day 68 across every paddy (inside test cut 66..73)
    mutated = []
    for s in series:
        arr = np.array(s.target, dtype=float)
        arr[68:] += 6.0
        mutated.append(SeriesInput(id=s.id, target=arr))
    res = evaluate_shadow_water(
        mutated,
        rain,
        val_cuts=[45, 52],
        test_cuts=[59, 66, 73],
        config=ForecastConfig(horizon=7),
    )
    assert 66 in res.test_cuts_skipped
    assert 66 not in res.test_cuts
    assert res.test_cuts == (59, 73)


def test_r3_wrong_length_or_nonfinite_issued_rain_refused() -> None:
    series, rain = _synthetic_paddy_data(days=80, n_series=4)
    with pytest.raises(ValueError, match="exactly 7"):
        evaluate_shadow_water(
            series,
            rain,
            rain_issued_val=[1.0],
            rain_issued_test=[1.0] * 7,
            config=ForecastConfig(horizon=7),
        )
    with pytest.raises(ValueError, match="finite"):
        evaluate_shadow_water(
            series,
            rain,
            rain_issued_val=[0.0] * 7,
            rain_issued_test=[0.0, float("nan"), 0.0, 0.0, 0.0, 0.0, 0.0],
            config=ForecastConfig(horizon=7),
        )


def test_r4_single_side_plain_sequence_issued_rain_works_and_blocks_promotion() -> None:
    series, rain = _synthetic_paddy_data(days=80, n_series=4)
    res_test_only = evaluate_shadow_water(
        series, rain, rain_issued_test=rain[-7:], config=ForecastConfig(horizon=7)
    )
    assert res_test_only.test_cuts == (73,)
    assert res_test_only.rain_mode == "retrospective_observed"
    assert res_test_only.promotion_allowed is False

    res_val_only = evaluate_shadow_water(
        series, rain, rain_issued_val=rain[52:59], config=ForecastConfig(horizon=7)
    )
    assert res_val_only.val_cuts == (52,)
    assert res_val_only.rain_mode == "retrospective_observed"
    assert res_val_only.promotion_allowed is False


def test_paddy_cluster_bootstrap_is_wider_than_naive_daily_bootstrap() -> None:
    by_paddy = {f"P-{i}": np.full(21, float(i), dtype=np.float64) for i in range(1, 7)}
    naive = bootstrap_ci(np.concatenate(list(by_paddy.values())))
    cluster = cluster_bootstrap_ci(by_paddy)
    assert (cluster[1] - cluster[0]) > (naive[1] - naive[0]) * 2.0


def test_shadow_yield_eliminates_ridge_extrapolation_explosion() -> None:
    archive = Path.home() / "AgriQillData/data/features/yield.csv"
    if not archive.is_file():
        pytest.skip("local AgriQillData archive not present")
    report = run_shadow_yield_eval(archive)
    assert len(report["splits"]) == 4
    for split in report["splits"]:
        m = split["metrics"]
        assert m["ridge_log_resid"]["mae"] < m["ridge_orig_linear"]["mae"]
        assert m["ridge_log_resid"]["max_abs_err"] < 50.0
        assert m["huber_log_resid"]["max_abs_err"] < 50.0
