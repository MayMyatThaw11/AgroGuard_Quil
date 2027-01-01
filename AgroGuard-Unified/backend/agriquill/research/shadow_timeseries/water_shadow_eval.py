"""Shadow time-series evaluation harness for paddy water-level forecasting.

Strictly read-only with respect to production models: imports pure functions from
`agriquill.forecast` without modifying it, and enforces ml-best-practices:
  1. Chronological rolling-origin 3-way split: val cuts strictly precede test cuts
     and consecutive cuts within val or test are separated by at least one horizon
     (zero overlapping test days or double-counting).
  2. Explicit rain provenance (`prospective_issued` vs `retrospective_observed`);
     retrospective rain can NEVER approve model promotion, and issued rain must have
     exactly `horizon` finite values.
  3. Whole-paddy cluster bootstrap 95% confidence intervals (resampling paddies with
     replacement rather than treating correlated daily errors as independent).
  4. Separate reporting of scored vs skipped start dates (e.g. when every paddy had
     an irrigation/drainage intervention), per-paddy, per-start-date, and per-horizon
     MAE, RMSE, 80% interval coverage, and Gneiting-Raftery interval score.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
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
    val_cuts: tuple[int, ...] = ()
    test_cuts: tuple[int, ...] = ()
    val_cuts_skipped: tuple[int, ...] = ()
    test_cuts_skipped: tuple[int, ...] = ()
    test_per_origin_mae: dict[str, dict[int, float]] | None = None
    test_per_paddy_mae: dict[str, dict[str, float]] | None = None
    test_paddies_scored: int = 0
    ci_method: str = "paddy_cluster_bootstrap"


def bootstrap_ci(
    errors: np.ndarray, *, n_boot: int = 1000, seed: int = 7
) -> tuple[float, float]:
    """Naive i.i.d. bootstrap kept only as a diagnostic reference; use cluster_bootstrap_ci."""
    arr = np.asarray(errors, dtype=np.float64)
    if arr.size == 0:
        return (0.0, 0.0)
    rng = np.random.default_rng(seed)
    idx = rng.integers(0, arr.size, size=(n_boot, arr.size))
    means = arr[idx].mean(axis=1)
    lo, hi = np.quantile(means, (0.025, 0.975))
    return (round(float(lo), 4), round(float(hi), 4))


def cluster_bootstrap_ci(
    errors_by_paddy: Mapping[str, Sequence[float] | np.ndarray],
    *,
    n_boot: int = 1000,
    seed: int = 7,
) -> tuple[float, float]:
    """Resample whole paddies with replacement so within-paddy autocorrelation is preserved."""
    sums = []
    counts = []
    for pid in sorted(errors_by_paddy):
        arr = np.asarray(errors_by_paddy[pid], dtype=np.float64).ravel()
        if arr.size:
            sums.append(float(arr.sum()))
            counts.append(int(arr.size))
    n_paddies = len(sums)
    if n_paddies == 0:
        return (0.0, 0.0)
    sum_arr = np.asarray(sums, dtype=np.float64)
    cnt_arr = np.asarray(counts, dtype=np.float64)
    if n_paddies == 1:
        mean = round(float(sum_arr[0] / cnt_arr[0]), 4)
        return (mean, mean)
    rng = np.random.default_rng(seed)
    idx = rng.integers(0, n_paddies, size=(n_boot, n_paddies))
    means = sum_arr[idx].sum(axis=1) / cnt_arr[idx].sum(axis=1)
    lo, hi = np.quantile(means, (0.025, 0.975))
    return (round(float(lo), 4), round(float(hi), 4))


def _default_cuts(
    n_days: int, horizon: int, min_train: int, n_val: int = 2, n_test: int = 3
) -> tuple[list[int], list[int]]:
    """Build non-overlapping chronological val and test start dates (val strictly before test)."""
    max_windows = (n_days - min_train) // horizon
    if max_windows < 2:
        raise ValueError(
            f"need at least {min_train + 2 * horizon} days for val + test split, got {n_days}"
        )
    k_test = min(n_test, max(1, max_windows - 1))
    k_val = min(n_val, max(1, max_windows - k_test))
    test_cuts = [n_days - (i + 1) * horizon for i in range(k_test)]
    test_cuts.reverse()
    earliest_test = test_cuts[0]
    val_cuts = [earliest_test - (i + 1) * horizon for i in range(k_val)]
    val_cuts.reverse()
    return val_cuts, test_cuts


def _validate_non_overlapping(cuts: list[int], horizon: int, label: str) -> None:
    if len(cuts) != len(set(cuts)):
        raise ValueError(f"{label} start dates contain duplicates: {cuts}")
    for a, b in zip(cuts, cuts[1:], strict=False):
        if b - a < horizon:
            raise ValueError(
                f"{label} start dates {a} and {b} overlap (gap {b - a} < horizon {horizon})"
            )


def _validate_issued_slice(values: Sequence[float], horizon: int, label: str) -> np.ndarray:
    arr = np.asarray(values, dtype=np.float64)
    if arr.ndim != 1 or arr.size != horizon:
        raise ValueError(
            f"issued rain for {label} must have exactly {horizon} values, got shape {arr.shape}"
        )
    if not np.isfinite(arr).all():
        raise ValueError(f"issued rain for {label} must contain only finite values")
    return arr


def _resolve_rain_map(
    rain: np.ndarray,
    cuts: Sequence[int],
    horizon: int,
    issued: Mapping[int, Sequence[float]] | Sequence[float] | None,
    label: str,
) -> tuple[dict[int, np.ndarray], bool]:
    if issued is None:
        return {c: rain[c : c + horizon] for c in cuts}, False
    if isinstance(issued, Mapping):
        all_present = all(c in issued for c in cuts)
        out: dict[int, np.ndarray] = {}
        for c in cuts:
            if c in issued:
                out[c] = _validate_issued_slice(issued[c], horizon, f"{label}[{c}]")
            else:
                out[c] = rain[c : c + horizon]
        return out, all_present
    if len(cuts) == 1:
        return {cuts[0]: _validate_issued_slice(issued, horizon, f"{label}[{cuts[0]}]")}, True
    raise ValueError(
        f"pass a mapping {{cut_index: issued_rain}} for {label} when scoring multiple start dates"
    )


def _score_origins(
    series_ids: Sequence[str],
    targets: list[np.ndarray],
    rain: np.ndarray,
    cuts: Sequence[int],
    horizon: int,
    rain_by_cut: Mapping[int, np.ndarray],
    cfg: base.ForecastConfig,
) -> tuple[dict[str, dict[str, Any]], int, list[int], list[int]]:
    model_names = (base.PERSISTENCE, base.DAMPED_TREND, base.WATER_BALANCE)
    by_paddy: dict[str, dict[str, list[float]]] = {m: {} for m in model_names}
    by_origin: dict[str, dict[int, list[float]]] = {m: {} for m in model_names}
    abs_rows: dict[str, list[np.ndarray]] = {m: [] for m in model_names}
    sq_rows: dict[str, list[np.ndarray]] = {m: [] for m in model_names}
    inside: dict[str, int] = {m: 0 for m in model_names}
    iscores: dict[str, list[float]] = {m: [] for m in model_names}
    excluded_total = 0
    scored_cuts: list[int] = []
    skipped_cuts: list[int] = []

    for cut in cuts:
        end = cut + horizon
        train = [t[:cut] for t in targets]
        eligible = [
            i for i, t in enumerate(targets) if not base.management_events(t, rain)[cut:end].any()
        ]
        excluded_total += len(targets) - len(eligible)
        if not eligible:
            skipped_cuts.append(cut)
            continue
        scored_cuts.append(cut)
        wb = base._fit_water_balance(train, rain[:cut], cfg.recency_half_life_days)
        rain_future = rain_by_cut[cut]
        predictors = {
            base.PERSISTENCE: lambda i, _tr=train: np.full(horizon, _tr[i][-1], dtype=np.float64),
            base.DAMPED_TREND: lambda i, _tr=train: base._damped(_tr[i], horizon),
            base.WATER_BALANCE: lambda i, _wb=wb, _tr=train, _rf=rain_future: _wb.roll(
                i, _tr[i][-1], _rf
            ),
        }
        for name, fn in predictors.items():
            origin_errs: list[float] = []
            for i in eligible:
                pred = fn(i)
                actual = targets[i][cut:end]
                diff = pred - actual
                abs_err = np.abs(diff)
                abs_rows[name].append(abs_err)
                sq_rows[name].append(diff**2)
                pid = series_ids[i]
                by_paddy[name].setdefault(pid, []).extend(abs_err.tolist())
                origin_errs.extend(abs_err.tolist())
                band = base._band(pred, wb.sigma)
                inside[name] += base.inside_band(band, actual)
                iscores[name].append(base.interval_score(band, actual))
            by_origin[name][cut] = origin_errs

    if not scored_cuts:
        return {}, excluded_total, scored_cuts, skipped_cuts

    out: dict[str, dict[str, Any]] = {}
    for name in model_names:
        mat_abs = np.asarray(abs_rows[name], dtype=np.float64)
        mat_sq = np.asarray(sq_rows[name], dtype=np.float64)
        pairs = int(mat_abs.size)
        out[name] = {
            "mae": round(float(mat_abs.mean()), 4),
            "rmse": round(float(np.sqrt(mat_sq.mean())), 4),
            "ci95": cluster_bootstrap_ci(by_paddy[name]),
            "per_horizon_mae": [round(float(v), 4) for v in mat_abs.mean(axis=0)],
            "per_origin_mae": {
                c: round(float(np.mean(errs)), 4) for c, errs in by_origin[name].items() if errs
            },
            "per_paddy_mae": {
                pid: round(float(np.mean(errs)), 4)
                for pid, errs in sorted(by_paddy[name].items())
                if errs
            },
            "paddies_scored": len(by_paddy[name]),
            "coverage": round(inside[name] / pairs, 4),
            "interval_score": round(float(np.mean(iscores[name])), 4),
            "pairs": pairs,
        }
    return out, excluded_total, scored_cuts, skipped_cuts


def evaluate_shadow_water(
    series: Sequence[base.SeriesInput],
    rain_history: Sequence[float],
    *,
    rain_issued_val: Mapping[int, Sequence[float]] | Sequence[float] | None = None,
    rain_issued_test: Mapping[int, Sequence[float]] | Sequence[float] | None = None,
    val_cuts: Sequence[int] | None = None,
    test_cuts: Sequence[int] | None = None,
    n_val_origins: int = 2,
    n_test_origins: int = 3,
    config: base.ForecastConfig | None = None,
) -> ShadowWaterResult:
    """Evaluate candidates across non-overlapping start dates with whole-paddy cluster CIs."""
    cfg = config or base.ForecastConfig()
    h = cfg.horizon
    rain = np.asarray(rain_history, dtype=np.float64)
    series_ids = [s.id for s in series]
    targets = [np.asarray(s.target, dtype=np.float64) for s in series]
    n_days = len(rain)
    min_train = cfg.window + 4
    min_days = min_train + 2 * h
    if n_days < min_days:
        raise ValueError(f"need at least {min_days} days for 3-way split, got {n_days}")

    val_is_seq = rain_issued_val is not None and not isinstance(rain_issued_val, Mapping)
    test_is_seq = rain_issued_test is not None and not isinstance(rain_issued_test, Mapping)

    default_v, default_t = _default_cuts(n_days, h, min_train, n_val_origins, n_test_origins)

    if test_cuts is not None:
        t_cuts = sorted(test_cuts)
    elif isinstance(rain_issued_test, Mapping):
        t_cuts = sorted(rain_issued_test)
    elif test_is_seq:
        t_cuts = [n_days - h]
    else:
        t_cuts = default_t

    if val_cuts is not None:
        v_cuts = sorted(val_cuts)
    elif isinstance(rain_issued_val, Mapping):
        v_cuts = sorted(rain_issued_val)
    elif val_is_seq:
        v_cuts = [min(t_cuts) - h]
    elif test_is_seq:
        v_cuts = [c for c in default_v if c + h <= min(t_cuts)] or [min(t_cuts) - h]
    else:
        v_cuts = default_v

    if not v_cuts or not t_cuts:
        raise ValueError("val_cuts and test_cuts must be non-empty")
    _validate_non_overlapping(v_cuts, h, "validation")
    _validate_non_overlapping(t_cuts, h, "test")
    if max(v_cuts) + h > min(t_cuts):
        raise ValueError("validation windows must end on or before the earliest test start date")
    if min(v_cuts) < min_train or max(t_cuts) + h > n_days:
        raise ValueError("start dates out of range for series length and training window")

    val_rain_map, val_prospective = _resolve_rain_map(rain, v_cuts, h, rain_issued_val, "val")
    test_rain_map, test_prospective = _resolve_rain_map(rain, t_cuts, h, rain_issued_test, "test")
    prospective = val_prospective and test_prospective
    rain_mode = "prospective_issued" if prospective else "retrospective_observed"

    val_scores, val_excluded, val_scored, val_skipped = _score_origins(
        series_ids, targets, rain, v_cuts, h, val_rain_map, cfg
    )
    test_scores, test_excluded, test_scored, test_skipped = _score_origins(
        series_ids, targets, rain, t_cuts, h, test_rain_map, cfg
    )
    if not val_scores or not test_scores:
        raise ValueError("no intervention-free series available in validation or test split")

    selected = min(val_scores, key=lambda k: val_scores[k]["mae"])
    test_pairs = next(iter(test_scores.values()))["pairs"]
    paddies_scored = next(iter(test_scores.values()))["paddies_scored"]
    beats_persistence = (
        test_scores[selected]["mae"] < test_scores[base.PERSISTENCE]["mae"]
        and test_scores[selected]["ci95"][1] < test_scores[base.PERSISTENCE]["mae"]
    )
    promotion_allowed = (
        prospective
        and len(test_scored) >= 1
        and paddies_scored >= 2
        and test_pairs >= base.MIN_PROMOTION_PAIRS
        and beats_persistence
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
        val_cuts=tuple(val_scored),
        test_cuts=tuple(test_scored),
        val_cuts_skipped=tuple(val_skipped),
        test_cuts_skipped=tuple(test_skipped),
        test_per_origin_mae={k: v["per_origin_mae"] for k, v in test_scores.items()},
        test_per_paddy_mae={k: v["per_paddy_mae"] for k, v in test_scores.items()},
        test_paddies_scored=paddies_scored,
        ci_method="paddy_cluster_bootstrap",
    )
