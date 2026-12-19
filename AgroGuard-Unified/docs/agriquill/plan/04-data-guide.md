# Myanmar data guide

[Engineering plan](README.md) · [Next actions](HANDOFF.md) · [API and ML design](02-api-simulation-and-ml.md)

## Where to look

The [research code and setup instructions](../../../backend/agriquill/research/myanmar/README.md) are tracked in Git. The working research archive is **outside the checkout** at `$HOME/AgriQillData` on the original Windows workstation. A clone contains neither the archive nor a trained production model. Keep that separation. Reuse and redistribution rights must be verified before sharing source material or publishing a derived snapshot.

The following paths are relative to that archive. They describe the files inspected while preparing the documentation at code baseline `5223466`.

| Location | Purpose |
|---|---|
| `data/raw/` | Original PDFs named by source ID. Match each to the manifest before extraction. |
| `inspect/page1.html` | Cached MMSIS catalogue used for publication discovery. Preserve it with the archive. |
| `data/metadata/manifest.json` | Source IDs, original names, publishers, URLs, timestamps, access notes, file checksums and coverage. Catalogue entry and publication dates differ. |
| `data/metadata/acquisition_failures.json` | Failed or unavailable publications. Keep a record of gaps when rerunning. |
| `data/metadata/crosswalk.csv`, `extraction.json`, `totals.csv`, `yield_review.csv` | Area aliases and extraction, reconciliation and anomaly review files in the metadata directory. |
| `data/extracted/`, `data/processed/`, `data/quarantined/` | Intermediate outputs and rejected or unresolved records. Keep rejected, unreconciled and ambiguous economic rows out of training. |
| `data/validated/` | CSV and Parquet versions of the six datasets below. Use either format once. |
| `data/features/yield.csv` and `yield.parquet` | Derived features for the offline regional yield experiment. |
| `models/agriqill/yield/` | Run metadata in `run.json`, predictions in CSV and Parquet and fitted temporal and regional holdout files. Never load an untrusted joblib file. |
| `reports/` | Read `SOURCE_AUDIT.md`, `DATA_QUALITY_REPORT.md`, `DATA_DICTIONARY.md`, `MODEL_EVALUATION.md` and `metrics.csv` together. |
| `venv/Scripts/python.exe` | Original isolated research environment. Recreate it using [the pinned requirements](../../../backend/agriquill/research/myanmar/requirements.txt) if needed. Keep it separate from the API environment. |

## Inventory and limits

| Validated file stem | Rows | What the rows represent |
|---|---:|---|
| `crops` | 3,143 | Reconciled regional crop rows across 15 area IDs, 41 crop IDs and reporting labels from 2017–18 through 2024–25. Coverage varies by crop and year. |
| `vintages` | 7,300 | Edition-specific crop records for historical reconstruction. Do not add them to the reconciled observations. |
| `events` | 27 | 14 regional assessment rows from the 2015 floods and 13 crop-area records from 2019–20. They have different definitions and units. |
| `weather` | 341 | Partial 2025 station-month records. Too late for the historical yield fits. They cannot supply live field telemetry. |
| `prices` | 22 | Union-level paddy prices with period and unit labels. Never copy a national quotation into a farm sale price automatically. |
| `economy` | 24 | Union-level economic series covering annual and shortened periods. Check price basis and base year. These cannot establish regional GDP loss. |

**Example lookup.** In `crops.csv` filter by `region_id=Ayeyarwady`, `crop_id=paddy`, `reporting_period=2024-2025` and `season=unspecified`. The publisher spells the region “Ayeyawady Region”. Source 2371, Table 3.03, PDF page 106 (printed page 98) reports 9,953,729 long tons on 5,124,596 harvested acres. The pipeline converts with factors 1.016 and 0.4047 respectively. Dividing the converted totals gives 4.876258… t/harvested ha. Display 4.88 and retain the unrounded value and source. No season-specific yield, farm loss or forecast is established by this row.

