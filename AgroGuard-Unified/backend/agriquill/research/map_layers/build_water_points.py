"""Build the Myanmar `water_points` farm map layer from a saved OpenStreetMap Overpass reply.

Usage:
    python build_water_points.py --fetch  # fetch raw Overpass JSON outside the repo
    python build_water_points.py          # rebuild water_points.geojson & manifest.json from raw

Includes OpenStreetMap `waterway=dam`, `water=reservoir`, and `man_made=pumping_station`
inside Myanmar (ISO3166-1=MM) as WGS84 Point features (using OSM element coordinates or
Overpass `out center` centroids for ways/relations). Uses only Python stdlib + httpx.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import httpx

OVERPASS_URL = "https://overpass-api.de/api/interpreter"
OVERPASS_QUERY = (
    '[out:json][timeout:180];'
    'area["ISO3166-1"="MM"][admin_level=2]->.mm;'
    '('
    'nwr["waterway"="dam"](area.mm);'
    'nwr["water"="reservoir"](area.mm);'
    'nwr["man_made"="pumping_station"](area.mm);'
    ');'
    'out center tags;'
)
RAW_PATH = (
    Path.home() / "AgriQillData" / "data" / "raw" / "map_layers" / "water_points_osm_raw.json"
)
OUT_DIR = Path(__file__).resolve().parent
GEOJSON_PATH = OUT_DIR / "water_points.geojson"
MANIFEST_PATH = OUT_DIR / "manifest.json"
MAX_BYTES = 3_000_000
ALLOWED_VALUES = ("dam", "reservoir", "pumping_station")

# Myanmar generous geographic bounds (including coastal islands & border crossings).
MM_LON_MIN, MM_LON_MAX = 92.0, 101.3
MM_LAT_MIN, MM_LAT_MAX = 9.5, 28.6


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _classify(tags: dict[str, Any]) -> str | None:
    # Deterministic precedence if an OSM element carries more than one matching tag.
    if tags.get("waterway") == "dam":
        return "dam"
    if tags.get("man_made") == "pumping_station":
        return "pumping_station"
    if tags.get("water") == "reservoir":
        return "reservoir"
    return None


def _coords_of(el: dict[str, Any]) -> tuple[float, float] | None:
    if "lon" in el and "lat" in el:
        lon, lat = float(el["lon"]), float(el["lat"])
    elif isinstance(el.get("center"), dict) and "lon" in el["center"] and "lat" in el["center"]:
        lon, lat = float(el["center"]["lon"]), float(el["center"]["lat"])
    else:
        return None
    if not (math.isfinite(lon) and math.isfinite(lat)):
        return None
    return (round(lon, 5), round(lat, 5))


def fetch_raw(raw_path: Path = RAW_PATH) -> Path:
    raw_path.parent.mkdir(parents=True, exist_ok=True)
    with httpx.Client(timeout=240.0, headers={"User-Agent": "map-layer-builder/1.0"}) as client:
        resp = client.post(OVERPASS_URL, data={"data": OVERPASS_QUERY})
        resp.raise_for_status()
        data = resp.content
    parsed = json.loads(data.decode("utf-8"))
    if "elements" not in parsed or "osm3s" not in parsed:
        raise ValueError("Unexpected Overpass response structure")
    tmp = raw_path.with_suffix(".tmp")
    tmp.write_bytes(data)
    tmp.replace(raw_path)
    return raw_path


def build_from_raw(
    raw_path: Path = RAW_PATH,
    geojson_path: Path = GEOJSON_PATH,
    manifest_path: Path = MANIFEST_PATH,
    *,
    retrieved: str | None = None,
) -> dict[str, Any]:
    raw_bytes = raw_path.read_bytes()
    sha_raw = sha256_bytes(raw_bytes)
    raw = json.loads(raw_bytes.decode("utf-8"))
    observed = str(raw.get("osm3s", {}).get("timestamp_osm_base") or "")
    if not observed:
        raise ValueError("Raw Overpass file missing osm3s.timestamp_osm_base")

    # Sort deterministically by (type, id) and deduplicate by osm_<type>_<id>.
    elements = sorted(
        raw.get("elements", []),
        key=lambda el: (str(el.get("type", "")), int(el.get("id", 0))),
    )
    seen: set[str] = set()
    features: list[dict[str, Any]] = []
    counts_by_value = {v: 0 for v in ALLOWED_VALUES}
    outside_bbox = 0

    for el in elements:
        el_type = el.get("type")
        if el_type not in ("node", "way", "relation"):
            continue
        fid = f"osm_{el_type}_{el['id']}"
        if fid in seen:
            continue
        tags = el.get("tags") or {}
        val = _classify(tags)
        if val is None:
            continue
        pt = _coords_of(el)
        if pt is None:
            continue
        lon, lat = pt
        if not (MM_LON_MIN <= lon <= MM_LON_MAX and MM_LAT_MIN <= lat <= MM_LAT_MAX):
            outside_bbox += 1
            continue
        seen.add(fid)
        counts_by_value[val] += 1
        name = tags.get("name") or tags.get("name:en") or None
        name_my = tags.get("name:my") or None
        features.append(
            {
                "type": "Feature",
                "properties": {
                    "id": fid,
                    "name": name,
                    "name_my": name_my,
                    "value": val,
                    "unit": "osm_tag",
                    "observed": observed,
                    "source_id": "osm_overpass_mm_water_points",
                    "null_reason": None,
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
        raise RuntimeError(f"water_points.geojson is {len(encoded):,} bytes (> {MAX_BYTES:,})")

    geojson_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_geo = geojson_path.with_suffix(".tmp")
    tmp_geo.write_bytes(encoded)
    tmp_geo.replace(geojson_path)
    sha_out = sha256_bytes(encoded)

    named_count = sum(1 for f in features if f["properties"]["name"] is not None)
    named_my_count = sum(1 for f in features if f["properties"]["name_my"] is not None)
    nulls_value = sum(1 for f in features if f["properties"]["value"] is None)

    entry = {
        "layer": "water_points",
        "status": "ready",
        "source": (
            "OpenStreetMap (Overpass API: waterway=dam, water=reservoir, "
            "man_made=pumping_station in ISO3166-1=MM)"
        ),
        "url": OVERPASS_URL,
        "licence": "ODbL 1.0 (derived database under the same licence)",
        "attribution": "© OpenStreetMap contributors, ODbL 1.0",
        "retrieved": retrieved or datetime.now(UTC).date().isoformat(),
        "period": observed,
        "resolution": "OSM point coordinates / way & relation centroids (WGS84, 5 decimals)",
        "kind": "observed",
        "method": (
            "Overpass query for nwr[waterway=dam], nwr[water=reservoir], and "
            "nwr[man_made=pumping_station] inside Myanmar (ISO3166-1=MM) with `out center tags`; "
            "rebuilt strictly from saved raw JSON. Ways and relations are represented by their "
            "Overpass bounding-box center point."
        ),
        "limits": (
            "Volunteer-mapped OpenStreetMap coverage only: an area without points means 'not "
            "mapped', not 'no dams, reservoirs or pumps'. Pumping stations are heavily "
            "under-mapped in rural Myanmar. Does not include reservoir storage volume, dam "
            "height, or live operational status. "
            f"Counts: dam={counts_by_value['dam']}, reservoir={counts_by_value['reservoir']}, "
            f"pumping_station={counts_by_value['pumping_station']}; "
            f"only {named_count} of {len(features)} carry a name ({named_my_count} with name_my)."
        ),
        "features": len(features),
        "nulls": nulls_value,
        "coverage": "Myanmar (ISO3166-1=MM); volunteer-mapped, uneven across townships",
        "sha256_raw": sha_raw,
        "sha256_output": sha_out,
        "stats": {
            "bytes": len(encoded),
            "by_value": counts_by_value,
            "named": named_count,
            "named_my": named_my_count,
            "outside_mm_bbox_dropped": outside_bbox,
        },
    }

    existing: list[dict[str, Any]] = []
    if manifest_path.is_file():
        loaded = json.loads(manifest_path.read_text(encoding="utf-8"))
        if isinstance(loaded, list):
            existing = [row for row in loaded if row.get("layer") != "water_points"]
    existing.append(entry)
    manifest_bytes = (json.dumps(existing, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
    tmp_man = manifest_path.with_suffix(".tmp")
    tmp_man.write_bytes(manifest_bytes)
    tmp_man.replace(manifest_path)
    return entry


def main() -> None:
    parser = argparse.ArgumentParser(description="Build Myanmar OSM water_points GeoJSON layer.")
    parser.add_argument("--fetch", action="store_true", help="Fetch raw Overpass reply first")
    parser.add_argument("--raw", type=Path, default=RAW_PATH, help="Path to raw Overpass JSON")
    args = parser.parse_args()
    if args.fetch:
        fetch_raw(args.raw)
    entry = build_from_raw(args.raw)
    print(json.dumps(entry, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
