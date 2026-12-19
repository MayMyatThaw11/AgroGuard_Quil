import argparse
import json
import math
from datetime import date
from pathlib import Path

from .prepare import ADMIN


def summarize(records):
    groups = {}
    seen = set()
    for row in records:
        region = row["region_id"]
        if region not in ADMIN:
            raise ValueError("Unknown region")
        if not all(isinstance(row[k], str) and row[k].strip() for k in ("farm_id", "source_id")):
            raise ValueError("Farm and source are required")
        start, end = (date.fromisoformat(row[k]) for k in ("period_start", "period_end"))
        identity = (row["farm_id"], start, end)
        if start > end or identity in seen:
            raise ValueError("Invalid period or duplicate farm outcome")
        seen.add(identity)
        area = row.get("lost_ha")
        margin = row.get("margin_mmk")
        for value in [area, margin]:
            if value is not None and (type(value) not in (int, float) or not math.isfinite(value)):
                raise ValueError("Invalid measurement")
        if area is not None and (
            area < 0 or not start <= date.fromisoformat(row["loss_observed_on"]) <= end
        ):
            raise ValueError("Invalid field loss or observation date")
        groups.setdefault((region, start, end), []).append((area, margin))
    for (region, start, end), samples in sorted(groups.items()):
        areas = [a for a, _ in samples if a is not None]
        margins = [m for _, m in samples if m is not None]
        paired = [(a, m) for a, m in samples if a is not None and m is not None]
        flagged = sum((a is not None and a > 0) or (m is not None and m < 0) for a, m in samples)
        yield dict(
            region_id=region,
            period_start=start.isoformat(),
            period_end=end.isoformat(),
            farms=len(samples),
            area_reports=len(areas),
            margin_reports=len(margins),
            reported_lost_ha=sum(areas) if areas else None,
            positive_loss_farms=sum(a > 0 for a in areas) if areas else None,
            negative_margin_farms=sum(m < 0 for m in margins) if margins else None,
            both_farms=sum(a > 0 and m < 0 for a, m in paired) if paired else None,
            paired_reports=len(paired),
            observed_either_farms=flagged if areas or margins else None,
            unresolved=sum(
                (a is None or m is None)
                and not (a is not None and a > 0 or m is not None and m < 0)
                for a, m in samples
            ),
        )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Summarize authorized, reconciled farm reports")
    parser.add_argument("input", type=Path)
    rows = json.loads(parser.parse_args().input.read_text(encoding="utf-8-sig"))
    print(json.dumps(list(summarize(rows)), indent=2, allow_nan=False))
