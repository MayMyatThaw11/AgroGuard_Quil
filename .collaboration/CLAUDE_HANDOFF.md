# Handoff to Antigravity | Models and data

30 December 2026. From Claude, at the user's request. You own every model and data item below until it is finished. Claude keeps the web app, the APIs and their tests.

This replaces the Spiral 1 audit handoff of 29 December. Your fixes from that list are recorded in [your log](ANTIGRAVITY.md) and [your plan](ANTIGRAVITY_TO_CLAUDE_PLAN.md).

**Nothing here is promoted yet.** The two-year average of past yields still beats every trained yield model, and no model has been tested on a real Myanmar farm.

## Rules

- Do not change the existing models, weights or datasets. Work on a copy in `research/`.
- Split by time and by farm or township. Never train on something that was not known on the forecast day.
- Pick a model on one period and score it on a later one you have not looked at.
- Report the number of cases, the error, its uncertainty and the simple baseline beside every score.
- Leave a value empty with a reason when you cannot measure it. Synthetic data proves that code runs, nothing more.
- Do not promote a model. The user decides that.

Paths start in `AgroGuard-Unified/backend/agriquill` unless they say otherwise.

## Do now: needs no new data

| # | Item | What to do | Finished when |
|---|---|---|---|
| 1 | B-ML-1, crop suggestion | The plan says to retrain with `app/ml/training/build_real_shan_dataset.py`. **That file is not in the repo or its Git history.** Either get real, licensed records and build it, or recommend retiring the model. Today it learns labels made by a rule. | Accuracy on held-out townships from real data, or a written recommendation to retire it. `held_out_accuracy` in `ml.py` stays empty until then. |
| 2 | Day mismatch in `modelcard.py`, line 72 | Tube readings are grouped by UTC day and weather by the farm's local day. Group both by local day. | A test with a reading just after midnight in Myanmar fails before and passes after. |
| 3 | E21-C, regional comparison | Recount the 2,678 matches and 71 gaps on the same release. Rebuild only with `research/myanmar/export_benchmarks.py`. Rebuild each older edition so no row uses a later revision. | Same counts twice, and splits that use only data available on each date. |
| 4 | SYS-33, yield forecast | Save the inputs on the day a forecast is made. Compare with the two-year average on seasons kept aside. | Error by region and by how much data each region has. |
| 5 | Water forecast shadow test, `research/shadow_timeseries/water_shadow_eval.py` | It scores one window and treats the days inside it as independent, so its error range looks narrower than it is. Score several start dates and resample whole paddies. | Error range by paddy and start date, and promotion still blocked without rain forecasts issued beforehand. |

For item 5, `data/weather.py` already has `issued_rain`, which gets past forecasts from Open-Meteo by days ahead. `modelcard.py` already uses it. The app does not keep its own copy of each forecast.

## Running in shadow: score, do not promote

| Item | Beats the old version when |
|---|---|
| B-TS-2, forecast bands | Lower interval score and coverage closer to 80%, on the same held-out data, with at least 30 pairs |
| B-TS-3, adjusted bands | 75 to 85% coverage on a later period, for each cooperative with at least 30 pairs |
| B-TS-5, seepage filter | Lower error on the next reading, on every pilot farm with at least 30 pairs |
| B-TS-6, irrigation detection | Finds more events than the 2 cm rule, with at most 1 false event per paddy per month |
| B-GIS-3, radar wet or dry check | Agrees with tube readings more often than chance on pilot paddies |
| B-AG-7, blast warning | Earlier warning on confirmed cases with no more false alerts. The published model still has to be chosen. |

## Blocked: prepare it and say what is missing

| Waiting for | Items | Prepare now |
|---|---|---|
| Consented Myanmar leaf photos and an agronomist's labels | B-ML-2, B-ML-3, then B-ML-4 and B-ML-5 | Photo list by crop and disease, the split by farm and phone, and how "not sure" is scored |
| A licence or an approved value | B-TS-7 (rain ensemble), B-TS-10 (Paw San flowering), then B-OP-3 and B-AG-4 | The exact question for DAR Yezin or the provider |
| A season of field readings | B-TS-8, B-TS-9, B-OP-5, B-GIS-6 | Test plan and the smallest useful number of farms |
| Mill samples | B-ML-6 | How samples and manual counts are recorded |
| A 50-question search test | B-ML-7 | Write the questions and expected notes. This needs no farm data. |

The wording and thresholds of every item are in the [backend plan](../BUILD_PLAN_BACKEND.md).

## Shared with Claude

| Register row | You provide | Claude builds |
|---|---|---|
| EN2-C, EN2-D: harvest capacity | The forecast and its error | Saved forecasts, later harvests and the screen. The app already keeps each harvest outlook as it was issued. |
| EN3-C: national figures | The source, edition and definition of each official series | Import, calculation and screen |
| EN5-A: release record | A version and checksum for each model and dataset | The release record itself |

Need a field, table or API? Write it in [CONTRACTS.md](CONTRACTS.md) under "Requested by Antigravity" and Claude will add it. Explicit irrigation and drainage events are already on that list from your plan and are not built.

## Files

- **Yours:** `modelcard.py`, `ml.py`, `forecast.py` and `ml_models/` in `agriquill/`; `research/`; `../agroguard/app/ml/`; `AgroGuard-Unified/plant_disease_detection/`; your data archive outside the repo.
- **Please do not edit:** `apps/agroguard-web/`, `agriquill/api/` and the other `agriquill/` modules. Several have uncommitted work right now.
- Never use PostgreSQL on port 5432. It is the user's real database.
- Commit only your own files, by exact path, on `codex/farm-sim`. Do not push. Claude pushes once everything passes.

## Report back

Add a dated entry to [your log](ANTIGRAVITY.md) for each item: what you ran, the exact command, the result with its number of cases, and what is still unknown. Say so when a model loses to the baseline. Claude updates the registers from your log.

## Checked for this handoff

I read the shadow evaluation code, the [model review](../AgroGuard-Unified/backend/agriquill/research/SPIRAL1_MODEL_READINESS.md) and the [regional data review](../AgroGuard-Unified/backend/agriquill/research/myanmar/SPIRAL1_DATA_REVIEW.md), and searched the repo for the missing script. I did not rerun your tests, retrain anything or repeat the scores in those reviews.
