from __future__ import annotations

from pathlib import Path

import numpy as np
import pytest

from agriquill.forecast import ForecastConfig, SeriesInput
from research.shadow_timeseries.water_shadow_eval import evaluate_shadow_water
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
    assert len(res.test_per_horizon_mae[res.selected_on_val]) == 7
    assert res.test_pairs == 6 * 7


def test_shadow_water_allows_promotion_only_with_prospective_issued_rain() -> None:
    series, rain = _synthetic_paddy_data(days=80, n_series=6)
    h = 7
    rng = np.random.default_rng(11)
    issued_val = np.maximum(0.0, rain[-2 * h : -h] + rng.normal(0, 0.5, size=h))
    issued_test = np.maximum(0.0, rain[-h:] + rng.normal(0, 0.5, size=h))
    res = evaluate_shadow_water(
        series,
        rain,
        rain_issued_val=issued_val,
        rain_issued_test=issued_test,
        config=ForecastConfig(horizon=h),
    )
    assert res.rain_mode == "prospective_issued"
    assert res.selected_on_val == "water-balance-regression"
    assert res.test_mae["water-balance-regression"] < res.test_mae["persistence"]
    assert res.promotion_allowed is True


def test_shadow_yield_eliminates_ridge_extrapolation_explosion() -> None:
    archive = Path.home() / "AgriQillData/data/features/yield.csv"
    if not archive.is_file():
        pytest.skip("local AgriQillData archive not present")
    report = run_shadow_yield_eval(archive)
    assert len(report["splits"]) == 4
    for split in report["splits"]:
        m = split["metrics"]
        # Log-residual Ridge must dramatically beat linear-feature Ridge on every split
        assert m["ridge_log_resid"]["mae"] < m["ridge_orig_linear"]["mae"]
        # No catastrophic >50 t/ha single-row blowup (original hit >1,000 t/ha on Kachin sugarcane)
        assert m["ridge_log_resid"]["max_abs_err"] < 50.0
        assert m["huber_log_resid"]["max_abs_err"] < 50.0
