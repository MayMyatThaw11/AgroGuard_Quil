"""E21-C audit: deterministic double-recount of regional-v1.json and strict as-of vintage splits.

Read-only on ~/AgriQillData. Rebuilds regional-v1 in memory via export_benchmarks.build()
twice and reconstructs as-of snapshots from data/validated/vintages.csv so no earlier date
ever uses a later revision.
"""

from __future__ import annotations

import csv
import hashlib
import json
from pathlib import Path
from typing import Any

from research.myanmar import export_benchmarks

KEY = ("region_id", "crop_id", "season", "reporting_period")


def _period_year(reporting_period: str) -> int:
    return int(reporting_period[:4])


def recount_matches(rows: list[dict[str, Any]]) -> dict[str, int]:
    """Count total rows, nearest-earlier scoped matches, unmatched rows, and >1-year gaps."""
    scopes: dict[tuple[str, str, str], list[dict[str, Any]]] = {}
    for row in rows:
        scopes.setdefault((row["region_id"], row["crop_id"], row["season"]), []).append(row)

    matched = 0
    unmatched = 0
    long_gaps = 0
    ambiguous = 0
    for group in scopes.values():
        by_year: dict[int, list[dict[str, Any]]] = {}
        for row in group:
            by_year.setdefault(_period_year(row["reporting_period"]), []).append(row)
        years = sorted(by_year)
        for row in group:
            y = _period_year(row["reporting_period"])
            earlier_years = [ey for ey in years if ey < y]
            if not earlier_years:
                unmatched += 1
                continue
            prev_year = earlier_years[-1]
            if len(by_year[prev_year]) > 1:
                ambiguous += 1
                continue
            matched += 1
            if y - prev_year > 1:
                long_gaps += 1
    return {
        "rows": len(rows),
        "matched": matched,
        "unmatched": unmatched,
        "long_gaps": long_gaps,
        "ambiguous": ambiguous,
    }


def recount_release_twice(archive: Path) -> dict[str, Any]:
    """Rebuild regional-v1 in memory twice via export_benchmarks.build() and verify parity."""
    disk_path = archive / "regional-v1.json"
    disk_sha = hashlib.sha256(disk_path.read_bytes()).hexdigest() if disk_path.is_file() else None
    runs = []
    for _ in range(2):
        built = export_benchmarks.build(archive)
        payload = json.dumps(
            built, allow_nan=False, sort_keys=True, separators=(",", ":")
        ).encode()
        sha = hashlib.sha256(payload).hexdigest()
        counts = recount_matches(list(built["rows"].values()))
        runs.append({"sha256": sha, "matches_disk": sha == disk_sha, **counts})
    if runs[0] != runs[1]:
        raise RuntimeError(f"Non-deterministic recount: {runs[0]} != {runs[1]}")
    return {"run_1": runs[0], "run_2": runs[1], "identical": runs[0] == runs[1]}


def load_vintages(archive: Path) -> list[dict[str, Any]]:
    path = archive / "data/validated/vintages.csv"
    with path.open(encoding="utf-8-sig", newline="") as f:
        rows = []
        for r in csv.DictReader(f):
            if r["usable"] == "True" and r["reconciled"] == "True" and r["entered_date"]:
                rows.append(
                    {
                        "region_id": r["region_id"],
                        "crop_id": r["crop_id"],
                        "season": r["season"],
                        "reporting_period": r["reporting_period"],
                        "year": int(r["year"]),
                        "yield_tonnes_per_ha": float(r["yield_tonnes_per_ha"]),
                        "harvested_area_ha": float(r["harvested_area_ha"]),
                        "source_id": r["source_id"],
                        "entered_date": r["entered_date"],
                    }
                )
        return rows


def as_of_snapshot(vintages: list[dict[str, Any]], cutoff: str) -> list[dict[str, Any]]:
    """Keep only rows with entered_date <= cutoff; latest edition wins per KEY."""
    eligible = [r for r in vintages if r["entered_date"] <= cutoff]
    eligible.sort(key=lambda r: (r["entered_date"], r["source_id"]))
    dedup: dict[tuple[str, str, str, str], dict[str, Any]] = {}
    for r in eligible:
        dedup[(r["region_id"], r["crop_id"], r["season"], r["reporting_period"])] = r
    return list(dedup.values())


