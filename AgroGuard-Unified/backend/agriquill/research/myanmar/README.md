# Myanmar regional research

This directory is separate from the farm map API. Only the historical event figures in the map have a direct counterpart in this archive. No fitted artifact is loaded by the live service.

## Run locally

Use PowerShell from this directory. The verified environment is Windows with Python 3.12 and curl on PATH. Keep the archive outside the repository. On the current machine the virtual environment and archive already exist. For a fresh install run the first block once.

```powershell
$lab = Join-Path $HOME AgriQillData
py -3.12 -m venv "$lab/venv"
& "$lab/venv/Scripts/python.exe" -m pip install -r requirements.txt
```

```powershell
$p = "$HOME/AgriQillData/venv/Scripts/python.exe"
$env:OMP_NUM_THREADS = '1'
$env:OPENBLAS_NUM_THREADS = '1'
& $p -m pipeline acquire --dry-run
& $p -m pipeline acquire --retry
& $p -m pipeline all --offline
& $p -m pytest -q --noconftest -o addopts='' tests
```

Dry runs list fixed sources and already cached catalogue entries. Online acquisition attempts public catalogue discovery, including older pages. It checks robots policy and skips unavailable downloads. Inspect `data/metadata/acquisition_failures.json` even after a successful partial run. The existing run used cached public catalogue HTML in `inspect/page1.html`. A fresh online run depends on the publisher returning equivalent markup. Keep original PDFs, metadata and catalogue snapshots together for replay. A checksum mismatch needs a separate verified copy and manual review.

The stages in order are `acquire`, `extract`, `clean`, `validate`, `features`, `train`, `evaluate`. Use `python -m pipeline reports` to refresh the non-model reports. Invoke the environment's Python throughout. Add `--force` to extract to rebuild cached page text. Repeat `--source 2371` and other IDs with acquire or extract. Region and crop filters such as `--region Mandalay --crop paddy --start 2018 --end 2024` apply at the features stage, including lag history. Each stage replaces its output. Use a separate `--root` for subsets, repeat that option at every stage and rerun all subsequent stages. An empty or narrow subset can leave no trainable fold. Only artifacts listed in the latest run.json belong to that fit.

## Evidence

- [MMSIS catalogue](https://www.mmsis.gov.mm/sub_menu/statistics/fileDb.jsp?code_code=005) provides the agricultural editions. Tables 3.02 and 3.03 supply Union checks and regional records. The parser recognizes specific layouts, drops shorter crop periods and rejects non-ton production. It checks matched totals before keeping labels. Detached Apr–Mar labels are supported only for recognized Union layouts in 2351 and 2361. Page text comes from PDFium. No OCR guesses, spatial interpolation or cash conversion from a generic basket.
- Section IV covers national prices and GDP. Ambiguous periods stay separate. Current and constant series have distinct keys. [CSO](https://csostat.gov.mm/PublicationAndRelease/MyanAgricultureMyanmar) and [MOALI](https://www.moalidop.gov.mm/home-page/statistics) are additional publication entry points. MOALI crop damage and the [2015 joint assessment, Table 6](https://documents.worldbank.org/curated/en/646661467990966084/pdf/103631-WP-P157276-PUBLIC-PFLNA-Report-2016.pdf#page=52) measure different outcomes. Never sum their monetary and area columns. The separate MOALI station document has no validated parser here. Weather comes from CSO Table 1.02, a partial set of station observations from 2025. Its dates exclude it from both yield fits.
- No verified [MIMU](https://www.themimu.info/baseline-datasets) P-code join or [DesInventar](https://desinventar-api.undrr.org/DesInventar/main.jsp?countrycode=mmr&lang=EN) loss panel. The [Mocha assessment](https://www.worldbank.org/en/country/myanmar/publication/global-rapid-post-disaster-damage-estimation-grade-report) and older 2346 publication were unavailable in the archive. The Mar Mar Aung paper is secondary evidence. National series cannot stand in for GRDP. A published crop loss multiplied by a compatible price would describe lost production value only.
- Reports are under `$HOME/AgriQillData/reports`. Use the source audit, quality report, dictionary, model evaluation and metrics CSV together. Check the raw page and reconciliation report before relying on a specific cell. The price and event tables have limited coverage. Use no data commercially without confirming rights.

## Evaluation and new evidence

The new benchmark is regional yield. The farm API's depth, next reading, decision, harvest, national yield and synthetic crop evidence stay separate. AgroGuard recommendations, disease detection and water forecasts do not gain independent labels from regional annual statistics. The experiment does not train these services. Predictions use two reporting labels of lag, two release cutoffs, a geographic holdout and a fixed blend. This is supervised fitting from scratch. No general neural pretraining or release promotion is implied. Only load joblib files created locally and trusted.

For independently reviewed farm outcomes, run `python -m pipeline.outcomes <local-file.json>` on one JSON array with one record per farm and non-overlapping reporting period. Required fields are farm_id, source_id, region_id, period_start and period_end. Use ISO dates and numeric lost_ha with loss_observed_on, or reconciled margin_mmk, or both. Leave unmeasured values null. The summary counts co-occurrence and observed union once and shows unresolved farms. It does not infer national totals or determine whether the source is trustworthy. No real matched farm statements have been supplied.

The API repository's standalone `scripts/regional_loss.py` is a separate monthly lost-area experiment. It needs consecutive observations for a stable cohort. The two event publications cannot provide that series. Keep it offline.