## Sources and file identity

- [MMSIS agricultural publications](https://www.mmsis.gov.mm/sub_menu/statistics/fileDb.jsp?code_code=005) — IDs 2371, 2370, 2361 and 2351. In this archive their titles cover 2016–17 to 2024–25, 2015–16 to 2023–24, 2014–15 to 2022–23 and 2021–22 respectively. A publication’s title range can exceed the usable rows.
- [World Bank flood and landslide assessment](https://documents.worldbank.org/curated/en/646661467990966084/pdf/103631-WP-P157276-PUBLIC-PFLNA-Report-2016.pdf) — `floods`, Table 6. Keep direct damage and losses separate. The table omits Tanintharyi.
- [MOALI crop area report](https://www.moalidop.gov.mm/wp-content/uploads/2021/02/15.Table_.pdf) — `moali15`. [MOALI weather publication](https://www.moalidop.gov.mm/wp-content/uploads/2021/02/1.Table_.pdf) — `moali1`, archived without a validated extraction. The accepted station rows come from CSO 2371 Table 1.02.

These SHA-256 values matched the seven local PDFs and manifest during the documentation pass. They identify the inspected bytes. They do not establish data accuracy, publishing rights or current download availability.

```text
1f4983a21fe4f8ae96ac1b35c582bac46319bbd1c6ba97cb2e81953bc8056250  2371.pdf
8d9e14a73c339a590bb082dc27980374e7a98b3868c27f8e7fee71a70430cdc2  2370.pdf
09f52ea6b1967d30f5bce72a8abd607dd0ae7594771bbb58d0860cee8ad0928c  2361.pdf
0d59b4978eadd9a70ebb430269d33eab6ecfb2938111357295b5e01fa45f1bae  2351.pdf
17238b5e5a75eb84802282347582a721cb550c5684d9157a857afd0e74f09c5d  floods.pdf
2b7ee103d1cdf745d3103372df1b1f0ed0247e6284620254e796c0901091a071  moali15.pdf
3e271d66c4fa8ec30c32da292f8ea7af20a8a82f0f9f44d49510e4fbb839ca39  moali1.pdf
```

## Recovery for another workstation

1. Read the [pipeline README](../../../backend/agriquill/research/myanmar/README.md) and [CLI](../../../backend/agriquill/research/myanmar/pipeline/__main__.py). Use an isolated Python environment and a separate working directory outside Git. The existing archive should remain unchanged.
2. For an authorized offline replay, copy the verified raw sources, metadata and catalogue cache to the new working root with their relative paths intact. Verify file hashes before running extraction. Without that cache, follow the documented acquisition procedure against the public sources, respecting access and license restrictions. Report failures. A new publisher revision needs separate reconciliation.
3. From `AgroGuard-Unified/backend/agriquill/research/myanmar`, pass the same `--root` to every stage. Use `acquire --dry-run` to inspect discovery. Run `all --offline` only against a prepared working copy. These commands refer to the existing `python -m pipeline` CLI. Rebuilding replaces generated artifacts. Keep partial or crop-filtered runs separate.
4. Compare the manifest, quarantine counts, matched totals, held-out pairs, model warnings and errors with the reports. Investigate differences before exposing values in the planned sidebar. Only an approved, minimal reference snapshot should enter the proposed farm service. If it is unavailable, keep the independent scenario accessible and label the missing comparison.

## Evidence still needed

The source audit lists 2346 and the Mocha report as missing from the cache. There is no verified MIMU P-code join, consistent township disaster panel, matched farm income and loss series, regional value-added panel or field-device validation. The [regional experiment](../../../backend/agriquill/research/myanmar/pipeline/training.py) evaluates historical crop yields. National prices, a synthetic replay, an annual yield change and a disaster assessment answer different questions. None establishes a causal benefit from the proposed software.
