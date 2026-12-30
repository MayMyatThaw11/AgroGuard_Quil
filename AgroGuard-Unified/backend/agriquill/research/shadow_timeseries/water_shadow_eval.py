"""Shadow time-series evaluation harness for paddy water-level forecasting.

Strictly read-only with respect to production models: imports pure functions from
`agriquill.forecast` without modifying it, and enforces ml-best-practices:
  1. Chronological 3-way split: train [0 : T-2H], val [T-2H : T-H] (selection),
     test [T-H : T] (untouched final evaluation).
  2. Explicit rain provenance (`prospective_issued` vs `retrospective_observed`);
     retrospective rain can NEVER approve model promotion.
  3. Per-horizon MAE/RMSE, 80% interval coverage, Gneiting-Raftery interval score,
     and 95% bootstrap confidence intervals.
  4. Explicit accounting of excluded irrigation/drainage intervention windows.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from typing import Any

import numpy as np

from agriquill import forecast as base


@dataclass(frozen=True)
class ShadowWaterResult:
    rain_mode: str
    promotion_allowed: bool
    selected_on_val: str
    val_mae: dict[str, float]
    test_mae: dict[str, float]
    test_rmse: dict[str, float]
    test_mae_ci95: dict[str, tuple[float, float]]
    test_per_horizon_mae: dict[str, list[float]]
    test_coverage: dict[str, float]
    test_interval_score: dict[str, float]
    val_excluded_series: int
    test_excluded_series: int
    test_pairs: int


def bootstrap_ci(
    errors: np.ndarray, *, n_boot: int = 1000, seed: int = 7
) -> tuple[float, float]:
    arr = np.asarray(errors, dtype=np.float64)
    if arr.size == 0:
        return (0.0, 0.0)
    rng = np.random.default_rng(seed)
    idx = rng.integers(0, arr.size, size=(n_boot, arr.size))
    means = arr[idx].mean(axis=1)
    lo, hi = np.quantile(means, (0.025, 0.975))
    return (round(float(lo), 4), round(float(hi), 4))


def _score_window(
    targets: list[np.ndarray],
    rain: np.ndarray,
    cut: int,
    horizon: int,
    rain_future: np.ndarray,
    cfg: base.ForecastConfig,
) -> tuple[dict[str, dict[str, Any]], int]:
    end = cut + horizon
    train = [t[:cut] for t in targets]
    eligible = [
        i for i, t in enumerate(targets) if not base.management_events(t, rain)[cut:end].any()
    ]
    excluded = len(targets) - len(eligible)
    if not eligible:
        return {}, excluded

    wb = base._fit_water_balance(train, rain[:cut], cfg.recency_half_life_days)
    predictors = {
        base.PERSISTENCE: lambda i: np.full(horizon, train[i][-1], dtype=np.float64),
        base.DAMPED_TREND: lambda i: base._damped(train[i], horizon),
        base.WATER_BALANCE: lambda i: wb.roll(i, train[i][-1], rain_future),
    }

    out: dict[str, dict[str, Any]] = {}
    for name, fn in predictors.items():
        abs_errs = []
        sq_errs = []
        inside = 0
        iscores = []
        for i in eligible:
            pred = fn(i)
            actual = targets[i][cut:end]
            diff = pred - actual
            abs_errs.append(np.abs(diff))
            sq_errs.append(diff**2)
            band = base._band(pred, wb.sigma)
            inside += base.inside_band(band, actual)
            iscores.append(base.interval_score(band, actual))
        mat_abs = np.asarray(abs_errs)
        mat_sq = np.asarray(sq_errs)
        out[name] = {
            "mae": round(float(mat_abs.mean()), 4),
            "rmse": round(float(np.sqrt(mat_sq.mean())), 4),
            "ci95": bootstrap_ci(mat_abs.ravel()),
            "per_horizon_mae": [round(float(v), 4) for v in mat_abs.mean(axis=0)],
            "coverage": round(inside / (len(eligible) * horizon), 4),
            "interval_score": round(float(np.mean(iscores)), 4),
            "pairs": len(eligible) * horizon,
        }
    return out, excluded


def evaluate_shadow_water(
    series: Sequence[base.SeriesInput],
    rain_history: Sequence[float],
    *,
    rain_issued_val: Sequence[float] | None = None,
    rain_issued_test: Sequence[float] | None = None,
    config: base.ForecastConfig | None = None,
) -> ShadowWaterResult:
    """Evaluate candidates using strictly separated validation (selection) and test (scoring)."""
    cfg = config or base.ForecastConfig()
    h = cfg.horizon
    rain = np.asarray(rain_history, dtype=np.float64)
    targets = [np.asarray(s.target, dtype=np.float64) for s in series]
    n_days = len(rain)
    min_days = cfg.window + 2 * h + 4
    if n_days < min_days:
        raise ValueError(f"need at least {min_days} days for 3-way split, got {n_days}")

    val_cut = n_days - 2 * h
    test_cut = n_days - h
    prospective = rain_issued_val is not None and rain_issued_test is not None
    rain_mode = "prospective_issued" if prospective else "retrospective_observed"

    val_rain = (
        np.asarray(rain_issued_val, dtype=np.float64)
        if rain_issued_val is not None
        else rain[val_cut:test_cut]
    )
    test_rain = (
        np.asarray(rain_issued_test, dtype=np.float64)
        if rain_issued_test is not None
        else rain[test_cut:n_days]
    )

    val_scores, val_excluded = _score_window(targets, rain, val_cut, h, val_rain, cfg)
    test_scores, test_excluded = _score_window(targets, rain, test_cut, h, test_rain, cfg)
    if not val_scores or not test_scores:
        raise ValueError("no intervention-free series available in validation or test split")

    selected = min(val_scores, key=lambda k: val_scores[k]["mae"])
    test_pairs = next(iter(test_scores.values()))["pairs"]
    beats_persistence = (
        test_scores[selected]["mae"] < test_scores[base.PERSISTENCE]["mae"]
        and test_scores[selected]["ci95"][1] < test_scores[base.PERSISTENCE]["mae"]
    )
    promotion_allowed = (
        prospective and test_pairs >= base.MIN_PROMOTION_PAIRS and beats_persistence
    )

    return ShadowWaterResult(
        rain_mode=rain_mode,
        promotion_allowed=promotion_allowed,
        selected_on_val=selected,
        val_mae={k: v["mae"] for k, v in val_scores.items()},
        test_mae={k: v["mae"] for k, v in test_scores.items()},
        test_rmse={k: v["rmse"] for k, v in test_scores.items()},
        test_mae_ci95={k: v["ci95"] for k, v in test_scores.items()},
        test_per_horizon_mae={k: v["per_horizon_mae"] for k, v in test_scores.items()},
        test_coverage={k: v["coverage"] for k, v in test_scores.items()},
        test_interval_score={k: v["interval_score"] for k, v in test_scores.items()},
        val_excluded_series=val_excluded,
        test_excluded_series=test_excluded,
        test_pairs=test_pairs,
    )
