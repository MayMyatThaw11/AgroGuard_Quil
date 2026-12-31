from __future__ import annotations

import csv
import io
import json
import threading
from collections.abc import Iterable, Mapping
from datetime import date
from typing import Any

from . import harvests, live
from .config import get_settings
from .ledger import get_ledger
from .regions import ASEAN_BOXES
from .store import RecordCache, RecordConflict, now_iso, record_id

_STORE = RecordCache("contracts.sqlite")
_SCAN = threading.Lock()
SCAN_WAIT_S = 10.0
REGIONS = (
    "ayeyarwady",
    "bago",
    "chin",
    "kachin",
    "kayah",
    "kayin",
    "magway",
    "mandalay",
    "mon",
    "naypyidaw",
    "rakhine",
    "sagaing",
    "shan",
    "tanintharyi",
    "yangon",
)
FARM_SECTOR = "crop production of enrolled farms"
MMK_PER_UNIT = {"MMK": 1.0, "million MMK": 1e6, "billion MMK": 1e9}
WHOLE_HARVEST = "whole_field_weighed"
HARVEST_BASIS = (
    "whole-field weighings at harvest moisture; crop cuts and mill receipts are left out"
)
OUTLOOK_BASIS = "stated area x stated yield; a recorded whole-field harvest replaces its own plan"
EXPORT_FIELDS = (
    "farm_id",
    "name",
    "country",
    "region",
    "location_status",
    "parcels",
    "area_ha",
    "users",
    "harvest_records",
    "harvest_kg",
)


class UnknownFarm(LookupError):
    pass


class ReportBusy(RuntimeError):
    pass


def enrolled() -> list[str]:
    public = {f.strip() for f in get_settings().public_farms.split(",")}
    return sorted(set(live.contract_farms()) - set(live.SEEDS) - public)


def _spec(farm_id: str) -> dict[str, Any] | None:
    loaded = live.load(farm_id)
    return loaded[1]["contract"] if loaded else None


def _located(country: str | None, location: Any) -> bool:
    if not isinstance(location, list) or len(location) != 2:
        return False
    box = ASEAN_BOXES.get(country or "")
    lat, lon = location
    return box is not None and box[1] <= lat <= box[3] and box[0] <= lon <= box[2]


def _placement(
    country: str | None, location: Any, review: Mapping[str, Any] | None
) -> tuple[str | None, str]:
    if not location:
        return None, "no_location"
    if not _located(country, location):
        return None, "location_outside_country"
    if review is None:
        return None, "region_not_reviewed"
    if review["location"] != location:
        return None, "moved_since_review"
    return review["region"], "reviewed"


def review_region(farm_id: str, region: str, actor: str, reason: str) -> dict[str, Any]:
    spec = _spec(farm_id) if farm_id in enrolled() else None
    if spec is None:
        raise UnknownFarm(farm_id)
    farm = spec["farm"]
    if farm.get("country") != "MM" or region not in REGIONS:
        raise ValueError("choose a state or region of Myanmar")
    if not _located("MM", farm.get("location")):
        raise ValueError("add the farm location before choosing its region")
    row = {
        "farm_id": farm_id,
        "region": region,
        "location": farm["location"],
        "reviewed_by": actor,
        "reviewed_at": now_iso(),
        "reason": reason,
    }
    _, digest = _STORE.update("farm_region", farm_id, lambda _: row, "agriquill:farm_region")
    get_ledger(get_settings().ledger_path).append(
        "farm_region_reviewed", {"farm_id": farm_id, "region": region, "sha256": digest}
    )
    return row


def _farm_row(
    farm_id: str,
    reviews: Mapping[str, Mapping[str, Any]],
    users: Mapping[str, set[str]],
    since: str | None,
    until: str | None,
) -> dict[str, Any]:
    spec = _spec(farm_id)
    parcels = spec["parcels"] if spec else []
    crops = {p["id"]: p.get("crop_id") or "crop_unknown" for p in parcels}
    kg: dict[str, float] = {}
    count = 0
    for row in harvests.farm_harvests(farm_id):
        if row["method"] != WHOLE_HARVEST:
            continue
        if (since and row["harvested_on"] < since) or (until and row["harvested_on"] > until):
            continue
        crop = crops.get(row["parcel"], "crop_unknown")
        kg[crop] = round(kg.get(crop, 0) + row["fresh_kg"], 3)
        count += 1
    farm = spec["farm"] if spec else {}
    region, status = _placement(farm.get("country"), farm.get("location"), reviews.get(farm_id))
    areas = [p.get("area_ha") for p in parcels]
    return {
        "farm_id": farm_id,
        "name": farm.get("name"),
        "country": farm.get("country"),
        "region": region,
        "location_status": status if spec else "farm_file_unreadable",
        "parcels": len(parcels) if spec else None,
        "area_ha": round(sum(areas), 4) if areas and all(areas) else None,
        "users": sorted(users.get(farm_id, ())),
        "harvest_records": count,
        "harvest_kg": kg,
    }


