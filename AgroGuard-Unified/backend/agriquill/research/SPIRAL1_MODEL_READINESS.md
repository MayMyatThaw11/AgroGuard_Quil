# Farm Sim model readiness | Spiral 1

Reviewed on 28 December 2026 against the local working tree based on `028b379`. [Reproducible inventory](spiral1_inventory.py) · [Checksums and scores](spiral1-model-evidence.json) · [Independent regional audit](myanmar/SPIRAL1_DATA_REVIEW.md).

**Decision.** Keep learned recommendations advisory. Continue Spiral 1 capture, access and replay tests. No model was retrained, promoted or validated on Myanmar farms in this review. The first investment should be reliable linked observations and outcomes. Another training run on generated labels cannot answer which crop would have made a farmer more money.

## What actually runs where

Paths below start in `AgroGuard-Unified`. The Farm Sim agronomy component imports `apps/agroguard-web/src/features/farm-simulation/lib/agroguard.ts`. A local file alone cannot establish that its service is running.

| Component | Evidence | Upgrade decision |
| --- | --- | --- |
| Crop suggestions in Agronomy | The client calls AgroGuard crop-suggestion. `backend/agroguard/app/ml/plant_recommender.py` calls GaussianNB and can fall back to dataset scoring. `crop_predictor.py` filters on crop bounds, can fall back to all crops, and scales the highest nonzero score to 96. Training CSV contains 5,880 rows, 49 labels and exactly 120 rows per label. No farm, date, harvest or observed margin columns. | Preserve the relative ranking disclosure. Expose the provider, rainfall period, fallback and zero-viable status. Withhold agronomic recommendations outside supported ranges. Require local outcome data before fitting a new ranker. |
| AgriQill crop prediction | `backend/agriquill/agriquill/ml.py` and `ml_models/` hold a copy of the township Random Forest and encoder. Their hashes match the AgroGuard files. Identical township CSVs contain 2,000 rows and five labels. All labels match the generator's conditional rules. The plant catalogue is a scoring lookup. | Count the duplicate artifacts once. Keep for demonstration and regression testing. The rules generate crop labels, while yield and grain price are generated separately. Neither validates profit or suitability. |
| Leaf photos | The client targets the grouped prediction route. The loader in `plant_disease_detection/app/ml/model.py` checks for specific YOLO paths before PyTorch and ONNX. Five MobileNetV3 Large checkpoints have 20, 6, 21, 21 and 18 output slots, including repeated background categories. All five have ONNX files. A separate AgroGuard ResNet18 has 11 outputs. | Six strict CPU state loads and zero-input forward passes succeeded. This checks compatibility only. Measure per-crop recall, false alarm rate on healthy plants, rejection of unknowns, calibration and device latency. Check ONNX parity before changing providers. Evaluate before fine-tuning. |
| Other vision assets | YOLO run directories and `app/ml/weights/gatekeeper.joblib` exist. The group loader's preferred paths differ from the generic experiment directories. | No serving claim for these files. Require an actual route trace and matching taxonomy before inclusion. No joblib deserialization or ONNX inference in the inventory script. |
| Paddy water forecast | `backend/agriquill/agriquill/forecast.py` computes persistence, damped trend, water-balance regression and an optional PyTorch residual temporal convolutional network fitted to inputs. Quantile heads, dropout and conformal checks assess uncertainty. Separate filters and event detection appear in `modelcard.py`. | Highest priority for field data. The current selection can use realized rain in place of issued rain. It also excludes intervention windows and uses a single holdout for selection. A 30-pair minimum does not establish independent farms or prospective skill. Separate selection from the final test, mark observed-weather results retrospective and keep new candidates in shadow. |
| Regional yield | `research/myanmar/pipeline/training.py` compares two-year lag, mean, Ridge, XGBoost, a four-hidden-layer MLP and a blend. Local archive contains four split bundles. The UI uses a historical reference snapshot. | Keep the lag benchmark. Rebuild historical vintages and inspect extrapolation before any new training. Do not infer farm-specific yields or GDP from this table. |
| Harvest, pricing and operations | `harvest_score.py`, `yieldcast.py`, `market.py`, `season_match.py` and the farm simulation compare records, calculate baselines, estimate availability or apply constraints. | Keep stock accounting deterministic and separate from predicted harvest. No learned price, grade, payment-default or national GDP predictor established by this audit. |

