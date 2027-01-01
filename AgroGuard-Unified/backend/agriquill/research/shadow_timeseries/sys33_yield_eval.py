"""SYS-33 evaluation: save forecast-day inputs and compare yield models vs 2-year average.

Strictly read-only on ~/AgriQillData. Reconstructs inputs strictly as of each forecast
origin cutoff date (2023-04-30 for 2023, 2024-03-31 for 2024):
  - R5: Strict two-year average uses ONLY rows with both consecutive prior years
    (origin - 3 and origin - 2); rows with gaps or 1 prior season are reported apart.
  - R6: Saved forecast-day snapshot includes lag_ha and all training (fit) rows, and
    hashes the full snapshot so any input or training change alters snapshot_sha256.
  - R7: Uncertainty resamples whole regions (cluster bootstrap by region_id) and
    reports paired differences (model - baseline) resampled by region.
  - R8: Data-volume buckets (sparse/moderate/dense) are reported separately per year.
"""

from __future__ import annotations

import hashlib
import json
from collections.abc import Sequence
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.linear_model import HuberRegressor, Ridge
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import FunctionTransformer, OneHotEncoder, StandardScaler

GROUP = ["region_id", "crop_id", "season"]
ORIGINS = {2023: "2023-04-30", 2024: "2024-03-31"}


def _data_bucket(n_fit_rows: int) -> str:
    if n_fit_rows < 20:
        return "sparse (<20 fit rows)"
    if n_fit_rows < 60:
        return "moderate (20-59 fit rows)"
    return "dense (>=60 fit rows)"


def region_cluster_bootstrap_ci(
    values: np.ndarray,
    regions: Sequence[str] | np.ndarray,
    *,
    n_boot: int = 1000,
    seed: int = 7,
) -> tuple[float, float]:
    """Resample whole regions with replacement so within-region weather correlation is preserved."""
    arr = np.asarray(values, dtype=float)
    reg = np.asarray(regions, dtype=object)
    if arr.size == 0:
        return (0.0, 0.0)
    unique_regions = sorted(set(reg.tolist()))
    sums = np.array([float(arr[reg == r].sum()) for r in unique_regions], dtype=float)
    cnts = np.array([int((reg == r).sum()) for r in unique_regions], dtype=float)
    if len(unique_regions) == 1:
        mean = round(float(sums[0] / cnts[0]), 4)
        return (mean, mean)
    rng = np.random.default_rng(seed)
    idx = rng.integers(0, len(unique_regions), size=(n_boot, len(unique_regions)))
    means = sums[idx].sum(axis=1) / cnts[idx].sum(axis=1)
    lo, hi = np.quantile(means, (0.025, 0.975))
    return (round(float(lo), 4), round(float(hi), 4))


def _metrics(
    y: np.ndarray,
    pred: np.ndarray,
    regions: np.ndarray,
    baseline: np.ndarray | None = None,
) -> dict[str, Any]:
    err = np.abs(pred - y)
    scale = float(np.abs(y).sum())
    out: dict[str, Any] = {
        "n": int(len(y)),
        "n_regions": int(len(set(regions.tolist()))),
        "mae": round(float(err.mean()), 4),
        "rmse": round(float(np.sqrt(np.mean((pred - y) ** 2))), 4),
        "wape_pct": round(float(100.0 * err.sum() / scale), 2) if scale > 0 else None,
        "region_ci95": region_cluster_bootstrap_ci(err, regions),
    }
    if baseline is not None:
        diff = err - np.abs(baseline - y)
        out["paired_diff_mae"] = round(float(diff.mean()), 4)
        out["paired_diff_region_ci95"] = region_cluster_bootstrap_ci(diff, regions)
    return out