def _totals(rows: Iterable[Mapping[str, Any]]) -> dict[str, Any]:
    rows = list(rows)
    kg: dict[str, float] = {}
    for row in rows:
        for crop, value in row["harvest_kg"].items():
            kg[crop] = round(kg.get(crop, 0) + value, 3)
    known = [r["area_ha"] for r in rows if r["area_ha"] is not None]
    return {
        "farms": len(rows),
        "users": len({u for r in rows for u in r["users"]}),
        "parcels": sum(r["parcels"] or 0 for r in rows),
        "area_ha": round(sum(known), 4) if known else None,
        "farms_unknown_area": len(rows) - len(known),
        "reporting_farms": sum(1 for r in rows if r["harvest_records"]),
        "harvest_kg": kg,
    }


def _shown(row: Mapping[str, Any]) -> dict[str, Any]:
    return {**row, "users": len(row["users"])}


def _memberships(people: Iterable[Mapping[str, Any]]) -> dict[str, set[str]]:
    out: dict[str, set[str]] = {}
    for person in people:
        for farm_id in person["farms"]:
            out.setdefault(farm_id, set()).add(person["account"])
    return out


def _rows(
    people: Iterable[Mapping[str, Any]], since: str | None, until: str | None
) -> list[dict[str, Any]]:
    reviews = {r["farm_id"]: r for r in _STORE.items("farm_region")}
    users = _memberships(people)
    if not _SCAN.acquire(timeout=SCAN_WAIT_S):
        raise ReportBusy("another farm report is being prepared")
    try:
        return [_farm_row(f, reviews, users, since, until) for f in enrolled()]
    finally:
        _SCAN.release()


def country_report(
    people: Iterable[Mapping[str, Any]], since: str | None = None, until: str | None = None
) -> dict[str, Any]:
    cutoff = now_iso()
    rows = _rows(people, since, until)
    placed: dict[str, dict[str, list[dict[str, Any]]]] = {}
    unlocated = []
    for row in rows:
        if row["region"] is None:
            unlocated.append(row)
        else:
            placed.setdefault(row["country"], {}).setdefault(row["region"], []).append(row)
    return {
        "cutoff": cutoff,
        "since": since,
        "until": until,
        "harvest_basis": HARVEST_BASIS,
        "totals": _totals(rows),
        "countries": [
            {
                "country": country,
                "totals": _totals(r for group in regions.values() for r in group),
                "regions": [
                    {
                        "region": region,
                        "totals": _totals(group),
                        "farms": [_shown(r) for r in group],
                    }
                    for region, group in sorted(regions.items())
                ],
            }
            for country, regions in sorted(placed.items())
        ],
        "unlocated": {"totals": _totals(unlocated), "farms": [_shown(r) for r in unlocated]},
    }


def farm_detail(farm_id: str, people: Iterable[Mapping[str, Any]]) -> dict[str, Any]:
    if farm_id not in enrolled():
        raise UnknownFarm(farm_id)
    people = list(people)
    reviews = {r["farm_id"]: r for r in _STORE.items("farm_region")}
    row = _farm_row(farm_id, reviews, _memberships(people), None, None)
    spec = _spec(farm_id) or {"farm": {}, "parcels": []}
    return {
        **_shown(row),
        "users": [
            {"account": p["account"], "name": p["name"]} for p in people if farm_id in p["farms"]
        ],
        "region_review": reviews.get(farm_id),
        "location": spec["farm"].get("location"),
        "parcel_list": [
            {"id": p["id"], "area_ha": p.get("area_ha"), "crop_id": p.get("crop_id")}
            for p in spec["parcels"]
        ],
        "harvests": [
            {
                "id": h["id"],
                "parcel": h["parcel"],
                "harvested_on": h["harvested_on"],
                "method": h["method"],
                "fresh_kg": h["fresh_kg"],
                "corrected_at": h.get("corrected_at"),
                "counted": h["method"] == WHOLE_HARVEST,
            }
            for h in harvests.farm_harvests(farm_id)
        ],
    }


def _cell(value: Any) -> Any:
    if isinstance(value, dict):
        value = "; ".join(f"{k}={v}" for k, v in sorted(value.items()))
    if isinstance(value, str) and value.startswith(("=", "+", "-", "@", "\t", "\r")):
        return "'" + value
    return value