## Regional verification

I recomputed mean absolute error in tonnes per harvested hectare from the archived predictions. Lower is better. Temporal and region holdouts overlap, so their counts must remain separate.

| Origin and test | Rows | Two-year lag | Mean | Ridge | XGBoost | MLP | Blend |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 2023 temporal | 255 | 0.4110 | 0.4325 | 19.5554 | 2.0291 | 1.1747 | 0.7854 |
| 2023 held regions | 43 | 0.1870 | 0.2522 | 19.8015 | 2.1896 | 1.4181 | 0.8627 |
| 2024 temporal | 175 | 0.2806 | 0.2953 | 1.0378 | 0.3901 | 0.3403 | 0.3475 |
| 2024 held regions | 29 | 0.2937 | 0.3177 | 1.0897 | 0.4080 | 3.1431 | 1.5965 |

The lag won all four comparisons. In the 2023 temporal split, Kachin sugarcane had a Ridge prediction of 1,159.27 versus a recorded 71.73 t/ha. That row accounts for 21.8% of the split's total absolute Ridge error. In the 2024 held regions, the MLP predicted 2.63 versus 25.70 t/ha for Mandalay betel leaves. Check crop units, range outside training, source transcription and the log inverse transform. Keep the original rows visible. Their causes have not been isolated.

## Data collection in order of decision value

1. **Tube reading and irrigation.** Record pseudonymous farm, plot, season, device and assignment revision, source event ID, local observation time, timezone, server acceptance, correction lineage, units, reference zero, calibration, manual cross-check, crop stage, observed rain, irrigation and drainage start/end and measured amount where available. Store forecast issue and valid times separately. Measure held-farm and forward-season MAE in cm by horizon, interval coverage and missed action windows. Compare with persistence and water balance. Report excluded intervention windows. [Open-Meteo previous runs](https://open-meteo.com/en/docs/previous-runs-api) can support retrospective checks. [NASA POWER](https://power.larc.nasa.gov/docs/services/api/temporal/) is a weather covariate source. Archive the actual forecast available when the decision was made.
2. **Crop choice and harvest.** Collect variety, planted and harvested area with measured units, soil sample depth/date/method, pH, rainfall window, irrigation access, inputs and labor, sowing and harvest dates, failed plots, moisture, weighed harvest and grade, unsold quantity, realized revenue, currency and all costs. Use replicated local comparisons or matched farms with explicit limitations. A single crop grown on a plot cannot label its best alternative. Measure realized net margin per planted hectare and downside risk against a predeclared local baseline.
3. **Disease referral.** With permission collect images grouped by plant, visit and farm. Include healthy, blurred, non-plant, lookalike and unseen conditions. Record crop, cultivar, symptoms, device, independent adjudication and confirmatory reference when available. Split before augmentation. Keep near-duplicates, repeated visits and farms together. Separate diagnosis from treatment approval.
4. **Buyer and route to market.** Connect verified lot, grade, moisture, listing, competing offers, actual sale, freight, rejection, spoilage, partial delivery and settled payment by date, market and unit. Keep unsold lots and cancelled orders. Compare net proceeds per offered kg including unsold stock and time to payment against the farmer's normal channel. [WFP market monitoring](https://docs.wfp.org/api/documents/WFP-0000175146/download/) supplies context. It cannot establish a farm's realized price.
5. **Regional review.** Retain published source, table/page, release time, edition, crop definition, season, geographic code and boundary version, production and harvested area. Reconcile area denominators and revisions. [MIMU GIS resources](https://www.themimu.info/gis-resources) support boundary matching. Official national accounts need separate authoritative sources. Keep platform coverage and national estimates distinct.

## Release conditions

Require documented collection rights and retention, no raw account identifiers or photo metadata in training exports, disjoint farm and time splits, frozen feature availability, versioned labels, paired baseline comparisons with uncertainty and subgroup review. Measure local speaker comprehension independently of prediction accuracy. Keep unknowns and abstentions visible. Never allow a model to submit a sale, allocate stock or operate equipment.

Run from `backend/agriquill` in the existing Python environment. The optional regional argument reads the archived prediction CSV. The vision flag uses local PyTorch weights only. The inventory writes JSON to stdout.

```powershell
.venv312\Scripts\python.exe research/spiral1_inventory.py --vision --regional "$HOME\AgriQillData\models\agriqill\yield\predictions.csv"
```

