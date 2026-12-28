# Spiral 1 regional yield review

Read-only inspection of the shared checkout and local archive. Keep the models offline. The historical benchmark may inform a compatible example worksheet. No field outcome, savings, or commercial effect is established.

## Evidence and reproduction

From the AgriQill backend, inspect research/myanmar/export_benchmarks.py. Import its build function with Python -B and pass Path.home() / "AgriQillData". Avoid the script entry point for read-only verification because it replaces the snapshot. I serialized the returned object in memory with sorted keys, compact separators and allow_nan=False. It matched regional-v1.json byte for byte. SHA-256 was 4711c39165d1ad6e5ce99bc09f5d998122675535acee42451dafdd230198c069, matching agriquill/api/benchmarks.py.

The archive contains data/metadata/manifest.json, data/raw/{2351,2361,2370,2371,floods}.pdf, data/validated, data/features/yield.csv and Parquet, models/agriqill/yield/{run.json,predictions.csv,predictions.parquet}, four year-by-experiment joblib files and reports/{SOURCE_AUDIT.md,DATA_QUALITY_REPORT.md,metrics.csv}. Export checks passed including the recorded artifact hashes. I did not deserialize models, retrain, reacquire publications or independently transcribe PDFs. Confirm reuse rights before redistribution.

The release has 3,143 reconciled regional crop rows across 2017–18 through 2024–25 with uneven coverage. CSO via MMSIS edition 2371 supplies both score years. For Ayeyarwady paddy, Table 3.03 PDF page 106 gives derived yields 4.61478 and 4.87626 tonnes per harvested hectare for 2023–24 and 2024–25. Compute differences before rounding. Earlier records can be nonconsecutive.

## Archived prediction audit

I grouped predictions.csv by year and experiment and recomputed mean absolute differences from actual in t/ha. Fit counts and warning counts come from run.json.

| Origin and split | Fit | Scored | Two-year lag | Mean | Ridge | XGBoost | MLP | Blend | Warnings |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 2023 temporal | 298 | 255 | 0.4110 | 0.4325 | 19.5554 | 2.0291 | 1.1747 | 0.7854 | 1 |
| 2023 held regions | 242 | 43 | 0.1870 | 0.2522 | 19.8015 | 2.1896 | 1.4181 | 0.8627 | 1 |
| 2024 temporal | 1106 | 175 | 0.2806 | 0.2953 | 1.0378 | 0.3901 | 0.3403 | 0.3475 | 1 |
| 2024 held regions | 917 | 29 | 0.2937 | 0.3177 | 1.0897 | 0.4080 | 3.1431 | 1.5965 | 0 |

The lag wins every comparison. Investigate extreme 2023 Ridge residuals and the 2024 held-region MLP error by crop, units and outliers before further use. REGIONAL_RELEASE.md reports neural rerun variability and convergence warnings. The prediction CSV audit checks stored arithmetic only.

## Leakage and transfer boundaries

- pipeline/training.py lines 24–71 and 127–151 select vintages by catalogue entry through 2023-04-30 or 2024-03-31. Across 1,834 feature rows I found zero violations of lag availability by cutoff, fit versus score label timing or exact two-year separation. Catalogue entry is a proxy for availability. Fit examples use origin-time revisions and can share an edition with their lag. Do not interpret them as data available at each earlier forecast date. Reconstruct each historical vintage before claiming prospective skill.
- Preprocessing fits on training rows. The Mandalay and Shan split removes those areas from fit but uses their own earlier yields and harvested areas for scoring. It measures transfer with local history. It cannot establish cold-start performance. Held-region scores overlap the temporal sample. Never pool them as independent tests.
- Farm Sim components/RegionalRecords.tsx and Hybrid.tsx preview and apply a historical value. agriquill/api/comparison.py resolves its ID and version, requires matching region, paddy, unspecified season and availability by both worksheet start and today. Overrides remain assumptions. agriquill/api/scenario.py derives example geography server-side and leaves owned contract regions unset. Keep owned transfer disabled until independently verified. The worksheet does not run a fitted model.

## Minimum validation before any stronger claim

1. Freeze source checksums, revisions, units, geography and availability dates. Reconcile production divided by harvested area against sampled pages. Reject duplicates and missing denominators. Report excluded pairs and changes in crop coverage.
2. Freeze preprocessing and candidate selection before a new untouched origin. Require unique crop, region, season and period keys, strictly historical features, disjoint training and scoring labels and explicit holdout exclusions. Compare identical pairs against lag and mean. Report counts, MAE, RMSE and denominator-safe WAPE by crop and region, with uncertainty across origins. Repeat fits under locked versions and investigate convergence.
3. Exercise tests/test_regional_benchmarks.py, tests/test_comparison.py and the connectedScenario browser walkthrough in an isolated fixture. Verify missing or changed snapshot, mismatched geography, future entry, manual override, undo and absent costs. This review executed no services or test suites.
4. Eligible label here is regional crop yield. Farm yield needs dated parcel harvests and area. Daily water needs calibrated device readings. Failure, post-harvest loss and margin require independently observed events, lot balances, realized prices and costs. GRDP needs consistent regional value-added series with fiscal periods and price bases. The separate 2015 flood estimates, missing Tanintharyi entry and simulations cannot supply these labels. Missing outcomes remain unknown.
