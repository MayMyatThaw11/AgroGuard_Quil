# B-ML-1 Recommendation: Retire the Crop-Suggestion Classifier

Date: 2026-12-31  
Owner: Antigravity (Models and Data)  
Status: **Recommendation to retire** (`agriquill/ml.py` `VALIDATION["held_out_accuracy"]` remains `None`)

## Executive Summary

**Recommend retiring the trained B-ML-1 crop-suggestion classifiers** (`crop_model.joblib` RandomForest and `asean_crop_gnb.joblib` GaussianNB, vendored in `agriquill/ml_models/` and originally trained by `agroguard/app/ml/training/train_model.py`). Do **not** promote, retrain on synthetic data, or display a confidence score as field-validated accuracy.

## Evidence

1. **Missing training pipeline:** The script named in the plan (`app/ml/training/build_real_shan_dataset.py`) does not exist in the repository or its Git history.
2. **Circular synthetic labels:** `agroguard/app/ml/training/train_model.py` trains `GaussianNB` on `ASEAN_Top50_Crop_Training_Data_Verified.csv` (synthetically generated from `ASEAN_Top50_Crop_Rules_Cleaned.csv`) and `RandomForestClassifier` on `township_agricultural_data.csv` using only three scalar inputs (`soil_pH`, `rainfall_mm`, `temperature_c`). Any accuracy computed on these files only measures how closely the classifier memorizes the rule table that generated the labels.
3. **No licensed township-level outcome data available:** The local Myanmar archive (`~/AgriQillData`) contains regional (state/region-level) historical crop production and yield tables from CSO/MMSIS (`2351`, `2361`, `2370`, `2371`), not licensed township-level paired `(soil, climate, management -> realized crop suitability/profitability)` field trials.
4. **Agronomic insufficiency:** Recommending a "best crop" from three scalars (`soil_pH`, annual `rainfall_mm`, mean `temperature_c`) omits waterlogging/drainage, irrigation access, salinity, elevation, flood risk, labor/input cost, and market access—creating a high risk of misleading farmers with an unwarranted `confidence_percent`.

## Recommended Path Forward

1. **Retire the ML classifier** from active farm recommendations and keep `agriquill/ml.py` `VALIDATION["held_out_accuracy"] = None` (`validated_on_field_data = False`) until the user approves deprecation/removal of the endpoint.
2. **If crop suitability lookup is still wanted:** Replace the classifier with a transparent, deterministic lookup table citing published agronomic ranges (e.g., FAO EcoCrop or DAR Yezin regional crop calendars) that explicitly displays the rule source and missing local constraints instead of a model confidence percentage.
3. **Re-entry criteria (only if ever revived):** Obtain licensed, ground-truthed township-level crop performance records across at least two seasons, hold out entire townships for evaluation, beat a deterministic agronomic baseline on held-out townships with uncertainty bounds, and obtain explicit user sign-off before promotion.