def export_csv(
    people: Iterable[Mapping[str, Any]], since: str | None = None, until: str | None = None
) -> str:
    out = io.StringIO()
    writer = csv.DictWriter(out, EXPORT_FIELDS)
    writer.writeheader()
    for row in _rows(people, since, until):
        shown = _shown(row)
        writer.writerow({k: _cell(shown[k]) for k in EXPORT_FIELDS})
    return out.getvalue()


def record_return(body: Mapping[str, Any], actor: str) -> dict[str, Any]:
    if body["farm_id"] not in enrolled():
        raise UnknownFarm(body["farm_id"])
    same = ("farm_id", "kind", "period", "price_basis")
    with _STORE.transaction() as tx:
        rows = [r for r in tx.items("farm_return") if all(r[k] == body[k] for k in same)]
        last = max(rows, key=lambda r: r["revision"], default=None)
        if last and all(last[k] == v for k, v in body.items()):
            return dict(last)
        revision = last["revision"] + 1 if last else 1
        row = {**body, "revision": revision, "entered_by": actor, "entered_at": now_iso()}
        key = record_id(*(str(body[k]) for k in same), str(revision))
        digest = tx.put("farm_return", key, row, f"agriquill:farm_return/{body['farm_id']}")
    get_ledger(get_settings().ledger_path).append(
        "farm_return_recorded",
        {"farm_id": body["farm_id"], "revision": revision, "sha256": digest},
    )
    return row


def returns() -> list[dict[str, Any]]:
    return sorted(
        _STORE.items("farm_return"), key=lambda r: (r["entered_at"], r["farm_id"], r["revision"])
    )


def value_added(
    returns: Iterable[Mapping[str, Any]],
    farms: Iterable[str],
    period: str,
    price_basis: str = "current",
) -> dict[str, Any]:
    enrolled_farms = sorted(set(farms))
    by_farm: dict[str, list[Mapping[str, Any]]] = {}
    for row in returns:
        if row["kind"] == "farm" and row["period"] == period and row["price_basis"] == price_basis:
            by_farm.setdefault(row["farm_id"], []).append(row)
    total, complete, excluded = 0.0, [], []
    for farm_id in enrolled_farms:
        rows = by_farm.get(farm_id, [])
        latest = max((r["revision"] for r in rows), default=None)
        figures = {
            (r["output_mmk"], r["intermediate_mmk"]) for r in rows if r["revision"] == latest
        }
        if not figures:
            excluded.append({"farm_id": farm_id, "reason": "no_return_for_period"})
        elif len(figures) > 1:
            excluded.append({"farm_id": farm_id, "reason": "conflicting_returns"})
        else:
            output, inputs = next(iter(figures))
            if output is None or inputs is None:
                excluded.append({"farm_id": farm_id, "reason": "incomplete_return"})
            else:
                total += output - inputs
                complete.append(farm_id)
    return {
        "period": period,
        "price_basis": price_basis,
        "sector": FARM_SECTOR,
        "value_mmk": total if complete else None,
        "reason": None if complete else "no_complete_farm_returns",
        "complete_farms": len(complete),
        "enrolled_farms": len(enrolled_farms),
        "excluded": excluded,
    }


def share(
    farm: Mapping[str, Any], official: Mapping[str, Any] | None
) -> tuple[float | None, str | None]:
    if official is None:
        return None, "no_official_figure"
    if farm["value_mmk"] is None:
        return None, farm["reason"]
    for field in ("period", "price_basis", "sector"):
        if farm[field] != official[field]:
            return None, f"{field}_differs"
    whole = official["value"] * MMK_PER_UNIT[official["unit"]]
    return round(farm["value_mmk"] / whole * 100, 6), None


def import_release(release: Mapping[str, Any], actor: str) -> dict[str, Any]:
    if release["unit"] not in MMK_PER_UNIT:
        raise ValueError("unit must be MMK, million MMK or billion MMK")
    key = record_id(
        *(
            str(release[k])
            for k in ("series", "country", "period", "price_basis", "published_on", "edition")
        )
    )

    def add(old: Any) -> dict[str, Any]:
        if old is None:
            return {**release, "imported_by": actor, "imported_at": now_iso()}
        if any(old[k] != v for k, v in release.items()):
            raise RecordConflict("this edition is already stored with different content")
        return dict(old)

    row, digest = _STORE.update("official_series", key, add, str(release["source_url"]))
    get_ledger(get_settings().ledger_path).append(
        "official_series_imported",
        {
            "event": f"official:{key}",
            "series": release["series"],
            "edition": release["edition"],
            "sha256": digest,
        },
        once=True,
    )
    return dict(row)


