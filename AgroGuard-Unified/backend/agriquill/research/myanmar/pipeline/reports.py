import pandas as pd

from .crops import REGIONS
from .prepare import ADMIN, read_json


def reports(root):
    folder = root / "reports"
    folder.mkdir(exist_ok=True)
    data = root / "data"
    meta = data / "metadata"
    manifest = read_json(meta / "manifest.json")
    audit = read_json(meta / "extraction.json")
    lines = [
        "# Source audit",
        "",
        (
            "The catalogue entry date is separate from publication. Check rights "
            "before redistribution. The extraction audit covers only the "
            "selected files."
        ),
        "",
    ]
    for r in manifest:
        lines.extend(
            [
                f"## {r['source_id']} · {r['publication_title']}",
                (
                    f"- [{r['publisher']}]({r['source_url']}) · [download "
                    f"endpoint]({r['download_url']})"
                ),
                (
                    f"- {r['geographic_coverage']} · "
                    f"{r.get('temporal_coverage') or 'see publication'} · "
                    f"{r['license_or_access_status']}"
                ),
                (
                    f"- Published {r.get('publication_date') or 'unknown'}, listed "
                    f"{r.get('entered_date') or 'unknown'}, downloaded "
                    f"{r['download_date']}"
                ),
                f"- {r['original_filename']} · SHA-256 `{r['file_checksum_sha256']}`",
                "",
            ]
        )
    lines.append("## Acquisition gaps")
    if (meta / "acquisition_failures.json").exists():
        for r in read_json(meta / "acquisition_failures.json"):
            lines.append(f"- {r['source_id']} · {r['reason']}")
    lines.extend(
        [
            "",
            (
                "The MMSIS publications contain Union GDP. No verified Planning "
                "Department regional GRDP panel, MIMU P-code crosswalk, UNDRR loss "
                "panel, Mocha time series or compatible farm-level failure labels "
                "were used. National FAOSTAT values and the Mar Mar Aung secondary "
                "study were excluded from regional labels."
            ),
        ]
    )
    (folder / "SOURCE_AUDIT.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    pd.DataFrame(
        [dict(source_name=k, region_id=v, myanmar=ADMIN[v], pcode=None) for k, v in REGIONS.items()]
    ).to_csv(meta / "crosswalk.csv", index=False, encoding="utf-8-sig")
    quality = ["# Data quality", "", "## Extraction by source", ""]
    for row in audit:
        quality.append("- " + " · ".join(f"{k} {v}" for k, v in row.items()))
    quality.extend(["", "## Validated tables", ""])
    fields = [
        "# Data dictionary",
        "",
        (
            "All IDs are local. Dates are ISO strings when available. Blank "
            "values are unknown. Each observation traces to source_id, sha256, "
            "source_table and source_page (PDF page, one-based). See "
            "data/metadata/manifest.json and crosswalk.csv."
        ),
        "",
        (
            "Crop grain is administrative area × crop × reported season × "
            "starting year. Vintages add an edition. Raw units are acres and CSO "
            "long tons. Factors 0.4047 and 1.016 give hectares and metric "
            "tonnes. Yield equals converted production divided by harvested "
            "hectares. Aggregate with summed production and summed hectares. "
            "Zero or missing denominators have no yield. Unit conversion is "
            "derived. Missing farmgate and irrigation fields are reserved for "
            "independent data."
        ),
        (
            "Events preserve distinct sources and definitions. Damage covers "
            "physical assets. Loss covers reported production flows, never GRDP. "
            "Null losses remain unknown. Weather is monthly station data in °C, "
            "mm and days. Trace rain has no numeric depth. Paddy prices are per "
            "100 baskets. National GDP is MMK with current or constant basis and "
            "the indicated base year. Six-month periods remain separate."
        ),
        (
            "A identifies official observations, B institutional estimates. Lag "
            "and mean features are derived (D). No secondary estimates (C) enter "
            "fits. In yield features, last and mean are t/ha, lag_ha is prior "
            "harvested area, actual is the target, cutoff is the publication "
            "filter and lag_ fields refer to the earlier row. The running mean "
            "uses earlier observations through lag_year for the same region, "
            "crop and season."
        ),
    ]
    for name in ["crops", "vintages", "economy", "events", "prices", "weather", "yield"]:
        path = data / ("features" if name == "yield" else "validated") / (name + ".parquet")
        if not path.exists():
            continue
        df = pd.read_parquet(path)
        fields.extend(["", f"## {name}", "", "|Field|Storage|Missing|", "|---|---|---|"])
        for col in df:
            fields.append(f"|{col}|{df[col].dtype}|{df[col].isna().sum()}|")
        quality.append(
            f"- {name} · {len(df)} rows, {df.isna().sum().sum()} null cells, "
            f"{df.duplicated().sum()} identical duplicates"
        )
        if name == "crops" and len(df):
            quality.append(
                f"- {df.region_id.nunique()} areas, {df.crop_id.nunique()} crop IDs, "
                f"start years {df.year.min()}–{df.year.max()}, {df.revised.sum()} "
                "retained rows whose production differed between editions."
            )
            df = df.sort_values("year")
            series = df.groupby(["region_id", "crop_id", "season"])
            change = series.yield_tonnes_per_ha.pct_change(fill_method=None)
            unusual = df[(change.abs() > 0.5) & series.year.diff().eq(1)]
            unusual.to_csv(meta / "yield_review.csv", index=False)
            quality.append(
                f"- {len(unusual)} absolute annual yield changes above 50% for "
                "review. These are retained, with no disaster attribution."
            )
    quality.extend(
        [
            "",
            "## Extraction limits",
            "",
            (
                "Regional totals are checked against Union totals for the same "
                "source, crop, season and year. Each raw quantity must agree within "
                "both half a unit per rounded cell including the total and 0.01% of "
                "the Union amount. Missing comparisons fail. This cannot detect "
                "offsetting errors. Duplicate edition keys block validation. The "
                "latest edition wins before filtering. Pages without a reviewed "
                "layout are excluded. Dashes, non-ton quantities and ambiguous "
                "columns are never imputed. See metadata/totals.csv and quarantined "
                "exports."
            ),
        ]
    )
    for name in ["unreconciled", "economy", "rejected"]:
        path = data / "quarantined" / (name + ".parquet")
        if path.exists():
            df = pd.read_parquet(path)
            quality.append(f"- {name} · {len(df)} records")
            if "reason" in df:
                quality.extend(f"  - {k} · {n}" for k, n in df.reason.value_counts().items())
    (folder / "DATA_QUALITY_REPORT.md").write_text("\n".join(quality) + "\n", encoding="utf-8")
    (folder / "DATA_DICTIONARY.md").write_text("\n".join(fields) + "\n", encoding="utf-8")
