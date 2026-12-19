import hashlib
import json

import numpy as np
import pandas as pd
import pypdfium2 as pdf

from .context import extract_context
from .crops import extract_crops

ADMIN = {
    "Kachin": "ကချင်",
    "Kayah": "ကယား",
    "Kayin": "ကရင်",
    "Chin": "ချင်း",
    "Sagaing": "စစ်ကိုင်း",
    "Tanintharyi": "တနင်္သာရီ",
    "Bago": "ပဲခူး",
    "Magway": "မကွေး",
    "Mandalay": "မန္တလေး",
    "Mon": "မွန်",
    "Rakhine": "ရခိုင်",
    "Yangon": "ရန်ကုန်",
    "Shan": "ရှမ်း",
    "Ayeyarwady": "ဧရာဝတီ",
    "Naypyidaw": "နေပြည်တော်",
}
KEY = ["region_id", "crop_id", "season", "year"]
TARGETS = ["raw_sown_acres", "raw_harvested_acres", "raw_production_ton"]


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    part = path.with_suffix(".tmp")
    part.write_text(
        json.dumps(data, ensure_ascii=False, indent=2, allow_nan=False), encoding="utf-8"
    )
    part.replace(path)


def pages(root, rec, force=False):
    file = (root / rec["path"]).resolve()
    if not file.is_relative_to((root / "data/raw").resolve()):
        raise ValueError("Raw path outside research archive")
    checksum = hashlib.sha256(file.read_bytes()).hexdigest()
    if checksum != rec["file_checksum_sha256"]:
        raise ValueError("Checksum failed for " + rec["source_id"])
    cache = root / "data/extracted" / (checksum + ".json")
    if force or not cache.is_file():
        out = []
        with pdf.PdfDocument(file) as doc:
            for page in doc:
                text = page.get_textpage()
                out.append(text.get_text_bounded())
                text.close()
                page.close()
        write_json(cache, out)
    return read_json(cache)


def extract(root, sources=None, force=False):
    data = root / "data"
    records = read_json(data / "metadata/manifest.json")
    tables = {k: [] for k in ("crops", "events", "weather", "prices", "economy", "rejected")}
    seen = set()
    audit = []
    for rec in records:
        sid = rec["source_id"]
        if sources and sid not in sources:
            continue
        if rec["file_checksum_sha256"] in seen:
            continue
        seen.add(rec["file_checksum_sha256"])
        texts = pages(root, rec, force)
        rows = {k: [] for k in tables}
        if sid.isdigit():
            symbols = " ".join(" ".join(texts).split()).lower()
            if (
                "ton long ton" in symbols
                and "1.016 metric ton" in symbols
                and "0.4047 hectares" in symbols
            ):
                rows["crops"], rows["rejected"] = extract_crops(texts, sid)
            else:
                rows["rejected"].append({"reason": "unconfirmed edition units"})
        if sid in {"2371", "2361", "2351", "floods", "moali15", "mocha"}:
            for key, items in extract_context(texts, sid).items():
                rows[key].extend(items)
        if not any(rows.values()):
            rows["rejected"].append({"reason": "unreviewed document layout"})
        audit.append(
            {
                "source_id": sid,
                "pages": len(texts),
                "text_pages": sum(bool(x.strip()) for x in texts),
                **{k: len(v) for k, v in rows.items()},
            }
        )
        for name, items in rows.items():
            for row in items:
                row.update(
                    source_id=sid,
                    sha256=rec["file_checksum_sha256"],
                    entered_date=rec.get("entered_date"),
                    publication_date=rec.get("publication_date"),
                )
                tables[name].append(row)
        print(json.dumps(audit[-1]), flush=True)
    if not tables["crops"] and not any(
        tables[k] for k in ("events", "weather", "prices", "economy")
    ):
        raise ValueError("No extractable sources selected")
    for name, items in tables.items():
        write_json(data / "extracted" / (name + ".json"), items)
    write_json(data / "metadata/extraction.json", audit)


def save(frame, base, name):
    base.mkdir(exist_ok=True, parents=True)
    frame.to_csv(base / (name + ".csv"), index=False, encoding="utf-8-sig")
    frame.to_parquet(base / (name + ".parquet"), index=False)


