from __future__ import annotations

import hashlib
import json
import math
from pathlib import Path

import pytest

from research.map_layers import build_canals, build_markets, build_water_points

MAP_LAYERS_DIR = Path(__file__).resolve().parents[1]
MANIFEST_PATH = MAP_LAYERS_DIR / "manifest.json"
CANALS_PATH = MAP_LAYERS_DIR / "canals.geojson"
WATER_POINTS_PATH = MAP_LAYERS_DIR / "water_points.geojson"
MARKETS_PATH = MAP_LAYERS_DIR / "markets.geojson"

REQUIRED_MANIFEST_KEYS = {
    "layer",
    "status",
    "source",
    "url",
    "licence",
    "attribution",
    "retrieved",
    "period",
    "resolution",
    "kind",
    "method",
    "limits",
    "features",
    "nulls",
    "coverage",
    "sha256_raw",
    "sha256_output",
}
REQUIRED_FEATURE_KEYS = {
    "id",
    "name",
    "name_my",
    "value",
    "unit",
    "observed",
    "source_id",
    "null_reason",
}


def _sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def test_manifest_and_canals_checksums_size_and_counts() -> None:
    assert MANIFEST_PATH.is_file()
    assert CANALS_PATH.is_file()
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    assert isinstance(manifest, list)
    entry = next(row for row in manifest if row["layer"] == "canals")
    assert entry.keys() >= REQUIRED_MANIFEST_KEYS
    assert entry["status"] == "ready"
    assert "ODbL 1.0" in entry["licence"]
    assert "derived database" in entry["licence"]
    assert entry["attribution"] == "© OpenStreetMap contributors, ODbL 1.0"
    assert "not mapped" in entry["limits"]
    assert "drain" in entry["limits"] and "ditch" in entry["limits"]

    size_bytes = CANALS_PATH.stat().st_size
    assert size_bytes <= build_canals.MAX_BYTES
    assert _sha256(CANALS_PATH) == entry["sha256_output"]

    fc = json.loads(CANALS_PATH.read_text(encoding="utf-8"))
    assert fc["type"] == "FeatureCollection"
    features = fc["features"]
    assert len(features) == entry["features"]
    assert len(features) > 5000

    null_values = sum(1 for f in features if f["properties"]["value"] is None)
    assert null_values == entry["nulls"] == 0
    assert entry["stats"]["length_change_pct"] <= build_canals.MAX_LENGTH_CHANGE_PCT


def test_canals_geometry_bounds_ids_schema_and_precision() -> None:
    fc = json.loads(CANALS_PATH.read_text(encoding="utf-8"))
    seen_ids: set[str] = set()
    for feat in fc["features"]:
        props = feat["properties"]
        assert props.keys() >= REQUIRED_FEATURE_KEYS
        fid = props["id"]
        assert fid.startswith("osm_way_")
        assert fid not in seen_ids
        seen_ids.add(fid)

        assert props["value"] == "canal"
        assert props["null_reason"] is None
        assert props["unit"] == "osm_tag"
        assert props["observed"]
        assert props["source_id"]

        geom = feat["geometry"]
        assert geom["type"] == "LineString"
        coords = geom["coordinates"]
        assert len(coords) >= 2
        assert build_canals.line_length_m([(c[0], c[1]) for c in coords]) > 0.0
        for lon, lat in coords:
            assert math.isfinite(lon) and math.isfinite(lat)
            assert build_canals.MM_LON_MIN <= lon <= build_canals.MM_LON_MAX
            assert build_canals.MM_LAT_MIN <= lat <= build_canals.MM_LAT_MAX
            assert round(lon, 5) == lon
            assert round(lat, 5) == lat


def test_canals_two_builds_from_raw_give_identical_checksum(tmp_path: Path) -> None:
    if not build_canals.RAW_PATH.is_file():
        pytest.skip("local raw Overpass file not present")
    g1, m1 = tmp_path / "c1.geojson", tmp_path / "m1.json"
    g2, m2 = tmp_path / "c2.geojson", tmp_path / "m2.json"
    e1 = build_canals.build_from_raw(build_canals.RAW_PATH, g1, m1, retrieved="2027-01-01")
    e2 = build_canals.build_from_raw(build_canals.RAW_PATH, g2, m2, retrieved="2027-01-01")
    assert e1["sha256_raw"] == e2["sha256_raw"]
    assert e1["sha256_output"] == e2["sha256_output"]
    assert g1.read_bytes() == g2.read_bytes()
    # Matches the committed GeoJSON byte-for-byte
    assert e1["sha256_output"] == _sha256(CANALS_PATH)


def test_manifest_and_water_points_checksums_size_and_counts() -> None:
    assert WATER_POINTS_PATH.is_file()
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    entry = next(row for row in manifest if row["layer"] == "water_points")
    assert entry.keys() >= REQUIRED_MANIFEST_KEYS
    assert entry["status"] == "ready"
    assert "ODbL 1.0" in entry["licence"]
    assert "derived database" in entry["licence"]
    assert entry["attribution"] == "© OpenStreetMap contributors, ODbL 1.0"
    assert "not mapped" in entry["limits"]

    assert WATER_POINTS_PATH.stat().st_size <= build_water_points.MAX_BYTES
    assert _sha256(WATER_POINTS_PATH) == entry["sha256_output"]

    fc = json.loads(WATER_POINTS_PATH.read_text(encoding="utf-8"))
    assert fc["type"] == "FeatureCollection"
    features = fc["features"]
    assert len(features) == entry["features"]
    assert len(features) > 500
    assert sum(1 for f in features if f["properties"]["value"] is None) == entry["nulls"] == 0


