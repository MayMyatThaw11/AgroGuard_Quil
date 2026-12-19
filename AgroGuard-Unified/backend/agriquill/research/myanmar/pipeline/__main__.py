import argparse
import json
from pathlib import Path

from .acquisition import acquire
from .prepare import clean, extract, validate
from .reports import reports


def main():
    parser = argparse.ArgumentParser(description="Local Myanmar agricultural research")
    steps = ["acquire", "extract", "clean", "validate", "features", "train", "evaluate"]
    parser.add_argument("stage", choices=steps + ["all", "reports"])
    parser.add_argument("--root", type=Path, default=Path.home() / "AgriQillData")
    parser.add_argument(
        "--source",
        action="append",
        help="Publication ID, repeatable. Use a separate root for subset runs.",
    )
    parser.add_argument("--offline", action="store_true")
    parser.add_argument("--retry", action="store_true")
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument(
        "--force", action="store_true", help="Re-extract pages from checksummed originals"
    )
    parser.add_argument("--crop", action="append")
    parser.add_argument("--region", action="append")
    parser.add_argument("--start", type=int)
    parser.add_argument("--end", type=int)
    args = parser.parse_args()
    root = args.root.expanduser().resolve()
    if args.start and args.end and args.end < args.start:
        parser.error("End year must follow start year")
    if args.dry_run:
        print(
            json.dumps(
                acquire(root, offline=args.offline, dry_run=True, sources=args.source), indent=2
            )
        )
        return
    for step in steps if args.stage == "all" else [args.stage]:
        if step == "acquire":
            records = acquire(root, offline=args.offline, sources=args.source, retry=args.retry)
            print("Verified files", [r["source_id"] for r in records])
            if not records or (
                args.source and not set(args.source).issubset({r["source_id"] for r in records})
            ):
                raise SystemExit(
                    "Missing requested sources. Check data/metadata/acquisition_failures.json"
                )
        elif step == "extract":
            extract(root, args.source, args.force)
        elif step == "clean":
            clean(root)
        elif step == "validate":
            validate(root)
            reports(root)
        elif step == "reports":
            reports(root)
        else:
            from .training import evaluate, features, train

            if step == "features":
                features(root, args.region, args.crop, args.start, args.end)
                reports(root)
            elif step == "train":
                train(root)
            else:
                evaluate(root)


if __name__ == "__main__":
    main()
