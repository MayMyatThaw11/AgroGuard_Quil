"""Read-only shadow benchmark for Myanmar regional yield time-series.

Reads `~/AgriQillData/data/features/yield.parquet` without modifying any archive
file, model artifact, or `research/myanmar/pipeline/training.py`.

Demonstrates and tests the log-scale residual hypothesis:
  - Production `training.py` passes raw linear `last` into `Ridge` predicting
    `log1p(actual)`, causing exponential blowup on high-yield crops (e.g. Kachin
    sugarcane ~71.7 t/ha -> 1,159 t/ha).
  - Shadow candidates transform `last` and `lag_ha` with `log1p` (train-only
    scaler) and predict the log-ratio residual `log1p(actual) - log1p(last)`.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.linear_model import HuberRegressor, Ridge
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import FunctionTransformer, OneHotEncoder, StandardScaler

try:
    from xgboost import XGBRegressor
except ImportError:
    XGBRegressor = None

GROUP = ["region_id", "crop_id", "season"]
ORIGINS = {2023: "2023-04-30", 2024: "2024-03-31"}
HOLDOUT = ["Mandalay", "Shan"]


def bootstrap_mae_ci(
    y: np.ndarray, pred: np.ndarray, *, n_boot: int = 1000, seed: int = 7
) -> tuple[float, float]:
    errs = np.abs(np.asarray(pred, dtype=float) - np.asarray(y, dtype=float))
    rng = np.random.default_rng(seed)
    idx = rng.integers(0, len(errs), size=(n_boot, len(errs)))
    lo, hi = np.quantile(errs[idx].mean(axis=1), (0.025, 0.975))
    return (round(float(lo), 4), round(float(hi), 4))


def _fit_shadow_models(fit: pd.DataFrame, score: pd.DataFrame) -> pd.DataFrame:
    inputs = GROUP + ["last", "lag_ha"]
    out = score[["region_id", "crop_id", "season", "year", "last", "mean", "actual"]].copy()

    # Baseline reproduction of training.py's linear-feature Ridge (for audit comparison)
    pre_linear = ColumnTransformer(
        [
            ("cat", OneHotEncoder(handle_unknown="ignore", sparse_output=False), GROUP),
            ("num", StandardScaler(), ["last", "lag_ha"]),
        ]
    )
    ridge_orig = make_pipeline(pre_linear, Ridge(alpha=1.0))
    ridge_orig.fit(fit[inputs], np.log1p(fit["actual"]))
    out["ridge_orig_linear"] = np.maximum(0.0, np.expm1(ridge_orig.predict(score[inputs])))

    # Shadow fix: log1p numerical features + predict log-ratio residual around 2-year lag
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
    y_resid_train = np.log1p(fit["actual"]) - np.log1p(fit["last"])
    base_log_score = np.log1p(score["last"].to_numpy(dtype=float))

    shadow_specs: dict[str, Any] = {
        "ridge_log_resid": Ridge(alpha=10.0),
        "huber_log_resid": HuberRegressor(alpha=1.0, max_iter=500),
        "hgb_log_resid": HistGradientBoostingRegressor(
            max_depth=3,
            max_iter=80,
            learning_rate=0.05,
            l2_regularization=5.0,
            random_state=7,
        ),
    }
    if XGBRegressor is not None:
        shadow_specs["xgb_log_resid"] = XGBRegressor(
            max_depth=2,
            n_estimators=60,
            learning_rate=0.05,
            reg_lambda=5.0,
            n_jobs=1,
            random_state=7,
        )
    for name, est in shadow_specs.items():
        pipe = make_pipeline(pre_log, est)
        pipe.fit(fit[inputs], y_resid_train)
        pred_log = base_log_score + pipe.predict(score[inputs])
        out[name] = np.maximum(0.0, np.expm1(pred_log))

    return out


def run_shadow_yield_eval(features_path: Path | None = None) -> dict[str, Any]:
    path = features_path or (Path.home() / "AgriQillData/data/features/yield.csv")
    samples = pd.read_csv(path) if path.suffix.lower() == ".csv" else pd.read_parquet(path)
    models = [
        "last",
        "mean",
        "ridge_orig_linear",
        "ridge_log_resid",
        "huber_log_resid",
        "hgb_log_resid",
    ]
    if XGBRegressor is not None:
        models.append("xgb_log_resid")
    splits: list[dict[str, Any]] = []

    for year in ORIGINS:
        part = samples[samples.origin == year]
        for experiment in ["temporal", "region_holdout"]:
            fit = part[part.role == "fit"]
            score = part[part.role == "score"]
            if experiment == "region_holdout":
                fit = fit[~fit.region_id.isin(HOLDOUT)]
                score = score[score.region_id.isin(HOLDOUT)]
            preds = _fit_shadow_models(fit, score)
            y = preds["actual"].to_numpy(dtype=float)
            row_metrics: dict[str, Any] = {}
            for m in models:
                p = preds[m].to_numpy(dtype=float)
                abs_err = np.abs(p - y)
                wape = float(100.0 * abs_err.sum() / np.abs(y).sum()) if np.abs(y).sum() else None
                row_metrics[m] = {
                    "mae": round(float(abs_err.mean()), 4),
                    "rmse": round(float(np.sqrt(np.mean((p - y) ** 2))), 4),
                    "wape_pct": round(wape, 2) if wape is not None else None,
                    "ci95": bootstrap_mae_ci(y, p),
                    "max_abs_err": round(float(abs_err.max()), 3),
                }
            # Inspect the known Kachin sugarcane / Mandalay betel outlier rows if present
            worst_orig_idx = int(np.abs(preds["ridge_orig_linear"] - preds["actual"]).idxmax())
            worst_row = preds.loc[worst_orig_idx]
            splits.append(
                {
                    "year": year,
                    "experiment": experiment,
                    "n_fit": len(fit),
                    "n_score": len(score),
                    "metrics": row_metrics,
                    "worst_orig_row": {
                        "region": str(worst_row["region_id"]),
                        "crop": str(worst_row["crop_id"]),
                        "actual": round(float(worst_row["actual"]), 3),
                        "last": round(float(worst_row["last"]), 3),
                        "ridge_orig_linear": round(float(worst_row["ridge_orig_linear"]), 3),
                        "ridge_log_resid": round(float(worst_row["ridge_log_resid"]), 3),
                        "huber_log_resid": round(float(worst_row["huber_log_resid"]), 3),
                    },
                }
            )
    return {
        "source": str(path),
        "mode": "shadow_read_only",
        "splits": splits,
    }


if __name__ == "__main__":
    print(json.dumps(run_shadow_yield_eval(), indent=2))