def national_accounts(
    period: str,
    returns: Iterable[Mapping[str, Any]],
    farms: Iterable[str],
    price_basis: str = "current",
    series: str | None = None,
    as_of: str | None = None,
) -> dict[str, Any]:
    stored = _STORE.items("official_series")
    vintages = sorted(
        (
            r
            for r in stored
            if r["period"] == period
            and r["price_basis"] == price_basis
            and (series is None or r["series"] == series)
            and (as_of is None or r["published_on"] <= as_of)
        ),
        key=lambda r: (r["published_on"], r["imported_at"]),
    )
    reason = None
    if not stored:
        reason = "no_official_release_imported"
    elif not vintages:
        reason = "no_release_for_this_period"
    elif len({(r["series"], r["country"], r["sector"]) for r in vintages}) > 1:
        reason = "choose_a_series"
    official = None if reason else vintages[-1]
    farm = value_added(returns, farms, period, price_basis)
    percent, share_reason = share(farm, official)
    return {
        "period": period,
        "official": official,
        "official_reason": reason,
        "vintages": vintages,
        "farms": farm,
        "share_pct": percent,
        "share_reason": share_reason,
        "national_estimate": None,
        "national_estimate_reason": "enrolled_farms_do_not_represent_the_country",
    }


def outlook(
    plans: Iterable[Mapping[str, Any]],
    observed: Iterable[Mapping[str, Any]],
    capacity_t: float | None,
) -> dict[str, Any]:
    weighed: dict[tuple[str, str], float] = {}
    for row in observed:
        key = (row["farm_id"], row["parcel"])
        weighed[key] = weighed.get(key, 0) + row["fresh_kg"] / 1000
    seen = planned = 0.0
    for plan in plans:
        key = (plan["farm_id"], plan["parcel"])
        if key in weighed:
            seen += weighed[key]
        else:
            planned += plan["area_ha"] * plan["yield_t_ha"]
    total = round(seen + planned, 3)
    return {
        "observed_t": round(seen, 3),
        "planned_t": round(planned, 3),
        "expected_t": total,
        "capacity_t": capacity_t,
        "gap_t": None if capacity_t is None else round(max(0.0, total - capacity_t), 3),
        "gap_reason": "no_confirmed_capacity" if capacity_t is None else None,
    }


def issue_outlook(body: Mapping[str, Any], actor: str) -> dict[str, Any]:
    keys = [(p["farm_id"], p["parcel"]) for p in body["plans"]]
    if len(set(keys)) != len(keys):
        raise ValueError("each parcel can be planned once")
    known = set(enrolled())
    for farm_id in {k[0] for k in keys}:
        spec = _spec(farm_id) if farm_id in known else None
        parcels = {p["id"] for p in spec["parcels"]} if spec else set()
        if any(parcel not in parcels for f, parcel in keys if f == farm_id):
            raise ValueError(f"unknown farm or parcel for {farm_id}")
    if body["window_from"] > body["window_to"]:
        raise ValueError("the harvest window ends before it starts")
    issued_at = now_iso()
    row = {
        **body,
        "issued_at": issued_at,
        "issued_by": actor,
        "issued": outlook(body["plans"], [], body["capacity_t"]),
    }
    key = record_id(issued_at, json.dumps(body, sort_keys=True))
    row["id"] = key
    _STORE.update("harvest_outlook", key, lambda old: old or row, "agriquill:harvest_outlook")
    get_ledger(get_settings().ledger_path).append(
        "harvest_outlook_issued", {"id": key, "expected_t": row["issued"]["expected_t"]}
    )
    return row


def outlooks() -> dict[str, Any]:
    farms = enrolled()
    out = []
    for row in sorted(
        _STORE.items("harvest_outlook"), key=lambda r: (r["issued_at"], r["id"]), reverse=True
    ):
        planned = {p["farm_id"] for p in row["plans"]}
        seen = [
            h
            for farm_id in planned
            for h in harvests.farm_harvests(farm_id)
            if h["method"] == WHOLE_HARVEST
            and row["window_from"] <= h["harvested_on"] <= row["window_to"]
        ]
        out.append(
            {
                "id": row["id"],
                "issued_at": row["issued_at"],
                "window_from": row["window_from"],
                "window_to": row["window_to"],
                "capacity_source": row["capacity_source"],
                "issued": row["issued"],
                "now": outlook(row["plans"], seen, row["capacity_t"]),
                "window_ended": date.today().isoformat() > row["window_to"],
                "coverage": {
                    "farms_in_plan": len(planned),
                    "enrolled_farms": len(farms),
                    "farms_without_plan": sorted(set(farms) - planned),
                },
            }
        )
    return {"basis": OUTLOOK_BASIS, "outlooks": out}