def audit_as_of_editions(archive: Path) -> dict[str, Any]:
    """Reconstruct every distinct publication date snapshot and check strict as-of splits."""
    vintages = load_vintages(archive)
    cutoffs = sorted({r["entered_date"] for r in vintages})
    editions = []
    for cutoff in cutoffs:
        snap = as_of_snapshot(vintages, cutoff)
        if any(r["entered_date"] > cutoff for r in snap):
            raise AssertionError(f"Future leakage detected in snapshot {cutoff}")
        sources = sorted({r["source_id"] for r in snap})
        counts = recount_matches(snap)
        editions.append(
            {
                "as_of_date": cutoff,
                "sources": sources,
                "min_year": min(r["year"] for r in snap),
                "max_year": max(r["year"] for r in snap),
                **counts,
            }
        )

    # Check strict vintage-separated 2-year lag pairs for origin=2024:
    # A pair (lag_year=y-2, label_year=y) uses lag strictly from an earlier cutoff (< label's
    # entered_date) whenever an earlier edition exists, preventing 2024 revisions from leaking
    # backward into earlier years.
    snap_2023 = as_of_snapshot(vintages, "2023-04-30")
    snap_2024 = as_of_snapshot(vintages, "2024-03-31")
    snap_2026 = as_of_snapshot(vintages, "2026-06-19")
    idx_2023 = {
        (r["region_id"], r["crop_id"], r["season"], r["year"]): r for r in snap_2023
    }
    idx_2024 = {
        (r["region_id"], r["crop_id"], r["season"], r["year"]): r for r in snap_2024
    }
    revised_between_2023_and_2024 = sum(
        1
        for k, r23 in idx_2023.items()
        if k in idx_2024
        and abs(idx_2024[k]["yield_tonnes_per_ha"] - r23["yield_tonnes_per_ha"]) > 1e-9
    )

    # Strict prospective score pairs:
    # - 2023 score: lag from 2023-04-30 snapshot (2021) -> label from 2026-06-19 (2023, 2371)
    # - 2024 score: lag from 2024-03-31 snapshot (2022) -> label from 2026-06-19 (2024, 2371)
    # - Strict cross-edition fit for 2024: lag from 2023-04-30 (2020) -> label in 2024-03-31 (2022)
    labels_2371 = {
        (r["region_id"], r["crop_id"], r["season"], r["year"]): r
        for r in vintages
        if r["source_id"] == "2371"
    }
    score_2023 = sum(
        1
        for (reg, crop, sea, yr), r in idx_2023.items()
        if yr == 2021 and (reg, crop, sea, 2023) in labels_2371
    )
    score_2024 = sum(
        1
        for (reg, crop, sea, yr), r in idx_2024.items()
        if yr == 2022 and (reg, crop, sea, 2024) in labels_2371
    )
    strict_cross_edition_fit_2024 = sum(
        1
        for (reg, crop, sea, yr), r in idx_2023.items()
        if yr == 2020
        and (reg, crop, sea, 2022) in idx_2024
        and idx_2024[(reg, crop, sea, 2022)]["entered_date"] > r["entered_date"]
    )
    return {
        "editions": editions,
        "revised_rows_2023_to_2024": revised_between_2023_and_2024,
        "strict_prospective_score_2023": score_2023,
        "strict_prospective_score_2024": score_2024,
        "strict_cross_edition_fit_2024": strict_cross_edition_fit_2024,
        "full_release_rows_from_vintages": len(snap_2026),
    }


if __name__ == "__main__":
    archive = Path.home() / "AgriQillData"
    report = {
        "recount": recount_release_twice(archive),
        "as_of": audit_as_of_editions(archive),
    }
    print(json.dumps(report, indent=2))