def clean(root):
    data = root / "data"
    for name in ("crops", "economy", "weather", "events", "prices", "rejected"):
        df = pd.DataFrame(read_json(data / "extracted" / (name + ".json")))
        if name == "rejected":
            save(df, data / "quarantined", "rejected")
            continue
        if not df.empty:
            df["evidence_category"] = "B" if name in ("events", "economy") else "A"
            if name == "events":
                for c in df.filter(regex="_area_acres$"):
                    df[c.replace("_acres", "_ha")] = df[c] * 0.4047
                df["event_id"] = df.source_id + "-" + df.region_id
                df["evidence_category"] = np.where(df.source_id == "floods", "B", "A")
            if name == "crops":
                df["irrigated_area_ha"] = None
                df["farmgate_price_mmk"] = None
                df["area_factor"] = 0.4047
                df["mass_factor"] = 1.016
                df["raw_area_unit"] = "acre"
                df["raw_mass_unit"] = "Ton (long ton per CSO symbols)"
        save(df, data / "processed", name)


def validate(root):
    data = root / "data"
    tables = {}
    for name in ("crops", "events", "weather", "prices", "economy"):
        df = pd.read_parquet(data / "processed" / (name + ".parquet"))
        if df.empty:
            save(df, data / "validated", name)
            if name == "crops":
                save(df, data / "validated", "vintages")
                save(df, data / "quarantined", "unreconciled")
            if name == "economy":
                save(df, data / "quarantined", "economy")
            tables[name] = 0
            continue
        if not set(df.region_id).issubset(set(ADMIN) | {"Union"}):
            raise ValueError("Unresolved geography in " + name)
        if name == "weather" and (
            (df.temperature_max_c < df.temperature_min_c).any()
            or (df.rainfall_mm < 0).any()
            or not df.month.between(1, 12).all()
            or not df.rainy_days.between(0, 31).all()
        ):
            raise ValueError("Invalid station measurements")
        if name == "prices" and (df.price_kyat <= 0).any():
            raise ValueError("Invalid harvest price")
        if name == "crops":
            if df.duplicated(["source_id"] + KEY).any():
                raise ValueError("Duplicate crop in edition")
            if (df[TARGETS] < 0).any().any() or (df.raw_harvested_acres > df.raw_sown_acres).any():
                raise ValueError("Invalid crop measurements")
            grouped = ["source_id", "crop_id", "season", "year"]
            union = df[df.region_id == "Union"].set_index(grouped)
            sub = df[df.region_id != "Union"]
            comp = sub.groupby(grouped)[TARGETS].sum().join(union[TARGETS], rsuffix="_union")
            comp["regions"] = sub.groupby(grouped).size()
            for k in TARGETS:
                comp[k + "_delta"] = comp[k] - comp[k + "_union"]
            comp["reconciled"] = np.logical_and.reduce(
                [
                    comp[k + "_delta"].abs().le((comp.regions + 1) / 2)
                    & comp[k + "_delta"].abs().le(comp[k + "_union"] * 0.0001)
                    for k in TARGETS
                ]
            )
            save(comp.reset_index(), data / "metadata", "totals")
            df = sub.merge(comp[["reconciled", "regions"]].reset_index(), on=grouped)
            df["usable"] = df.reconciled & df.yield_tonnes_per_ha.notna()
            df["revised"] = df.groupby(KEY).raw_production_ton.transform("nunique").gt(1)
            keep = df.sort_values(
                ["entered_date", "source_id"], na_position="first"
            ).drop_duplicates(KEY, keep="last")
            save(keep[keep.usable], data / "validated", "crops")
            save(df[~df.usable], data / "quarantined", "unreconciled")
            save(df[df.usable], data / "validated", "vintages")
            tables["crops"] = int(keep.usable.sum())
            continue
        if name == "events" and df.duplicated(["source_id", "region_id", "event"]).any():
            raise ValueError("Duplicate event row")
        if name == "economy":
            df = df.sort_values("source_id").drop_duplicates(
                ["year", "price_type", "period", "base_year"], keep="last"
            )
            bad = (
                df.agriculture_mmk
                + df.livestock_fishery_mmk
                + df.forestry_mmk
                - df.agriculture_livestock_forestry_mmk
            ).abs() > 210000
            save(df[bad], data / "quarantined", "economy")
            df = df[~bad]
        if name == "prices":
            df = df.sort_values("source_id").drop_duplicates(
                ["year", "season", "crop", "period"], keep="last"
            )
        if name == "weather" and df.duplicated(["year", "month", "station", "region_id"]).any():
            raise ValueError("Duplicate station month")
        save(df, data / "validated", name)
        tables[name] = len(df)
    write_json(data / "metadata/counts.json", tables)
    print(tables)
