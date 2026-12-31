"""Build the Myanmar township layer of the farm map.

Inputs: geoBoundaries MMR ADM3 and ADM1 (CC BY 4.0), ESA WorldCover 2021 v200 (CC BY 4.0, public bucket)
and the validated CSO table 3.03 rows from backend/agriquill/research/myanmar.
Needs rasterio and shapely 2.1 or later, which are not project dependencies.
Usage: python build_mm_townships.py <adm3.geojson> <adm1.geojson> <validated crops.csv> <extracted crops.json> <names.json> <output folder>
names.json maps each English township name to Burmese (Wikidata labels, CC0, plus lib/myanmarLocations.ts).
"""
import collections
import csv
import json
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import rasterio
import shapely
from rasterio.features import rasterize
from rasterio.transform import from_origin
from shapely.geometry import shape
from shapely.ops import unary_union

TILE = "/vsicurl/https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N{:02d}E{:03d}_Map.tif"
CROPLAND, NO_DATA = 40, 0
SIZE = 1125  # one sample every 32 pixels, about 320 m
CAPITAL = {"Pyinmana", "Oke Ta Ra Thi Ri", "Tatkon", "Za Bu Thi Ri", "Lewe", "Zay Yar Thi Ri", "Poke Ba Thi Ri", "Det Khi Na Thi Ri"}
REGION = {"Saigang": "Sagaing", "Tanitharyi": "Tanintharyi"}
YEAR = "2023-2024"  # 2024-2025 lost its early sesame rows in validation, which would misrank Magway


def tile(corner):
    lat, lon = corner
    try:
        with rasterio.open(TILE.format(lat, lon)) as source:
            return corner, source.read(1, out_shape=(SIZE, SIZE))
    except rasterio.errors.RasterioIOError as error:
        # WorldCover publishes no file for tiles that are all sea.
        if "404" in str(error) or "does not exist" in str(error) or "not recognized" in str(error):
            return corner, None
        raise


def cropland(shapes):
    west, south, east, north = unary_union(shapes).bounds
    corners = [(a, o) for a in range(int(south // 3 * 3), int(north) + 1, 3) for o in range(int(west // 3 * 3), int(east) + 1, 3)]
    crop, land = np.zeros(len(shapes) + 1), np.zeros(len(shapes) + 1)
    with ThreadPoolExecutor(8) as pool:
        for (lat, lon), classes in pool.map(tile, corners):
            if classes is None:
                print("no tile", lat, lon)
                continue
            step = 3 / SIZE
            owner = rasterize(((g, i + 1) for i, g in enumerate(shapes)), out_shape=(SIZE, SIZE), transform=from_origin(lon, lat + 3, step, step), dtype="uint16")
            rows = lat + 3 - (np.arange(SIZE) + 0.5) * step
            hectares = np.repeat((step * 111.32) ** 2 * np.cos(np.radians(rows))[:, None] * 100, SIZE, axis=1)
            land += np.bincount(owner.ravel(), (hectares * (classes != NO_DATA)).ravel(), len(land))
            crop += np.bincount(owner.ravel(), (hectares * (classes == CROPLAND)).ravel(), len(crop))
    return crop[1:], land[1:]


def place(parts):
    whole = unary_union(parts)
    main_part = max(getattr(whole, "geoms", [whole]), key=lambda p: p.area)
    centre = shapely.maximum_inscribed_circle(main_part, tolerance=0.02).coords[0]
    return {"at": [round(v, 2) for v in centre], "box": [round(v, 2) for v in whole.bounds]}


def division_crops(crops, extracted):
    rows = [r for r in csv.DictReader(open(crops, encoding="utf-8-sig")) if r["reporting_period"] == YEAR]
    printed = {(r["crop_id"], r["season"], r["region_id"]) for r in json.loads(Path(extracted).read_text("utf8"))
               if r["reporting_period"] == YEAR and r["region_name"] != "Union" and r["raw_sown_acres"]}
    kept = {(r["crop_id"], r["season"], r["region_id"]) for r in rows}
    # A crop with any season lost in validation would be ranked too low, so it is named as left out instead.
    left_out = sorted({crop for crop, _, _ in printed - kept})
    divisions = collections.defaultdict(collections.Counter)
    for r in rows:
        if r["crop_id"] not in left_out:
            divisions[r["region_id"]][r["crop_id"]] += float(r["raw_sown_acres"])
    return {"year": YEAR, "leftOut": left_out, "divisions": {
        k: [{"crop": c, "acres": int(a)} for c, a in v.most_common(5)] for k, v in sorted(divisions.items())}}


def main(adm3, adm1, crops, extracted, names, out):
    burmese = json.loads(Path(names).read_text("utf8"))
    towns = json.loads(Path(adm3).read_text("utf8"))["features"]
    regions = [(REGION.get(f["properties"]["shapeName"], f["properties"]["shapeName"]), shape(f["geometry"])) for f in json.loads(Path(adm1).read_text("utf8"))["features"]]
    shapes = [shape(f["geometry"]).buffer(0) for f in towns]
    crop, land = cropland(shapes)
    features = []
    for town, geometry, c, area in zip(towns, shapes, crop, land):
        name = town["properties"]["shapeName"]
        inside = [r for r, g in regions if g.contains(geometry.representative_point())]
        assert len(inside) == 1, name
        features.append({"type": "Feature", "properties": {
            "id": town["properties"]["shapeID"][-8:], "name": name, "my": burmese.get(name), "division": "Naypyidaw" if name in CAPITAL else inside[0],
            "cropHa": int(round(c, -2)) if area else None, "share": round(100 * c / area, 1) if area else None}})
    assert len({f["properties"]["id"] for f in features}) == len(features) == 330
    outlines = shapely.coverage_simplify(shapely.set_precision(shapes, 1e-5), 0.02)
    for feature, outline in zip(features, outlines):
        parts = sorted(getattr(outline, "geoms", [outline]), key=lambda p: p.area, reverse=True)
        parts = [parts[0], *(p for p in parts[1:] if p.area > 0.0015)]
        feature["geometry"] = {"type": "MultiPolygon", "coordinates": [[[[round(x, 3), round(y, 3)] for x, y in p.exterior.coords]] for p in parts]}
    Path(out, "mm-townships.json").write_text(json.dumps({"type": "FeatureCollection", "features": features}, separators=(",", ":"), ensure_ascii=False), "utf8")
    # Drawn from the townships so the region borders and the township borders are the same line.
    regions_out = collections.defaultdict(list)
    for feature in features:
        regions_out[feature["properties"]["division"]].append(shapely.set_precision(shape(feature["geometry"]).buffer(0.004), 0.001))
    divisions = [{"type": "Feature", "properties": {"division": name, **place(parts)}, "geometry": {"type": "MultiPolygon", "coordinates": [
        [[[round(x, 3), round(y, 3)] for x, y in p.exterior.coords]] for g in [unary_union(parts).buffer(-0.004).simplify(0.004)] for p in getattr(g, "geoms", [g])]}} for name, parts in sorted(regions_out.items())]
    Path(out, "mm-divisions.json").write_text(json.dumps({"type": "FeatureCollection", "features": divisions}, separators=(",", ":")), "utf8")
    Path(out, "mm-division-crops.json").write_text(json.dumps(division_crops(crops, extracted), separators=(",", ":")), "utf8")
    print(len(features), "townships", round(sum(crop) / 1e6, 2), "M ha cropland of", round(sum(land) / 1e6, 2), "M ha")


if __name__ == "__main__":
    main(*sys.argv[1:])
