-- BigQuery AI & ML Shadow Template for AgriQill Paddy Water-Level Time-Series
-- Follows bigquery-ai-ml + ml-best-practices:
--   1. Mandatory data exploration (ML.DESCRIBE_DATA + SELECT LIMIT 10)
--   2. Strict chronological two-way split (history vs untouched actuals) for AI.EVALUATE
--   3. Zero-shot TimesFM 2.5 forecasting (AI.FORECAST), anomaly detection (AI.DETECT_ANOMALIES),
--      structural change points (ML.DETECT_CHANGE_POINTS), and irrigation causal impact (AI.CAUSAL_EFFECT)
-- Replace `<project>.<dataset>` with your configured BigQuery project and shadow dataset.

CREATE SCHEMA IF NOT EXISTS `<project>.agriquill_shadow_ml`;

-- 1. Mandatory Exploration: Schema & distribution profile
SELECT *
FROM ML.DESCRIBE_DATA(
  TABLE `<project>.agriquill_shadow_ml.paddy_tube_daily`
);

SELECT *
FROM `<project>.agriquill_shadow_ml.paddy_tube_daily`
ORDER BY farm_id, parcel_id, observed_date
LIMIT 10;

-- 2. Structural breaks & seasonality diagnostics (irrigation/monsoon regime shifts)
SELECT *
FROM ML.DETECT_CHANGE_POINTS(
  TABLE `<project>.agriquill_shadow_ml.paddy_tube_daily`,
  timestamp_col => 'observed_date',
  data_col => 'water_depth_cm',
  id_cols => ['farm_id', 'parcel_id']
);

SELECT *
FROM ML.SEASONALITY(
  TABLE `<project>.agriquill_shadow_ml.paddy_tube_daily`,
  timestamp_col => 'observed_date',
  data_col => 'water_depth_cm',
  id_cols => ['farm_id', 'parcel_id']
);

-- 3. Strict chronological evaluation using TimesFM 2.5 (AI.EVALUATE)
--    Split date must separate history strictly before the evaluation horizon.
SELECT *
FROM AI.EVALUATE(
  (
    SELECT farm_id, parcel_id, observed_date, water_depth_cm
    FROM `<project>.agriquill_shadow_ml.paddy_tube_daily`
    WHERE observed_date < DATE '2026-12-01'
  ),
  (
    SELECT farm_id, parcel_id, observed_date, water_depth_cm
    FROM `<project>.agriquill_shadow_ml.paddy_tube_daily`
    WHERE observed_date >= DATE '2026-12-01'
      AND observed_date < DATE '2026-12-11'
  ),
  data_col => 'water_depth_cm',
  timestamp_col => 'observed_date',
  id_cols => ['farm_id', 'parcel_id'],
  model => 'TimesFM 2.5'
);

-- 4. Shadow 10-day forecast (80% interval matching AgriQill P10/P90 convention)
SELECT *
FROM AI.FORECAST(
  TABLE `<project>.agriquill_shadow_ml.paddy_tube_daily`,
  data_col => 'water_depth_cm',
  timestamp_col => 'observed_date',
  id_cols => ['farm_id', 'parcel_id'],
  horizon => 10,
  confidence_level => 0.80,
  model => 'TimesFM 2.5'
);

-- 5. Sensor spike / anomaly screening (point anomalies vs management events)
SELECT *
FROM AI.DETECT_ANOMALIES(
  TABLE `<project>.agriquill_shadow_ml.paddy_tube_daily`,
  data_col => 'water_depth_cm',
  timestamp_col => 'observed_date',
  id_cols => ['farm_id', 'parcel_id']
);
