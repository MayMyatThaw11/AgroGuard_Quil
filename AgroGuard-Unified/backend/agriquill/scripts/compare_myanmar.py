"""Offline synthetic comparison only. No training artifact is exported."""

import hashlib
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import sklearn
import xgboost as xgb
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import accuracy_score, log_loss, mean_absolute_error, mean_squared_error
from sklearn.preprocessing import LabelEncoder

DATA = Path(__file__).resolve().parents[1] / "agriquill/ml_models/data/township_agricultural_data.csv"
SEED = 7
COLUMNS = ["soil_pH", "rainfall_mm", "temperature_c"]
YIELD = "historic_yield_tons_per_ha"


def compare():
    rows = pd.read_csv(DATA, parse_dates=["date"]).sort_values(["township", "date"])
    if not np.isfinite(rows[COLUMNS + [YIELD]]).all().all() or rows[["date", "township", "best_crop"]].isna().any().any():
        raise ValueError("Incomplete rows")
    daily = rows.groupby(["township", "date"], as_index=False)[COLUMNS + [YIELD]].mean()
    lag = daily.groupby("township")[COLUMNS + [YIELD]].shift()
    history = daily.groupby("township")[YIELD].transform(lambda y: y.shift().rolling(5).mean())
    inputs = lag.assign(previous_five=history)
    results = []
    for year in (2021, 2022, 2023):
        train = rows.date.dt.year < year
        test = rows.date.dt.year == year
        enc = LabelEncoder().fit(rows.loc[train, "best_crop"])
        y = enc.transform(rows.loc[train, "best_crop"])
        actual = enc.transform(rows.loc[test, "best_crop"])
        classification = {}
        for name, model in [
            ("forest", RandomForestClassifier(n_estimators=100, random_state=SEED, n_jobs=1)),
            ("xgb", xgb.XGBClassifier(n_estimators=100, max_depth=3, random_state=SEED, n_jobs=1)),
        ]:
            model.fit(rows.loc[train, COLUMNS], y)
            prob = model.predict_proba(rows.loc[test, COLUMNS])
            classification[name] = {
                "error": 1 - accuracy_score(actual, prob.argmax(axis=1)),
                "log_loss": log_loss(actual, prob, labels=np.arange(len(enc.classes_))),
            }
        valid = inputs.notna().all(axis=1)
        earlier = valid & (daily.date.dt.year < year)
        later = valid & (daily.date.dt.year == year)
        reg = xgb.XGBRegressor(n_estimators=100, max_depth=3, random_state=SEED, n_jobs=1)
        reg.fit(inputs[earlier], daily.loc[earlier, YIELD])
        target = daily.loc[later, YIELD]
        scores = {}
        for name, pred in [
            ("persistence", lag.loc[later, YIELD]),
            ("previous_five", history[later]),
            ("training_mean", np.full(len(target), daily.loc[earlier, YIELD].mean())),
            ("xgb", reg.predict(inputs[later])),
        ]:
            scores[name] = {"mae": mean_absolute_error(target, pred), "rmse": mean_squared_error(target, pred) ** 0.5}
        results.append({"year": year, "crop_rows": len(actual), "classification": classification,
                        "next_township_sample_pairs": len(target), "yield_t_ha": scores})
    return {
        "source": "synthetic township rows, offline only", "sha256": hashlib.sha256(DATA.read_bytes()).hexdigest(),
        "seed": SEED, "townships": rows.township.nunique(), "rows": len(rows),
        "versions": [sys.version.split()[0], pd.__version__, np.__version__, sklearn.__version__, xgb.__version__],
        "folds": results,
    }


if __name__ == "__main__":
    print(json.dumps(compare(), indent=2, allow_nan=False))