def test_water_points_geometry_bounds_ids_and_values() -> None:
    fc = json.loads(WATER_POINTS_PATH.read_text(encoding="utf-8"))
    seen_ids: set[str] = set()
    for feat in fc["features"]:
        props = feat["properties"]
        assert props.keys() >= REQUIRED_FEATURE_KEYS
        fid = props["id"]
        assert fid.startswith(("osm_node_", "osm_way_", "osm_relation_"))
        assert fid not in seen_ids
        seen_ids.add(fid)

        assert props["value"] in build_water_points.ALLOWED_VALUES
        assert props["null_reason"] is None
        assert props["unit"] == "osm_tag"
        assert props["observed"]
        assert props["source_id"]

        geom = feat["geometry"]
        assert geom["type"] == "Point"
        lon, lat = geom["coordinates"]
        assert math.isfinite(lon) and math.isfinite(lat)
        assert build_water_points.MM_LON_MIN <= lon <= build_water_points.MM_LON_MAX
        assert build_water_points.MM_LAT_MIN <= lat <= build_water_points.MM_LAT_MAX
        assert round(lon, 5) == lon
        assert round(lat, 5) == lat


def test_water_points_two_builds_from_raw_give_identical_checksum(tmp_path: Path) -> None:
    if not build_water_points.RAW_PATH.is_file():
        pytest.skip("local raw water_points Overpass file not present")
    g1, m1 = tmp_path / "w1.geojson", tmp_path / "m1.json"
    g2, m2 = tmp_path / "w2.geojson", tmp_path / "m2.json"
    e1 = build_water_points.build_from_raw(
        build_water_points.RAW_PATH, g1, m1, retrieved="2027-01-01"
    )
    e2 = build_water_points.build_from_raw(
        build_water_points.RAW_PATH, g2, m2, retrieved="2027-01-01"
    )
    assert e1["sha256_raw"] == e2["sha256_raw"]
    assert e1["sha256_output"] == e2["sha256_output"]
    assert g1.read_bytes() == g2.read_bytes()
    assert e1["sha256_output"] == _sha256(WATER_POINTS_PATH)


def test_manifest_and_markets_checksums_size_and_counts() -> None:
    assert MARKETS_PATH.is_file()
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    entry = next(row for row in manifest if row["layer"] == "markets")
    assert entry.keys() >= REQUIRED_MANIFEST_KEYS
    assert entry["status"] == "ready"
    assert "CC BY-IGO" in entry["licence"]
    assert "WFP" in entry["attribution"]

    assert MARKETS_PATH.stat().st_size <= build_markets.MAX_BYTES
    assert _sha256(MARKETS_PATH) == entry["sha256_output"]

    fc = json.loads(MARKETS_PATH.read_text(encoding="utf-8"))
    assert fc["type"] == "FeatureCollection"
    features = fc["features"]
    assert len(features) == entry["features"]
    assert len(features) > 100
    nulls = sum(1 for f in features if f["properties"]["value"] is None)
    assert nulls == entry["nulls"]


def test_markets_geometry_bounds_ids_units_and_null_reasons() -> None:
    fc = json.loads(MARKETS_PATH.read_text(encoding="utf-8"))
    seen_ids: set[str] = set()
    for feat in fc["features"]:
        props = feat["properties"]
        assert props.keys() >= REQUIRED_FEATURE_KEYS
        assert props.keys() >= {"currency", "commodity", "price_type"}
        fid = props["id"]
        assert fid.startswith("wfp_market_")
        assert fid not in seen_ids
        seen_ids.add(fid)

        # Never mix commodities, units, currencies, or price types
        assert props["commodity"] == build_markets.TARGET_COMMODITY
        assert props["unit"] == build_markets.TARGET_UNIT
        assert props["currency"] == build_markets.TARGET_CURRENCY
        assert props["price_type"] == build_markets.TARGET_PRICE_TYPE
        assert props["source_id"]

        if props["value"] is None:
            assert props["null_reason"]
            assert props["observed"] is None
        else:
            assert props["null_reason"] is None
            assert isinstance(props["value"], (int, float))
            assert 50.0 <= props["value"] <= 50_000.0
            assert props["observed"]

        geom = feat["geometry"]
        assert geom["type"] == "Point"
        lon, lat = geom["coordinates"]
        assert math.isfinite(lon) and math.isfinite(lat)
        assert build_markets.MM_LON_MIN <= lon <= build_markets.MM_LON_MAX
        assert build_markets.MM_LAT_MIN <= lat <= build_markets.MM_LAT_MAX
        assert round(lon, 5) == lon
        assert round(lat, 5) == lat


def test_markets_two_builds_from_raw_give_identical_checksum(tmp_path: Path) -> None:
    if not (build_markets.RAW_MARKETS_PATH.is_file() and build_markets.RAW_PRICES_PATH.is_file()):
        pytest.skip("local raw WFP markets/prices CSVs not present")
    g1, m1 = tmp_path / "mk1.geojson", tmp_path / "m1.json"
    g2, m2 = tmp_path / "mk2.geojson", tmp_path / "m2.json"
    e1 = build_markets.build_from_raw(
        build_markets.RAW_MARKETS_PATH,
        build_markets.RAW_PRICES_PATH,
        g1,
        m1,
        retrieved="2027-01-01",
    )
    e2 = build_markets.build_from_raw(
        build_markets.RAW_MARKETS_PATH,
        build_markets.RAW_PRICES_PATH,
        g2,
        m2,
        retrieved="2027-01-01",
    )
    assert e1["sha256_raw"] == e2["sha256_raw"]
    assert e1["sha256_output"] == e2["sha256_output"]
    assert g1.read_bytes() == g2.read_bytes()
    assert e1["sha256_output"] == _sha256(MARKETS_PATH)
