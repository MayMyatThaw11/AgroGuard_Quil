"""Build the reviewed, local-only Myanmar regional release."""

import csv
import hashlib
import json
import math
from datetime import date
from pathlib import Path

REVIEWED = {
    "data/validated/crops.csv": "d3a5e2f354d06c14356c0a47cf450b14be3509a8b27e273a87ac9d2a1d013afb",
    "data/validated/events.csv": "b308a6d105d42b7e487537a869ebd2ff8b20221b94cc6dfd68e7e077f20e76ba",
    "reports/metrics.csv": "751ff14a863195466b94e2d1b87d54d919b5604928e9153a45e9d9bffb5f3e20",
    "models/agriqill/yield/run.json": (
        "262252f02843944e79f6929297b0f835172b971ab73724400666c5cce5f98280"
    ),
}


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def read(path):
    with path.open(encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def build(root):
    for path, expected in REVIEWED.items():
        if digest(root / path) != expected:
            raise ValueError(f"Review changed release before exporting {path}")
    manifest = json.loads((root / "data/metadata/manifest.json").read_text(encoding="utf8"))
    sources = {}
    for source in manifest:
        sid = source["source_id"]
        if sid in {"2371", "2370", "2361", "2351", "floods", "moali15", "moali1"}:
            checksum = digest(root / "data/raw" / (sid + ".pdf"))
            if checksum != source["file_checksum_sha256"]:
                raise ValueError(f"Source checksum failed for {sid}")
            sources[sid] = source
    rows = {}
    for r in read(root / "data/validated/crops.csv"):
        doc = sources[r["source_id"]]
        key = "/".join(r[k] for k in ("region_id", "crop_id", "reporting_period", "season"))
        if key in rows or r["reconciled"] != "True" or r["usable"] != "True":
            raise ValueError(key)
        if doc["file_checksum_sha256"] != r["sha256"] or r["entered_date"] != doc["entered_date"]:
            raise ValueError(key)
        item = {
            k: r[k]
            for k in (
                "region_id",
                "region_name",
                "crop_id",
                "crop_name",
                "reporting_period",
                "season",
                "source_id",
                "source_table",
                "sha256",
                "data_quality_status",
                "raw_area_unit",
                "raw_mass_unit",
            )
        }
        for k in (
            "raw_harvested_acres",
            "raw_production_ton",
            "area_factor",
            "mass_factor",
            "harvested_area_ha",
            "production_tonnes",
            "yield_tonnes_per_ha",
        ):
            item[k] = float(r[k])
            if not math.isfinite(item[k]) or item[k] < 0:
                raise ValueError(key)
        area = item["raw_harvested_acres"] * item["area_factor"]
        mass = item["raw_production_ton"] * item["mass_factor"]
        if (
            area <= 0
            or not math.isclose(area, item["harvested_area_ha"])
            or not math.isclose(mass, item["production_tonnes"])
            or not math.isclose(mass / area, item["yield_tonnes_per_ha"])
        ):
            raise ValueError(key)
        rows[key] = dict(
            item,
            benchmark_id=key,
            source_page=int(r["source_page"]),
            revised=r["revised"] == "True",
            publisher=doc["publisher"],
            available_on=date.fromisoformat(r["entered_date"]).isoformat(),
            availability_basis="catalogue_entry",
            publication=doc["publication_title"],
        )
    runs = json.loads((root / "models/agriqill/yield/run.json").read_text(encoding="utf8"))["runs"]
    for run in runs:
        if digest(root / "models/agriqill/yield" / run["artifact"]) != run["sha256"]:
            raise ValueError("Model checksum mismatch")
        run["warnings"] = len(run["warnings"])
    floods = {}
    for r in read(root / "data/validated/events.csv"):
        if r["source_id"] == "floods":
            if r["sha256"] != sources["floods"]["file_checksum_sha256"]:
                raise ValueError("Flood source mismatch")
            floods[r["region_id"]] = {
                k: r[k] or None
                for k in (
                    "period",
                    "source_table",
                    "source_page",
                    "damage_mmk",
                    "loss_mmk",
                    "sector",
                )
            }
    return dict(
        schema=1, rows=rows, floods=floods, runs=runs, metrics=read(root / "reports/metrics.csv")
    )


if __name__ == "__main__":
    archive = Path.home() / "AgriQillData"
    target = archive / "regional-v1.json"
    payload = json.dumps(
        build(archive), allow_nan=False, sort_keys=True, separators=(",", ":")
    ).encode()
    temporary = target.with_suffix(".tmp")
    temporary.write_bytes(payload)
    temporary.replace(target)
    print(target, digest(target))
