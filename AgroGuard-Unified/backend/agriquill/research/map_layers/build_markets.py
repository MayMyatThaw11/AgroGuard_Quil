"""Build the Myanmar `markets` farm map layer from saved WFP HDX Myanmar CSV files.

Usage:
    python build_markets.py --fetch  # fetch raw WFP markets & food prices CSVs outside repo
    python build_markets.py          # rebuild markets.geojson & manifest.json from saved raw CSVs

Emits one WGS84 Point per WFP market in Myanmar. Uses a single comparable series only:
  commodity = "Rice (low quality)", unit = "KG", price_type = "retail", currency = "MMK",
  priceflag = "actual" (never mixes commodities/units; never uses forecast/estimated rows).
Markets without a usable price for this series stay on the map with value=null and null_reason.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import math
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import httpx

DATASET_URL = "https://data.humdata.org/dataset/wfp-food-prices-for-myanmar"
MARKETS_URL = (
    "https://data.humdata.org/dataset/4d052db4-0fb8-47b5-a56a-633fdcf0e55c/resource/"
    "121b00dc-94af-41ea-be4c-78f04224f842/download/wfp_markets_mmr.csv"
)
PRICES_URL = (
    "https://data.humdata.org/dataset/4d052db4-0fb8-47b5-a56a-633fdcf0e55c/resource/"
    "4f188cc5-7f6a-4354-95d7-15bd45bb8587/download/wfp_food_prices_mmr.csv"
)

RAW_DIR = Path.home() / "AgriQillData" / "data" / "raw" / "map_layers"
RAW_MARKETS_PATH = RAW_DIR / "wfp_markets_mmr.csv"
RAW_PRICES_PATH = RAW_DIR / "wfp_food_prices_mmr.csv"
OUT_DIR = Path(__file__).resolve().parent
GEOJSON_PATH = OUT_DIR / "markets.geojson"
MANIFEST_PATH = OUT_DIR / "manifest.json"
MAX_BYTES = 3_000_000

TARGET_COMMODITY = "Rice (low quality)"
TARGET_UNIT = "MMK/kg"
TARGET_RAW_UNIT = "KG"
TARGET_PRICE_TYPE = "retail"
TARGET_CURRENCY = "MMK"

MM_LON_MIN, MM_LON_MAX = 92.0, 101.3
MM_LAT_MIN, MM_LAT_MAX = 9.5, 28.6


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def combined_raw_sha256(markets_path: Path, prices_path: Path) -> str:
    h = hashlib.sha256()
    h.update(b"wfp_markets_mmr.csv\n")
    h.update(markets_path.read_bytes())
    h.update(b"\nwfp_food_prices_mmr.csv\n")
    h.update(prices_path.read_bytes())
    return h.hexdigest()


def _parse_float(raw: Any) -> float | None:
    try:
        val = float(str(raw).strip())
    except (TypeError, ValueError):
        return None
    return val if math.isfinite(val) else None


def fetch_raw(
    markets_path: Path = RAW_MARKETS_PATH, prices_path: Path = RAW_PRICES_PATH
) -> tuple[Path, Path]:
    markets_path.parent.mkdir(parents=True, exist_ok=True)
    with httpx.Client(
        follow_redirects=True, timeout=60.0, headers={"User-Agent": "map-layer-builder/1.0"}
    ) as client:
        for url, dst in ((MARKETS_URL, markets_path), (PRICES_URL, prices_path)):
            resp = client.get(url)
            resp.raise_for_status()
            ctype = (resp.headers.get("content-type") or "").lower()
            if "html" in ctype:
                raise RuntimeError(f"Expected CSV from {url}, got {ctype}")
            tmp = dst.with_suffix(".tmp")
            tmp.write_bytes(resp.content)
            tmp.replace(dst)
    return markets_path, prices_path


def _read_csv_skip_hxl(path: Path) -> list[dict[str, str]]:
    with path.open(encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    return [
        r
        for r in rows
        if not any(str(v or "").strip().startswith("#") for v in list(r.values())[:2])
    ]


def build_from_raw(
    markets_path: Path = RAW_MARKETS_PATH,
    prices_path: Path = RAW_PRICES_PATH,
    geojson_path: Path = GEOJSON_PATH,
    manifest_path: Path = MANIFEST_PATH,
    *,
    retrieved: str | None = None,
) -> dict[str, Any]:
    sha_raw = combined_raw_sha256(markets_path, prices_path)
    market_rows = _read_csv_skip_hxl(markets_path)
    price_rows = _read_csv_skip_hxl(prices_path)

    # Index latest actual retail MMK/KG price for Rice (low quality) per market_id.
    latest_by_market: dict[str, dict[str, Any]] = {}
    any_price_markets: set[str] = set()
    non_actual_skipped = 0
    for row in price_rows:
        mid = str(row.get("market_id") or "").strip()
        if not mid:
            continue
        any_price_markets.add(mid)
        if (
            (row.get("commodity") or "").strip() != TARGET_COMMODITY
            or (row.get("unit") or "").strip().upper() != TARGET_RAW_UNIT
            or (row.get("pricetype") or "").strip().lower() != TARGET_PRICE_TYPE
            or (row.get("currency") or "").strip().upper() != TARGET_CURRENCY
        ):
            continue
        flag = (row.get("priceflag") or "").strip().lower()
        if flag != "actual":
            non_actual_skipped += 1
            continue
        price = _parse_float(row.get("price"))
        obs_date = str(row.get("date") or "").strip()
        if price is None or price <= 0 or not obs_date:
            continue
        prev = latest_by_market.get(mid)
        if prev is None or obs_date > prev["observed"]:
            latest_by_market[mid] = {
                "price": round(price, 2),
                "observed": obs_date,
                "priceflag": flag,
            }

    # Sort deterministically by integer market_id (fallback string).
    def _sort_key(r: dict[str, str]) -> tuple[int, str]:
        mid = str(r.get("market_id") or "").strip()
        return (int(mid), mid) if mid.isdigit() else (10**9, mid)

    market_rows.sort(key=_sort_key)

    features: list[dict[str, Any]] = []
    seen: set[str] = set()
    dropped_no_coords = 0
    dropped_outside_mm = 0
    nulls = 0
    prices_list: list[float] = []
    dates_list: list[str] = []

    for row in market_rows:
        mid = str(row.get("market_id") or "").strip()
        if not mid:
            continue
        fid = f"wfp_market_{mid}"
        if fid in seen:
            continue
        lon = _parse_float(row.get("longitude"))
        lat = _parse_float(row.get("latitude"))
        if lon is None or lat is None:
            dropped_no_coords += 1
            continue
        lon, lat = round(lon, 5), round(lat, 5)
        if not (MM_LON_MIN <= lon <= MM_LON_MAX and MM_LAT_MIN <= lat <= MM_LAT_MAX):
            dropped_outside_mm += 1
            continue
        seen.add(fid)

        hit = latest_by_market.get(mid)
        if hit is not None:
            val: float | None = hit["price"]
            observed: str | None = hit["observed"]
            null_reason: str | None = None
            prices_list.append(hit["price"])
            dates_list.append(hit["observed"])
        else:
            val = None
            observed = None
            nulls += 1
            if mid in any_price_markets:
                null_reason = (
                    f"no actual {TARGET_PRICE_TYPE} {TARGET_RAW_UNIT} {TARGET_CURRENCY} "
                    f"price for {TARGET_COMMODITY} in WFP dataset"
                )
            else:
                null_reason = "no price records for this market in WFP dataset"

        features.append(
            {
                "type": "Feature",
                "properties": {
                    "id": fid,
                    "name": (row.get("market") or "").strip() or None,
                    "name_my": None,
                    "admin1": (row.get("admin1") or "").strip() or None,
                    "admin2": (row.get("admin2") or "").strip() or None,
                    "value": val,
                    "unit": TARGET_UNIT,
                    "currency": TARGET_CURRENCY,
                    "commodity": TARGET_COMMODITY,
                    "price_type": TARGET_PRICE_TYPE,
                    "observed": observed,
                    "source_id": "wfp_hdx_mmr_food_prices",
                    "null_reason": null_reason,
                },
                "geometry": {
                    "type": "Point",
                    "coordinates": [lon, lat],
                },
            }
        )

    fc = {"type": "FeatureCollection", "features": features}
    encoded = json.dumps(fc, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    if len(encoded) > MAX_BYTES:
        raise RuntimeError(f"markets.geojson is {len(encoded):,} bytes (> {MAX_BYTES:,})")

    geojson_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_geo = geojson_path.with_suffix(".tmp")
    tmp_geo.write_bytes(encoded)
    tmp_geo.replace(geojson_path)
    sha_out = sha256_bytes(encoded)

    min_date = min(dates_list) if dates_list else "unknown"
    max_date = max(dates_list) if dates_list else "unknown"
    min_price = min(prices_list) if prices_list else None
    max_price = max(prices_list) if prices_list else None
    median_price = sorted(prices_list)[len(prices_list) // 2] if prices_list else None

    entry = {
        "layer": "markets",
        "status": "ready",
        "source": "World Food Programme (WFP) Food Prices for Myanmar via HDX",
        "url": DATASET_URL,
        "licence": "CC BY-IGO (Creative Commons Attribution for Intergovernmental Organisations)",
        "attribution": "World Food Programme (WFP) via Humanitarian Data Exchange (HDX), CC BY-IGO",
        "retrieved": retrieved or datetime.now(UTC).date().isoformat(),
        "period": f"{min_date} to {max_date} (latest actual observation per market)",
        "resolution": "Market town point coordinates (WGS84, 5 decimals)",
        "kind": "observed",
        "method": (
            "Joined wfp_markets_mmr.csv with wfp_food_prices_mmr.csv strictly on market_id, "
            f"taking the latest actual {TARGET_PRICE_TYPE} {TARGET_CURRENCY}/{TARGET_RAW_UNIT} "
            f"price for '{TARGET_COMMODITY}'. Non-actual/aggregate/forecast rows "
            f"({non_actual_skipped:,}) were excluded. Markets without a usable price remain on "
            "the map with value=null and null_reason."
        ),
        "limits": (
            f"Shows one comparable commodity only ('{TARGET_COMMODITY}', {TARGET_PRICE_TYPE}, "
            f"{TARGET_UNIT}) so commodities and units are never mixed. Latest observation dates "
            f"vary widely across markets ({min_date} to {max_date}) because WFP reporting stopped "
            "earlier in some townships; always check each feature's observed date before "
            f"comparing two towns. {nulls} of {len(features)} markets have value=null; "
            f"{dropped_no_coords} market rows lacked coordinates and were omitted. "
            "Burmese market names (name_my) are not supplied by WFP."
        ),
        "features": len(features),
        "nulls": nulls,
        "coverage": "Myanmar WFP-monitored markets across states and regions",
        "sha256_raw": sha_raw,
        "sha256_output": sha_out,
        "stats": {
            "bytes": len(encoded),
            "with_price": len(prices_list),
            "null_price": nulls,
            "dropped_no_coords": dropped_no_coords,
            "dropped_outside_mm": dropped_outside_mm,
            "non_actual_rows_skipped": non_actual_skipped,
            "min_price_mmk_kg": min_price,
            "median_price_mmk_kg": median_price,
            "max_price_mmk_kg": max_price,
            "earliest_observed": min_date,
            "latest_observed": max_date,
        },
    }

    existing: list[dict[str, Any]] = []
    if manifest_path.is_file():
        loaded = json.loads(manifest_path.read_text(encoding="utf-8"))
        if isinstance(loaded, list):
            existing = [row for row in loaded if row.get("layer") != "markets"]
    existing.append(entry)
    manifest_bytes = (json.dumps(existing, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
    tmp_man = manifest_path.with_suffix(".tmp")
    tmp_man.write_bytes(manifest_bytes)
    tmp_man.replace(manifest_path)
    return entry


def main() -> None:
    parser = argparse.ArgumentParser(description="Build Myanmar WFP markets GeoJSON layer.")
    parser.add_argument("--fetch", action="store_true", help="Fetch raw WFP HDX CSVs first")
    parser.add_argument("--markets", type=Path, default=RAW_MARKETS_PATH)
    parser.add_argument("--prices", type=Path, default=RAW_PRICES_PATH)
    args = parser.parse_args()
    if args.fetch:
        fetch_raw(args.markets, args.prices)
    entry = build_from_raw(args.markets, args.prices)
    print(json.dumps(entry, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
