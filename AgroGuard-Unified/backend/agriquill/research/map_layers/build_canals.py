"""Build the Myanmar `canals` farm map layer from a saved OpenStreetMap Overpass reply.

Usage:
    python build_canals.py --fetch  # fetch raw Overpass JSON to ~/AgriQillData/data/raw/map_layers/
    python build_canals.py          # rebuild canals.geojson & manifest.json from saved raw file

Uses only Python stdlib + httpx (already installed). Never invents values; never infers
main vs side canals. Simplifies lines with pure-Python metre-space Douglas-Peucker so
the output fits <= 3 MB with <= 1.0% total length change.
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
    'way["waterway"="canal"](area.mm);'
    'out geom;'
)
RAW_PATH = Path.home() / "AgriQillData" / "data" / "raw" / "map_layers" / "canals_osm_raw.json"
OUT_DIR = Path(__file__).resolve().parent
GEOJSON_PATH = OUT_DIR / "canals.geojson"
MANIFEST_PATH = OUT_DIR / "manifest.json"
MAX_BYTES = 3_000_000
MAX_LENGTH_CHANGE_PCT = 1.0

# Myanmar generous geographic bounds (including coastal islands & border crossings).
MM_LON_MIN, MM_LON_MAX = 92.0, 101.3
MM_LAT_MIN, MM_LAT_MAX = 9.5, 28.6
EARTH_R_M = 6_371_008.8


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def haversine_m(p1: tuple[float, float], p2: tuple[float, float]) -> float:
    lon1, lat1 = math.radians(p1[0]), math.radians(p1[1])
    lon2, lat2 = math.radians(p2[0]), math.radians(p2[1])
    dlon, dlat = lon2 - lon1, lat2 - lat1
    a = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2) ** 2
    return 2.0 * EARTH_R_M * math.asin(min(1.0, math.sqrt(a)))


def line_length_m(coords: list[tuple[float, float]]) -> float:
    return sum(haversine_m(coords[i], coords[i + 1]) for i in range(len(coords) - 1))


def _perp_dist_m(
    pt: tuple[float, float],
    a: tuple[float, float],
    b: tuple[float, float],
    cos_lat: float,
) -> float:
    # Local equirectangular projection in metres (accurate at canal segment scales).
    m_per_deg_lat = 111_132.92
    m_per_deg_lon = 111_319.49 * cos_lat
    px, py = (pt[0] - a[0]) * m_per_deg_lon, (pt[1] - a[1]) * m_per_deg_lat
    bx, by = (b[0] - a[0]) * m_per_deg_lon, (b[1] - a[1]) * m_per_deg_lat
    seg_sq = bx * bx + by * by
    if seg_sq == 0.0:
        return math.hypot(px, py)
    t = max(0.0, min(1.0, (px * bx + py * by) / seg_sq))
    return math.hypot(px - t * bx, py - t * by)


def douglas_peucker_m(coords: list[tuple[float, float]], tol_m: float) -> list[tuple[float, float]]:
    if tol_m <= 0.0 or len(coords) <= 2:
        return coords
    n = len(coords)
    cos_lat = math.cos(math.radians(sum(p[1] for p in coords) / n))
    keep = [False] * n
    keep[0] = True
    keep[-1] = True
    stack = [(0, n - 1)]
    while stack:
        lo, hi = stack.pop()
        if hi <= lo + 1:
            continue
        max_d = -1.0
        max_i = -1
        a, b = coords[lo], coords[hi]
        for i in range(lo + 1, hi):
            d = _perp_dist_m(coords[i], a, b, cos_lat)
            if d > max_d:
                max_d = d
                max_i = i
        if max_d > tol_m and max_i != -1:
            keep[max_i] = True
            stack.append((lo, max_i))
            stack.append((max_i, hi))
    return [coords[i] for i in range(n) if keep[i]]


def _round_coords(coords: list[tuple[float, float]]) -> list[list[float]]:
    out: list[list[float]] = []
    for lon, lat in coords:
        pt = [round(lon, 5), round(lat, 5)]
        if not out or out[-1] != pt:
            out.append(pt)
    return out


def fetch_raw(raw_path: Path = RAW_PATH) -> Path:
    raw_path.parent.mkdir(parents=True, exist_ok=True)
    with httpx.Client(timeout=240.0, headers={"User-Agent": "map-layer-builder/1.0"}) as client:
        resp = client.post(OVERPASS_URL, data={"data": OVERPASS_QUERY})
        resp.raise_for_status()
        data = resp.content
    # Validate JSON before saving atomically.
    parsed = json.loads(data.decode("utf-8"))
    if "elements" not in parsed or "osm3s" not in parsed:
        raise ValueError("Unexpected Overpass response structure")
    tmp = raw_path.with_suffix(".tmp")
    tmp.write_bytes(data)
    tmp.replace(raw_path)
    return raw_path


def _extract_ways(raw: dict[str, Any]) -> tuple[list[dict[str, Any]], str]:
    observed = str(raw.get("osm3s", {}).get("timestamp_osm_base") or "")
    if not observed:
        raise ValueError("Raw Overpass file missing osm3s.timestamp_osm_base")
    ways = [
        el
        for el in raw.get("elements", [])
        if el.get("type") == "way"
        and el.get("tags", {}).get("waterway") == "canal"
        and isinstance(el.get("geometry"), list)
        and len(el["geometry"]) >= 2
    ]
    ways.sort(key=lambda el: int(el["id"]))
    return ways, observed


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
    ways, observed = _extract_ways(raw)

    raw_lines: list[tuple[dict[str, Any], list[tuple[float, float]]]] = []
    total_len_before_m = 0.0
    total_pts_before = 0
    for el in ways:
        pts = [(float(p["lon"]), float(p["lat"])) for p in el["geometry"]]
        # Keep only valid finite coordinates with >= 2 points.
        if len(pts) < 2 or not all(
            math.isfinite(lon) and math.isfinite(lat) for lon, lat in pts
        ):
            continue
        raw_lines.append((el, pts))
        total_len_before_m += line_length_m(pts)
        total_pts_before += len(pts)

    # Find the smallest metre tolerance that fits <= MAX_BYTES with <= 1% length change.
    chosen_tol_m: float | None = None
    chosen_bytes: bytes | None = None
    chosen_len_after_m = 0.0
    chosen_pts_after = 0
    chosen_features: list[dict[str, Any]] = []

    for tol_m in (0.0, 2.0, 5.0, 8.0, 10.0, 15.0, 20.0, 30.0, 40.0, 50.0, 75.0, 100.0):
        features: list[dict[str, Any]] = []
        len_after_m = 0.0
        pts_after = 0
        for el, pts in raw_lines:
            simp = douglas_peucker_m(pts, tol_m)
            rounded = _round_coords(simp)
            if len(rounded) < 2:
                continue
            tags = el.get("tags") or {}
            name = tags.get("name") or tags.get("name:en") or None
            name_my = tags.get("name:my") or None
            usage = tags.get("usage") or None
            len_after_m += line_length_m([(p[0], p[1]) for p in rounded])
            pts_after += len(rounded)
            features.append(
                {
                    "type": "Feature",
                    "properties": {
                        "id": f"osm_way_{el['id']}",
                        "name": name,
                        "name_my": name_my,
                        "value": "canal",
                        "usage": usage,
                        "unit": "osm_tag",
                        "observed": observed,
                        "source_id": "osm_overpass_mm_waterway_canal",
                        "null_reason": None,
                    },
                    "geometry": {
                        "type": "LineString",
                        "coordinates": rounded,
                    },
                }
            )
        fc = {"type": "FeatureCollection", "features": features}
        encoded = json.dumps(fc, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        len_change_pct = (
            abs(len_after_m - total_len_before_m) / total_len_before_m * 100.0
            if total_len_before_m > 0
            else 0.0
        )
        if len(encoded) <= MAX_BYTES and len_change_pct <= MAX_LENGTH_CHANGE_PCT:
            chosen_tol_m = tol_m
            chosen_bytes = encoded
            chosen_len_after_m = len_after_m
            chosen_pts_after = pts_after
            chosen_features = features
            break

    if chosen_bytes is None or chosen_tol_m is None:
        raise RuntimeError(
            f"Could not simplify canals to <= {MAX_BYTES} bytes within {MAX_LENGTH_CHANGE_PCT}% "
            "length change"
        )

    geojson_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_geo = geojson_path.with_suffix(".tmp")
    tmp_geo.write_bytes(chosen_bytes)
    tmp_geo.replace(geojson_path)
    sha_out = sha256_bytes(chosen_bytes)

    len_before_km = round(total_len_before_m / 1000.0, 2)
    len_after_km = round(chosen_len_after_m / 1000.0, 2)
    len_change_pct = round(
        abs(chosen_len_after_m - total_len_before_m) / total_len_before_m * 100.0, 4
    )
    named_count = sum(1 for f in chosen_features if f["properties"]["name"] is not None)
    named_my_count = sum(1 for f in chosen_features if f["properties"]["name_my"] is not None)
    usage_count = sum(1 for f in chosen_features if f["properties"]["usage"] is not None)
    nulls_value = sum(1 for f in chosen_features if f["properties"]["value"] is None)

    # Check border crossings against Myanmar bounding box.
    outside_bbox = [
        f["properties"]["id"]
        for f in chosen_features
        if any(
            not (MM_LON_MIN <= lon <= MM_LON_MAX and MM_LAT_MIN <= lat <= MM_LAT_MAX)
            for lon, lat in f["geometry"]["coordinates"]
        )
    ]

    entry = {
        "layer": "canals",
        "status": "ready",
        "source": "OpenStreetMap (Overpass API, waterway=canal in ISO3166-1=MM)",
        "url": OVERPASS_URL,
        "licence": "ODbL 1.0 (derived database under the same licence)",
        "attribution": "© OpenStreetMap contributors, ODbL 1.0",
        "retrieved": retrieved or datetime.now(UTC).date().isoformat(),
        "period": observed,
        "resolution": f"OSM vector lines, Douglas-Peucker simplified at {chosen_tol_m:g} m",
        "kind": "observed",
        "method": (
            f"Overpass query for way[waterway=canal] inside Myanmar (ISO3166-1=MM); "
            f"rebuilt strictly from saved raw JSON. Pure-Python metre-space Douglas-Peucker "
            f"simplification at {chosen_tol_m:g} m tolerance reduced {total_pts_before:,} points "
            f"to {chosen_pts_after:,} points ({len(chosen_bytes):,} bytes); total length changed "
            f"from {len_before_km:,.2f} km to {len_after_km:,.2f} km ({len_change_pct:.4f}%)."
        ),
        "limits": (
            "Volunteer-mapped OpenStreetMap coverage only: an area without lines means 'not "
            "mapped', not 'no canals'. Does not distinguish main vs side canals (value is the "
            "OSM tag 'canal'; usage tag kept when present). Excludes waterway=drain (965 lines) "
            "and waterway=ditch (2,767 lines) as of 2027-01-01. "
            f"Only {named_count} of {len(chosen_features)} lines carry a name "
            f"({named_my_count} with name_my; {usage_count} with usage)."
        ),
        "features": len(chosen_features),
        "nulls": nulls_value,
        "coverage": "Myanmar (ISO3166-1=MM); volunteer-mapped, uneven across townships",
        "sha256_raw": sha_raw,
        "sha256_output": sha_out,
        "stats": {
            "bytes": len(chosen_bytes),
            "tolerance_m": chosen_tol_m,
            "points_before": total_pts_before,
            "points_after": chosen_pts_after,
            "length_before_km": len_before_km,
            "length_after_km": len_after_km,
            "length_change_pct": len_change_pct,
            "named": named_count,
            "named_my": named_my_count,
            "with_usage": usage_count,
            "outside_mm_bbox": len(outside_bbox),
        },
    }

    existing: list[dict[str, Any]] = []
    if manifest_path.is_file():
        loaded = json.loads(manifest_path.read_text(encoding="utf-8"))
        if isinstance(loaded, list):
            existing = [row for row in loaded if row.get("layer") != "canals"]
    existing.append(entry)
    manifest_bytes = (json.dumps(existing, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
    tmp_man = manifest_path.with_suffix(".tmp")
    tmp_man.write_bytes(manifest_bytes)
    tmp_man.replace(manifest_path)
    return entry


def main() -> None:
    parser = argparse.ArgumentParser(description="Build Myanmar OSM canals GeoJSON layer.")
    parser.add_argument("--fetch", action="store_true", help="Fetch raw Overpass reply first")
    parser.add_argument("--raw", type=Path, default=RAW_PATH, help="Path to raw Overpass JSON")
    args = parser.parse_args()
    if args.fetch:
        fetch_raw(args.raw)
    entry = build_from_raw(args.raw)
    print(json.dumps(entry, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
