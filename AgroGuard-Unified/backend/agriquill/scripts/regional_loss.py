import argparse
import json
import math
from datetime import date
from pathlib import Path

import numpy as np
from sklearn.ensemble import GradientBoostingRegressor
from sklearn.linear_model import Ridge
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

REGIONS = {
    "Ayeyarwady",
    "Bago",
    "Chin",
    "Kachin",
    "Kayah",
    "Kayin",
    "Magway",
    "Mandalay",
    "Mon",
    "Rakhine",
    "Sagaing",
    "Shan",
    "Tanintharyi",
    "Yangon",
}


def shares(rows):
    previous = None
    values = []
    for row in rows:
        for key in ("region", "cohort", "month", "source"):
            if not isinstance(row.get(key), str) or not row[key].strip():
                raise ValueError(f"Missing {key}")
        if row["region"] not in REGIONS or any(
            row[k] != rows[0][k] for k in ("region", "cohort", "source")
        ):
            raise ValueError("Use a single division, fixed cohort and source")
        period = date.fromisoformat(row["month"] + "-01")
        index = period.year * 12 + period.month
        if period.isoformat()[:7] != row["month"] or (
            previous is not None and index != previous + 1
        ):
            raise ValueError("Expected consecutive calendar months in ascending order")
        previous = index
        area, lost = row.get("observed_ha"), row.get("lost_ha")
        if any(type(n) not in (int, float) or not math.isfinite(n) for n in (area, lost)):
            raise ValueError("Missing or non-finite hectares")
        if not 0 <= lost <= area or area <= 0:
            raise ValueError("Lost hectares must be within observed area")
        values.append(lost / area * 100)
    return np.asarray(values)


def evaluate(rows):
    y = shares(rows)
    if len(y) < 48:
        return {"status": "insufficient", "months": len(y), "gdp_loss": None}
    x = np.asarray(
        [
            [y[i - 1], y[i - 12], y[i - 3 : i].mean(), y[i - 12 : i].mean()]
            for i in range(12, len(y))
        ]
    )
    folds = []
    errors = {
        key: [] for key in ("seasonal", "persistence", "ridge", "trees", "blend", "prediction")
    }
    for i in range(36, len(y)):
        train, query = x[: i - 12], x[i - 12 : i - 11]
        predictions = {"seasonal": y[i - 12], "persistence": y[i - 1]}
        for name, model in (
            ("ridge", make_pipeline(StandardScaler(), Ridge(alpha=1.0))),
            (
                "trees",
                GradientBoostingRegressor(
                    n_estimators=40, max_depth=2, min_samples_leaf=4, random_state=7
                ),
            ),
        ):
            model.fit(train, y[12:i])
            predictions[name] = float(np.clip(model.predict(query)[0], 0, 100))
        past = {k: float(np.mean(v[-12:])) for k, v in errors.items() if v}
        weight = 0.5
        if len(folds) >= 6:
            total = past["ridge"] + past["trees"]
            if total:
                weight = past["trees"] / total
        predictions["blend"] = weight * predictions["ridge"] + (1 - weight) * predictions["trees"]
        choice = "seasonal"
        if len(folds) >= 6:
            choice = min(("seasonal", "persistence", "blend"), key=past.get)
        predictions["prediction"] = predictions[choice]
        folds.append(
            {
                "month": rows[i]["month"],
                "actual": float(y[i]),
                "choice": choice,
                "weight_ridge": weight,
                **predictions,
            }
        )
        for key, value in predictions.items():
            errors[key].append(abs(value - y[i]))
    return {
        "status": "offline",
        "region": rows[0]["region"],
        "cohort": rows[0]["cohort"],
        "source": rows[0]["source"],
        "target": "next month lost share of observed hectares (%)",
        "mae_pp": {key: float(np.mean(v)) for key, v in errors.items()},
        "folds": folds,
        "gdp_loss": None,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(
        description="Backtest one reviewed monthly area series offline"
    )
    parser.add_argument("series", type=Path)
    args = parser.parse_args()
    print(
        json.dumps(evaluate(json.loads(args.series.read_text(encoding="utf-8"))), allow_nan=False)
    )
