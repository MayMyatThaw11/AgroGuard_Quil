import hashlib
import warnings

import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.exceptions import ConvergenceWarning
from sklearn.linear_model import Ridge
from sklearn.neural_network import MLPRegressor
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from xgboost import XGBRegressor

from .prepare import KEY, read_json, save, write_json

GROUP = KEY[:-1]
ORIGINS = {2023: "2023-04-30", 2024: "2024-03-31"}
LINEAGE = ["source_id", "source_table", "source_page", "entered_date", "sha256"]
HOLDOUT = ["Mandalay", "Shan"]
CANDIDATES = ["last", "mean", "ridge", "xgb", "mlp", "hybrid"]


def snapshot(df, cutoff):
    available = df.entered_date.notna() & (df.entered_date <= cutoff)
    return (
        df[available].sort_values(["entered_date", "source_id"]).drop_duplicates(KEY, keep="last")
    )


def pairs(history, labels):
    lag = history[KEY + LINEAGE + ["yield_tonnes_per_ha", "harvested_area_ha"]].copy()
    lag = lag.sort_values(KEY)
    lag["mean"] = lag.groupby(GROUP).yield_tonnes_per_ha.transform(lambda s: s.expanding().mean())
    lag["lag_year"] = lag.year
    lag["year"] += 2
    lag = lag.rename(
        columns={
            **{k: "lag_" + k for k in LINEAGE},
            "yield_tonnes_per_ha": "last",
            "harvested_area_ha": "lag_ha",
        }
    )
    return lag.merge(
        labels[KEY + LINEAGE + ["yield_tonnes_per_ha"]], on=KEY, validate="1:1"
    ).rename(columns={"yield_tonnes_per_ha": "actual"})


def features(root, region=None, crop=None, start=None, end=None):
    data = root / "data"
    frame = pd.read_parquet(data / "validated/vintages.parquet")
    if frame.empty:
        raise SystemExit("No validated crop vintages. Training cannot proceed.")
    for col, val in [("region_id", region), ("crop_id", crop)]:
        if val:
            frame = frame[frame[col].isin(val)]
    if start is not None:
        frame = frame[frame.year >= start]
    if end is not None:
        frame = frame[frame.year <= end]
    frame = frame[frame.usable & frame.reconciled & frame.entered_date.notna()]
    folds = []
    for year, cutoff in ORIGINS.items():
        history = snapshot(frame[frame.year <= year - 2], cutoff)
        labels = frame[
            (frame.source_id == "2371") & (frame.year == year) & (frame.entered_date > cutoff)
        ]
        fit = pairs(history, history)
        score = pairs(history, labels)
        for chunk, role in [(fit, "fit"), (score, "score")]:
            folds.append(chunk.assign(origin=year, cutoff=cutoff, role=role))
    samples = pd.concat(folds, ignore_index=True)
    save(samples, data / "features", "yield")
    print(samples.groupby(["origin", "role"]).size().to_dict())


def fit_models(fit, score):
    inputs = GROUP + ["last", "lag_ha"]
    pre = ColumnTransformer(
        [
            ("cat", OneHotEncoder(handle_unknown="ignore", sparse_output=False), GROUP),
            ("num", StandardScaler(), ["last", "lag_ha"]),
        ]
    )
    models = {
        "ridge": Ridge(alpha=1),
        "xgb": XGBRegressor(
            max_depth=3, n_estimators=80, learning_rate=0.06, n_jobs=1, random_state=7
        ),
        "mlp": MLPRegressor(
            hidden_layer_sizes=(32, 16, 8, 4),
            solver="lbfgs",
            max_iter=350,
            alpha=0.1,
            random_state=7,
        ),
    }
    from sklearn.base import clone

    results = score.copy()
    notes = []
    for name, model in models.items():
        pipe = make_pipeline(clone(pre), model)
        with warnings.catch_warnings(record=True) as caught:
            warnings.simplefilter("always", ConvergenceWarning)
            pipe.fit(fit[inputs], np.log1p(fit.actual))
            notes.extend(str(w.message) for w in caught)
        pred = np.expm1(pipe.predict(score[inputs]))
        if not np.isfinite(pred).all():
            raise ValueError("Nonfinite model output")
        results[name] = np.maximum(0, pred)
        models[name] = pipe
    results["hybrid"] = (results.xgb + results.mlp) / 2
    return results, models, notes


def digest(file):
    return hashlib.sha256(file.read_bytes()).hexdigest()


def train(root):
    path = root / "data/features/yield.parquet"
    samples = pd.read_parquet(path)
    output = root / "models/agriqill/yield"
    output.mkdir(parents=True, exist_ok=True)
    runs, predictions = [], []
    for year, cutoff in ORIGINS.items():
        part = samples[samples.origin == year]
        for experiment in ["temporal", "region_holdout"]:
            fit = part[part.role == "fit"]
            score = part[part.role == "score"]
            if experiment == "region_holdout":
                fit = fit[~fit.region_id.isin(HOLDOUT)]
                score = score[score.region_id.isin(HOLDOUT)]
            run = dict(
                year=year, cutoff=cutoff, experiment=experiment, fit=len(fit), score=len(score)
            )
            runs.append(run)
            if len(fit) < 30 or score.empty:
                run["skipped"] = "Need at least 30 training pairs and one score pair"
                continue
            if (
                (part.cutoff != cutoff).any()
                or not (part.lag_entered_date <= cutoff).all()
                or not (fit.entered_date <= cutoff).all()
                or not (fit.year <= year - 2).all()
                or not (score.year == year).all()
                or not (score.entered_date > cutoff).all()
                or not (score.source_id == "2371").all()
                or not (part.year - part.lag_year == 2).all()
            ):
                raise ValueError("Invalid time split")
            results, models, notes = fit_models(fit, score)
            predictions.append(results.assign(experiment=experiment))
            name = f"{year}-{experiment}.joblib"
            joblib.dump(models, output / name, compress=3)
            run.update(artifact=name, sha256=digest(output / name), warnings=notes)
    df = pd.concat(predictions, ignore_index=True) if predictions else pd.DataFrame()
    save(df, output, "predictions")
    write_json(
        output / "run.json",
        dict(
            runs=runs,
            seed=7,
            features_sha256=digest(path),
            predictions_sha256=digest(output / "predictions.parquet"),
            deployment="offline only",
            target=(
                "log1p(t/ha), invert with max(0, expm1(prediction)), hybrid "
                "arithmetic mean of XGB and MLP"
            ),
        ),
    )
    print([(r["year"], r["experiment"], r["fit"], r["score"]) for r in runs])


