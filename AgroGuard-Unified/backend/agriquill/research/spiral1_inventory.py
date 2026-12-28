import argparse
import csv
import hashlib
import json
import math
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
AG = ROOT / "backend/agroguard/app"
AQ = ROOT / "backend/agriquill/agriquill/ml_models"
VISION = ROOT / "plant_disease_detection/trained_models"


def info(path):
    if not path.is_file():
        return {"present": False}
    with path.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    return {"present": True, "bytes": path.stat().st_size, "sha256": digest}


def table(path):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        return list(csv.DictReader(stream))


def generated_label(row):
    ph, rain, temp = (float(row[k]) for k in ("soil_pH", "rainfall_mm", "temperature_c"))
    if rain > 400 and ph > 6:
        return "Rice"
    if rain < 100:
        return "Sesame"
    if temp < 25:
        return "Wheat"
    return "Corn" if 200 < rain < 400 else "Beans"


def probe(weights, labels, group):
    import torch
    from torchvision import models

    torch.set_num_threads(1)
    model = models.mobilenet_v3_large(weights=None) if group else models.resnet18(weights=None)
    if group:
        model.classifier[3] = torch.nn.Linear(model.classifier[3].in_features, labels)
    else:
        model.fc = torch.nn.Linear(model.fc.in_features, labels)
    model.load_state_dict(torch.load(weights, map_location="cpu", weights_only=True), strict=True)
    with torch.inference_mode():
        scores = model.eval()(torch.zeros(1, 3, 224, 224))
    if scores.shape != (1, labels) or not torch.isfinite(scores).all():
        raise ValueError("invalid output")
    return "strict CPU load and finite zero-tensor output"


def regional_scores(path):
    by_split = {}
    keys = set()
    for row in table(path):
        split = row["origin"] + "-" + row["experiment"]
        key = (split, row["region_id"], row["crop_id"], row["season"], row["year"])
        if row["role"] != "score" or key in keys or int(row["year"]) - int(row["lag_year"]) != 2:
            raise ValueError("unmatched prediction or duplicate scoring key")
        keys.add(key)
        by_split.setdefault(split, []).append(row)
    if not by_split:
        raise ValueError("no regional predictions")
    scores = {}
    for split, rows in sorted(by_split.items()):
        errors = {}
        for method in ("last", "mean", "ridge", "xgb", "mlp", "hybrid"):
            differences = [abs(float(r[method]) - float(r["actual"])) for r in rows]
            if not all(math.isfinite(d) for d in differences):
                raise ValueError("invalid prediction")
            errors[method] = round(math.fsum(differences) / len(rows), 4)
        scores[split] = {"mae_t_per_ha": errors, "pairs": len(rows)}
    return {"input": info(path), "splits": scores}


def audit(run_vision):
    files = {}
    for folder in (AQ / "artifacts", AG / "ml/artifacts"):
        for filename in ("crop_model.joblib", "label_encoder.joblib"):
            path = folder / filename
            files[path.relative_to(ROOT).as_posix()] = info(path)
    for path in (
        AG / "ml/artifacts/asean_crop_gnb.joblib",
        ROOT / "plant_disease_detection/app/ml/weights/gatekeeper.joblib",
    ):
        files[path.relative_to(ROOT).as_posix()] = info(path)
    town = AQ / "data/township_agricultural_data.csv"
    asean = AG / "ml/data/ASEAN_Top50_Crop_Training_Data_Verified.csv"
    for path in (
        town,
        asean,
        AG / "data/township_agricultural_data.csv",
        AG / "ml/data/ASEAN_Top50_Crop_Rules_Cleaned.csv",
    ):
        files[path.relative_to(ROOT).as_posix()] = info(path)
    t = table(town)
    a = table(asean)
    counts = Counter(row["label"] for row in a)
    results = {
        "township_rows": len(t),
        "township_labels": len({r["best_crop"] for r in t}),
        "matches_generator_rule": sum(generated_label(r) == r["best_crop"] for r in t),
        "asean_rows": len(a),
        "asean_labels": len(counts),
        "asean_rows_per_label_range": [min(counts.values()), max(counts.values())],
        "asean_columns": list(a[0]),
        "files": files,
        "vision": {},
        "field_validation": "unavailable",
    }
    groups = sorted(VISION.glob("Group_*"))
    if len(groups) != 5:
        raise ValueError("expected five group directories")
    for folder in [AG / "ml/artifacts", *groups]:
        group = folder in groups
        labels = folder / ("class_names.json" if group else "disease_classes.json")
        weights = folder / ("best_model.pth" if group else "disease_model.pth")
        for path in [labels, weights, folder / "model.onnx"] if group else [labels, weights]:
            files[path.relative_to(ROOT).as_posix()] = info(path)
        names = json.loads(labels.read_text(encoding="utf-8"))
        result = {"outputs": len(names), "checks": "not run"}
        if run_vision:
            try:
                result["checks"] = probe(weights, len(names), group)
            except Exception as exc:
                result["checks"] = "failed: " + type(exc).__name__
        results["vision"][folder.relative_to(ROOT).as_posix()] = result
    return results


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--vision", action="store_true")
    parser.add_argument("--regional", type=Path)
    args = parser.parse_args()
    result = audit(args.vision)
    if args.regional:
        result["regional"] = regional_scores(args.regional)
    print(json.dumps(result, indent=2, sort_keys=True))
    if any(r["checks"].startswith("failed") for r in result["vision"].values()) or any(
        not v["present"] for v in result["files"].values()
    ):
        sys.exit(1)
