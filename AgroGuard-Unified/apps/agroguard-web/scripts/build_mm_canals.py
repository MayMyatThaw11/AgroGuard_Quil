"""Copy the reviewed canals layer into the web app without the fields the map does not draw.

Input: backend/agriquill/research/map_layers/canals.geojson and manifest.json (OpenStreetMap, ODbL 1.0).
Usage: python build_mm_canals.py <map_layers folder> <output folder>
"""
import hashlib
import json
import sys
from pathlib import Path


def main(layers, out):
    raw = Path(layers, "canals.geojson").read_bytes()
    entry = next(e for e in json.loads(Path(layers, "manifest.json").read_text("utf8")) if e["layer"] == "canals")
    if hashlib.sha256(raw).hexdigest() != entry["sha256_output"]:
        sys.exit("canals.geojson does not match its manifest")
    features = [
        {
            "type": "Feature",
            "properties": {k: f["properties"][k] for k in ("name", "name_my") if f["properties"][k]},
            "geometry": f["geometry"],
        }
        for f in json.loads(raw)["features"]
    ]
    head = {"type": "FeatureCollection", "attribution": entry["attribution"], "licence": entry["licence"], "observed": entry["period"]}
    Path(out, "mm-canals.json").write_text(json.dumps({**head, "features": features}, separators=(",", ":"), ensure_ascii=False), "utf8", newline="\n")
    print(len(features), "canals")


if __name__ == "__main__":
    main(*sys.argv[1:])