def metrics(y, pred):
    error = np.asarray(pred, dtype=float) - np.asarray(y, dtype=float)
    scale = np.abs(y).sum()
    variance = np.square(y - np.mean(y)).sum()
    return dict(
        n=len(y),
        mae=float(np.mean(abs(error))),
        rmse=float(np.sqrt(np.mean(error**2))),
        wape_pct=float(100 * abs(error).sum() / scale) if scale else None,
        r2=float(1 - (error**2).sum() / variance) if variance else None,
    )


def evaluate(root):
    output = root / "models/agriqill/yield"
    meta = read_json(output / "run.json")
    if (
        digest(root / "data/features/yield.parquet") != meta["features_sha256"]
        or digest(output / "predictions.parquet") != meta["predictions_sha256"]
    ):
        raise ValueError("Run train again for this dataset")
    predictions = pd.read_parquet(output / "predictions.parquet")
    stats = []
    if not predictions.empty:
        for (experiment, year), fold in predictions.groupby(["experiment", "year"]):
            groups = [("all", "all", fold)]
            for key in ["region_id", "crop_id", "season"]:
                groups.extend((key, k, g) for k, g in fold.groupby(key))
            for key, label, part in groups:
                for name in CANDIDATES:
                    stats.append(
                        dict(
                            experiment=experiment,
                            year=int(year),
                            group=key,
                            label=label,
                            model=name,
                            **metrics(part.actual, part[name]),
                        )
                    )
    report = root / "reports"
    report.mkdir(exist_ok=True)
    pd.DataFrame(stats).to_csv(report / "metrics.csv", index=False)
    lines = [
        "# Regional yield experiment",
        "",
        (
            "Table 3.03 yield in metric tonnes per harvested hectare. Offline "
            "only. No GDP, farm failure, disaster, moisture or price prediction."
        ),
        "",
        (
            "Each origin uses only reconciled editions entered by its cutoff. "
            "The catalogue entry date is a proxy for availability. Historical "
            "pairs are reconstructed within that snapshot. Target labels come "
            "from edition 2371. Predictors are crop, season, region, yield and "
            "harvested area from two reporting labels earlier. Mean uses that "
            "history through the lag year. Reporting calendars changed. These "
            "are retrospective comparisons, with no claim of a precise "
            "pre-sowing date."
        ),
        "",
        (
            "First origin is validation, second is test. No tuning on test. "
            "Region holdout excludes Mandalay and Shan from fit but uses their "
            "own earlier measurements at scoring. All preprocessing fits on "
            "training pairs. Seed 7. Hybrid averages XGBoost and four-layer MLP "
            "outputs in original units. A shallow sample in time limits "
            "generalization. No promotion."
        ),
        "",
    ]
    for run in meta["runs"]:
        lines.append(
            f"- {run['experiment']} through {run['cutoff']} used {run['fit']} fit "
            f"and {run['score']} score pairs. {run.get('skipped', '')} Warnings "
            f"{len(run.get('warnings', []))}"
        )
    lines.extend(
        ["", "|Experiment|Year|Model|N|MAE|RMSE|WAPE %|R²|", "|---|---|---|---|---|---|---|---|"]
    )
    overall = [s for s in stats if s["group"] == "all"]
    for s in overall:
        lines.append(
            "|"
            + "|".join(
                "—" if v is None else f"{v:.4f}" if isinstance(v, float) else str(v)
                for k, v in s.items()
                if k not in ("group", "label")
            )
            + "|"
        )
    lines.extend(
        [
            "",
            (
                "See metrics.csv for region, crop and season breakdowns. WAPE and R² "
                "are undefined with zero denominator. No matched disaster labels for "
                "stratification. Large-yield crops can dominate pooled errors. See "
                "models/agriqill/yield/run.json for warnings and hashes."
            ),
        ]
    )
    validation = [s for s in overall if s["experiment"] == "temporal" and s["year"] == min(ORIGINS)]
    if validation:
        winner = min(validation, key=lambda s: s["mae"])
        lines.append(
            f"Lowest validation MAE was {winner['model']} at {winner['mae']:.4f} "
            "t/ha. This rank uses only the first origin. Only two origins were "
            "available."
        )
    if any(r.get("warnings") for r in meta["runs"]):
        lines.append(
            "Optimizer warnings occurred. Treat affected neural and hybrid "
            "outputs as exploratory and inspect run.json before reuse."
        )
    (report / "MODEL_EVALUATION.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(
        [
            (s["year"], s["model"], round(s["mae"], 4))
            for s in overall
            if s["experiment"] == "temporal"
        ]
    )
