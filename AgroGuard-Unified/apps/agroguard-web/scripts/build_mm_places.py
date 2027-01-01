"""Copy the reviewed markets and water points into the web app as short rows.

Input: backend/agriquill/research/map_layers (markets: WFP via HDX, CC BY-IGO. Water points: OpenStreetMap, ODbL 1.0).
Usage: python build_mm_places.py <map_layers folder> <output folder>
"""
import hashlib
import json
import sys
from pathlib import Path


def layer(folder, name):
    raw = Path(folder, name + ".geojson").read_bytes()
    entry = next(e for e in json.loads(Path(folder, "manifest.json").read_text("utf8")) if e["layer"] == name)
    if hashlib.sha256(raw).hexdigest() != entry["sha256_output"]:
        sys.exit(f"{name}.geojson does not match its manifest")
    rows = [(f["properties"], *f["geometry"]["coordinates"]) for f in json.loads(raw)["features"]]
    return {"attribution": entry["attribution"], "licence": entry["licence"], "period": entry["period"]}, rows


def main(folder, out):
    market_source, markets = layer(folder, "markets")
    water_source, water = layer(folder, "water_points")
    data = {
        "marketSource": market_source,
        "waterSource": water_source,
        "markets": [[p["id"], p["name"], p["admin1"], lat, lon, p["value"], p["observed"]] for p, lon, lat in markets],
        "water": [[p["id"], p["value"], p["name"], p["name_my"], lat, lon] for p, lon, lat in water],
    }
    Path(out, "mm-places.json").write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False), "utf8", newline="\n")
    print(len(data["markets"]), "markets;", len(data["water"]), "water points")


if __name__ == "__main__":
    main(*sys.argv[1:])