def build_as_of_inputs(archive: Path) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Build forecast-day score inputs and training rows strictly from entered_date <= cutoff."""
    vintages = pd.read_csv(archive / "data/validated/vintages.csv")
    vintages = vintages[vintages.usable & vintages.reconciled & vintages.entered_date.notna()]
    features = pd.read_csv(archive / "data/features/yield.csv")

    records: list[dict[str, Any]] = []
    fit_records: list[dict[str, Any]] = []
    for origin, cutoff in ORIGINS.items():
        avail = vintages[(vintages.entered_date <= cutoff) & (vintages.year <= origin - 2)]
        avail = avail.sort_values(["entered_date", "source_id"]).drop_duplicates(
            GROUP + ["year"], keep="last"
        )
        req_years = (origin - 3, origin - 2)
        series_stats: dict[tuple[str, str, str], dict[str, Any]] = {}
        for key, grp in avail.groupby(GROUP):
            g = grp.sort_values("year")
            by_yr = {int(r.year): float(r.yield_tonnes_per_ha) for r in g.itertuples(index=False)}
            if req_years[0] in by_yr and req_years[1] in by_yr:
                two_yr_avg: float | None = (by_yr[req_years[0]] + by_yr[req_years[1]]) / 2.0
                reason: str | None = None
                used_years = [req_years[0], req_years[1]]
            elif len(g) < 2:
                two_yr_avg = None
                reason = "only_1_prior_season"
                used_years = [int(y) for y in g["year"].tolist()]
            else:
                two_yr_avg = None
                reason = "non_consecutive_prior_seasons"
                used_years = [int(y) for y in g.tail(2)["year"].tolist()]
            series_stats[key] = {
                "two_year_avg": two_yr_avg,
                "two_year_avg_reason": reason,
                "history_seasons": int(len(g)),
                "input_years": used_years,
                "input_sources": sorted(set(g["source_id"].astype(str).tolist())),
            }

        part = features[features.origin == origin]
        fit = part[part.role == "fit"].copy()
        score = part[part.role == "score"].copy()
        region_fit_counts = fit.groupby("region_id").size().to_dict()

        for row in fit.itertuples(index=False):
            fit_records.append(
                {
                    "origin": origin,
                    "cutoff_date": cutoff,
                    "region_id": str(row.region_id),
                    "crop_id": str(row.crop_id),
                    "season": str(row.season),
                    "lag_year": int(row.lag_year),
                    "year": int(row.year),
                    "last": float(row.last),
                    "lag_ha": float(row.lag_ha),
                    "actual": float(row.actual),
                }
            )

        inputs = GROUP + ["last", "lag_ha"]
        pre_log = ColumnTransformer(
            [
                ("cat", OneHotEncoder(handle_unknown="ignore", sparse_output=False), GROUP),
                (
                    "num",
                    make_pipeline(FunctionTransformer(np.log1p, validate=False), StandardScaler()),
                    ["last", "lag_ha"],
                ),
            ]
        )
        y_resid = np.log1p(fit["actual"]) - np.log1p(fit["last"])
        base_log = np.log1p(score["last"].to_numpy(dtype=float))
        preds: dict[str, np.ndarray] = {}
        for name, est in (
            ("ridge_log_resid", Ridge(alpha=10.0)),
            ("huber_log_resid", HuberRegressor(alpha=1.0, max_iter=500)),
            (
                "hgb_log_resid",
                HistGradientBoostingRegressor(
                    max_depth=3,
                    max_iter=80,
                    learning_rate=0.05,
                    l2_regularization=5.0,
                    random_state=7,
                ),
            ),
        ):
            pipe = make_pipeline(pre_log, est)
            pipe.fit(fit[inputs], y_resid)
            preds[name] = np.maximum(0.0, np.expm1(base_log + pipe.predict(score[inputs])))

        for idx, row in enumerate(score.itertuples(index=False)):
            key = (row.region_id, row.crop_id, row.season)
            st = series_stats[key]
            reg_fit = int(region_fit_counts.get(row.region_id, 0))
            records.append(
                {
                    "origin": origin,
                    "cutoff_date": cutoff,
                    "region_id": str(row.region_id),
                    "crop_id": str(row.crop_id),
                    "season": str(row.season),
                    "lag_year": int(row.lag_year),
                    "target_year": int(row.year),
                    "lag_ha": float(row.lag_ha),
                    "region_fit_rows": reg_fit,
                    "data_bucket": _data_bucket(reg_fit),
                    "history_seasons": st["history_seasons"],
                    "input_years": ",".join(str(y) for y in st["input_years"]),
                    "input_sources": ",".join(st["input_sources"]),
                    "actual": float(row.actual),
                    "two_year_lag": float(row.last),
                    "two_year_avg": st["two_year_avg"],
                    "two_year_avg_reason": st["two_year_avg_reason"],
                    "ridge_log_resid": float(preds["ridge_log_resid"][idx]),
                    "huber_log_resid": float(preds["huber_log_resid"][idx]),
                    "hgb_log_resid": float(preds["hgb_log_resid"][idx]),
                }
            )
    return pd.DataFrame(records), pd.DataFrame(fit_records)


def build_snapshot_bytes(score_df: pd.DataFrame, fit_df: pd.DataFrame) -> bytes:
    """Serialize all score inputs (including lag_ha) and training rows deterministically."""
    score_cols = [
        "origin",
        "cutoff_date",
        "region_id",
        "crop_id",
        "season",
        "lag_year",
        "target_year",
        "lag_ha",
        "region_fit_rows",
        "history_seasons",
        "input_years",
        "input_sources",
        "two_year_lag",
        "two_year_avg",
        "two_year_avg_reason",
    ]
    payload = {
        "score_inputs": json.loads(score_df[score_cols].to_json(orient="records")),
        "fit_rows": json.loads(fit_df.to_json(orient="records")),
    }
    return json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")


def _summarize_group(
    grp: pd.DataFrame,
    models: tuple[str, ...],
    baseline_col: str,
) -> dict[str, Any]:
    y = grp["actual"].to_numpy(dtype=float)
    regs = grp["region_id"].to_numpy(dtype=object)
    base = grp[baseline_col].to_numpy(dtype=float)
    return {
        m: _metrics(y, grp[m].to_numpy(dtype=float), regs, None if m == baseline_col else base)
        for m in models
    }


def evaluate_sys33(
    archive: Path | None = None,
    *,
    snapshot_out: Path | None = None,
) -> dict[str, Any]:
    root = archive or (Path.home() / "AgriQillData")
    df, fit_df = build_as_of_inputs(root)
    snap_bytes = build_snapshot_bytes(df, fit_df)
    snapshot_sha256 = hashlib.sha256(snap_bytes).hexdigest()
    if snapshot_out is not None:
        snapshot_out.parent.mkdir(parents=True, exist_ok=True)
        snapshot_out.write_bytes(snap_bytes)

    all_models = ("two_year_lag", "ridge_log_resid", "huber_log_resid", "hgb_log_resid")
    strict_models = (
        "two_year_avg",
        "two_year_lag",
        "ridge_log_resid",
        "huber_log_resid",
        "hgb_log_resid",
    )

    overall_by_origin: dict[str, Any] = {}
    by_data_volume_by_origin: dict[str, list[dict[str, Any]]] = {}
    for origin, grp in df.groupby("origin"):
        okey = str(origin)
        strict_grp = grp[grp["two_year_avg"].notna()]
        gap_grp = grp[grp["two_year_avg"].isna()]
        overall_by_origin[okey] = {
            "all_rows_vs_two_year_lag": _summarize_group(grp, all_models, "two_year_lag"),
            "strict_consecutive_two_year_avg": _summarize_group(
                strict_grp, strict_models, "two_year_avg"
            ),
            "excluded_from_two_year_avg": {
                "n": int(len(gap_grp)),
                "by_reason": gap_grp["two_year_avg_reason"].value_counts().to_dict(),
                "metrics_vs_two_year_lag": (
                    _summarize_group(gap_grp, all_models, "two_year_lag")
                    if not gap_grp.empty
                    else {}
                ),
            },
        }
        buckets: list[dict[str, Any]] = []
        for bucket in (
            "sparse (<20 fit rows)",
            "moderate (20-59 fit rows)",
            "dense (>=60 fit rows)",
        ):
            bgrp = grp[grp["data_bucket"] == bucket]
            if bgrp.empty:
                continue
            bstrict = bgrp[bgrp["two_year_avg"].notna()]
            buckets.append(
                {
                    "origin": int(origin),
                    "bucket": bucket,
                    "n_score": int(len(bgrp)),
                    "n_strict_2yr": int(len(bstrict)),
                    "regions": sorted(bgrp["region_id"].unique().tolist()),
                    "all_rows_vs_two_year_lag": _summarize_group(
                        bgrp, all_models, "two_year_lag"
                    ),
                    "strict_consecutive_two_year_avg": (
                        _summarize_group(bstrict, strict_models, "two_year_avg")
                        if not bstrict.empty
                        else {}
                    ),
                }
            )
        by_data_volume_by_origin[okey] = buckets

    by_region_by_origin: dict[str, list[dict[str, Any]]] = {}
    for origin, ogrp in df.groupby("origin"):
        rows_reg = []
        for region, rgrp in ogrp.groupby("region_id"):
            y = rgrp["actual"].to_numpy(dtype=float)
            sgrp = rgrp[rgrp["two_year_avg"].notna()]
            lag_mae = round(float(np.abs(rgrp["two_year_lag"] - y).mean()), 4)
            row_out: dict[str, Any] = {
                "region_id": str(region),
                "n_score": int(len(rgrp)),
                "n_strict_2yr": int(len(sgrp)),
                "region_fit_rows": int(rgrp["region_fit_rows"].iloc[0]),
                "mae_two_year_lag": lag_mae,
                "mae_two_year_avg_strict": (
                    round(float(np.abs(sgrp["two_year_avg"] - sgrp["actual"]).mean()), 4)
                    if not sgrp.empty
                    else None
                ),
                "mae_ridge_log_resid": round(float(np.abs(rgrp["ridge_log_resid"] - y).mean()), 4),
                "mae_huber_log_resid": round(float(np.abs(rgrp["huber_log_resid"] - y).mean()), 4),
                "mae_hgb_log_resid": round(float(np.abs(rgrp["hgb_log_resid"] - y).mean()), 4),
            }
            rows_reg.append(row_out)
        rows_reg.sort(key=lambda r: r["region_fit_rows"])
        by_region_by_origin[str(origin)] = rows_reg

    return {
        "n_total_scored": int(len(df)),
        "n_total_fit_rows_hashed": int(len(fit_df)),
        "n_strict_consecutive_2yr": int(df["two_year_avg"].notna().sum()),
        "n_excluded_from_2yr_avg": int(df["two_year_avg"].isna().sum()),
        "ci_method": "region_cluster_bootstrap_with_paired_diff",
        "snapshot_sha256": snapshot_sha256,
        "overall_by_origin": overall_by_origin,
        "by_data_volume_by_origin": by_data_volume_by_origin,
        "by_region_by_origin": by_region_by_origin,
    }


if __name__ == "__main__":
    out_path = Path(__file__).parent / "sys33_forecast_day_inputs.json"
    result = evaluate_sys33(snapshot_out=out_path)
    print(json.dumps(result, indent=2))
