# Databricks notebook source
# MAGIC %md
# MAGIC # AgriQill Shadow Time-Series Training & MLflow Evaluation
# MAGIC
# MAGIC Follows `databricks-ml-training` + `databricks-mlflow-evaluation` + `ml-best-practices`:
# MAGIC - Chronological 3-way split (train / val / untouched test)
# MAGIC - Log-ratio residual formulation around the 2-year lag baseline (zero extrapolation blowup)
# MAGIC - Optuna HPO nested under one MLflow parent run (never registers every trial)
# MAGIC - Unity Catalog registration under `@challenger` alias ONLY (never overwrites `@prod` unverified)

# COMMAND ----------

import json
import mlflow
import mlflow.xgboost
import numpy as np
import optuna
import pandas as pd
from mlflow.tracking import MlflowClient
from sklearn.compose import ColumnTransformer
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import FunctionTransformer, OneHotEncoder, StandardScaler
from xgboost import XGBRegressor

mlflow.set_registry_uri("databricks-uc")
EXPERIMENT_PATH = "/Users/me@example.com/agriquill_shadow/regional_yield_ts"
mlflow.set_experiment(EXPERIMENT_PATH)

CATALOG, SCHEMA, MODEL_NAME = "agriquill_shadow", "ml", "regional_yield_log_residual"
FULL_NAME = f"{CATALOG}.{SCHEMA}.{MODEL_NAME}"
GROUP = ["region_id", "crop_id", "season"]
INPUTS = GROUP + ["last", "lag_ha"]

# COMMAND ----------
# MAGIC %md
# MAGIC ## Load silver point-in-time vintage features & chronological splits

# COMMAND ----------

samples = spark.table(f"{CATALOG}.{SCHEMA}.silver_regional_yield_vintages").toPandas()
# Origin 2023 = validation (HPO & model selection); Origin 2024 = untouched final test
val_part = samples[samples["origin"] == 2023]
test_part = samples[samples["origin"] == 2024]

fit_val, score_val = val_part[val_part["role"] == "fit"], val_part[val_part["role"] == "score"]
fit_test, score_test = test_part[test_part["role"] == "fit"], test_part[test_part["role"] == "score"]


def make_log_residual_pipeline(params: dict) -> object:
    pre = ColumnTransformer(
        [
            ("cat", OneHotEncoder(handle_unknown="ignore", sparse_output=False), GROUP),
            (
                "num",
                make_pipeline(FunctionTransformer(np.log1p, validate=False), StandardScaler()),
                ["last", "lag_ha"],
            ),
        ]
    )
    return make_pipeline(pre, XGBRegressor(**params, n_jobs=1, random_state=7))


def eval_mae(pipe, fit_df: pd.DataFrame, score_df: pd.DataFrame) -> float:
    y_resid = np.log1p(fit_df["actual"]) - np.log1p(fit_df["last"])
    pipe.fit(fit_df[INPUTS], y_resid)
    pred = np.maximum(0.0, np.expm1(np.log1p(score_df["last"]) + pipe.predict(score_df[INPUTS])))
    return float(np.mean(np.abs(pred - score_df["actual"])))


# COMMAND ----------
# MAGIC %md
# MAGIC ## Optuna HPO on validation origin (2023)

# COMMAND ----------

mlflow.xgboost.autolog(log_input_examples=True)


def objective(trial: optuna.Trial) -> float:
    params = {
        "max_depth": trial.suggest_int("max_depth", 2, 4),
        "n_estimators": trial.suggest_int("n_estimators", 30, 150),
        "learning_rate": trial.suggest_float("learning_rate", 0.01, 0.15, log=True),
        "reg_lambda": trial.suggest_float("reg_lambda", 1.0, 20.0, log=True),
    }
    with mlflow.start_run(nested=True):
        mae = eval_mae(make_log_residual_pipeline(params), fit_val, score_val)
        mlflow.log_metric("val_mae_2023", mae)
        return mae


with mlflow.start_run(run_name="hpo_regional_yield_shadow"):
    study = optuna.create_study(direction="minimize")
    study.optimize(objective, n_trials=20)

# COMMAND ----------
# MAGIC %md
# MAGIC ## Evaluate winner on untouched 2024 test origin & register as `@challenger`

# COMMAND ----------

lag_test_mae = float(np.mean(np.abs(score_test["last"] - score_test["actual"])))

with mlflow.start_run(run_name="best_shadow_challenger"):
    best_pipe = make_log_residual_pipeline(study.best_params)
    test_mae = eval_mae(best_pipe, fit_test, score_test)
    mlflow.log_metrics(
        {
            "val_mae_2023": study.best_value,
            "test_mae_2024": test_mae,
            "lag_baseline_mae_2024": lag_test_mae,
            "beats_lag_2024": float(test_mae < lag_test_mae),
        }
    )
    info = mlflow.sklearn.log_model(best_pipe, name="model", registered_model_name=FULL_NAME)

# Shadow rule: point @challenger only; never overwrite @prod automatically.
client = MlflowClient(registry_uri="databricks-uc")
client.set_registered_model_alias(FULL_NAME, "challenger", info.registered_model_version)

dbutils.notebook.exit(
    json.dumps(
        {
            "model_version": info.registered_model_version,
            "alias": "challenger",
            "val_mae_2023": round(study.best_value, 4),
            "test_mae_2024": round(test_mae, 4),
            "lag_baseline_mae_2024": round(lag_test_mae, 4),
        }
    )
)
