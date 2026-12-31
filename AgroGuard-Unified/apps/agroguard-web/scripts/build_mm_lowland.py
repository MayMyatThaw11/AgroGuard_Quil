"""Measure how much of each Myanmar township lies close to sea level.

Input: geoBoundaries MMR ADM3 (CC BY 4.0). Heights: Copernicus DEM GLO-90, public bucket.
Heights include trees and roofs, and can be several metres off, so the result is a guide to low land and not a flood map.
Needs rasterio and shapely 2.1 or later, which are not project dependencies.
Usage: python build_mm_lowland.py <adm3.geojson> <output folder>
"""
import json
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import rasterio
from rasterio.features import rasterize
from shapely.geometry import box, shape
from shapely.strtree import STRtree

NAME = "Copernicus_DSM_COG_30_N{:02d}_00_E{:03d}_00_DEM"
TILE = "/vsicurl/https://copernicus-dem-90m.s3.amazonaws.com/" + NAME + "/" + NAME + ".tif"
LOW_M = 5
BINS = np.arange(-20, 6001)  # one-metre steps, for the median


def tile(corner):
    lat, lon = corner
    try:
        with rasterio.open(TILE.format(lat, lon, lat, lon)) as source:
            return corner, source.read(1), source.transform
    except rasterio.errors.RasterioIOError as error:
        # Copernicus publishes no file for tiles that are all sea.
        if "404" in str(error) or "does not exist" in str(error) or "not recognized" in str(error):
            return corner, None, None
        raise


def main(adm3, out):
    towns = json.loads(Path(adm3).read_text("utf8"))["features"]
    shapes = [shape(f["geometry"]).buffer(0) for f in towns]
    tree = STRtree(shapes)
    corners = [(a, o) for a in range(9, 29) for o in range(92, 102) if len(tree.query(box(o, a, o + 1, a + 1), predicate="intersects"))]
    counts = np.zeros((len(shapes) + 1, len(BINS)))
    low = np.zeros(len(shapes) + 1)
    with ThreadPoolExecutor(6) as pool:
        for corner, height, transform in pool.map(tile, corners):
            if height is None:
                print("no tile", *corner)
                continue
            owner = rasterize(((g, i + 1) for i, g in enumerate(shapes)), out_shape=height.shape, transform=transform, dtype="uint16")
            # Open sea is stored as exactly 0.
            on_land = (owner > 0) & (height != 0)
            own, metres = owner[on_land], height[on_land]
            weight = np.repeat(np.cos(np.radians(corner[0] + 1 - (np.arange(height.shape[0]) + 0.5) / height.shape[0]))[:, None], height.shape[1], axis=1)[on_land]
            np.add.at(counts, (own, np.clip(np.round(metres).astype(int) + 20, 0, len(BINS) - 1)), weight)
            low += np.bincount(own, weight * (metres <= LOW_M), len(low))
    result = {}
    for i, town in enumerate(towns, 1):
        total = counts[i].sum()
        assert total, town["properties"]["shapeName"]
        result[town["properties"]["shapeID"][-8:]] = [round(100 * low[i] / total), int(BINS[np.searchsorted(np.cumsum(counts[i]), total / 2)])]
    Path(out, "mm-lowland.json").write_text(json.dumps({"lowM": LOW_M, "towns": result}, separators=(",", ":")), "utf8")
    ranked = sorted(((*result[t["properties"]["shapeID"][-8:]], t["properties"]["shapeName"]) for t in towns), key=lambda r: -r[0])
    print(len(result), "townships;", sum(r[0] >= 50 for r in ranked), "have half or more of their land within", LOW_M, "m; lowest", ranked[:8])


if __name__ == "__main__":
    main(*sys.argv[1:])
