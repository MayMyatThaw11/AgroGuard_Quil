import argparse
import csv
import json
from collections import Counter
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parent


def read_rows(name):
    with (ROOT / name).open(encoding="utf-8-sig", newline="") as file:
        rows = list(csv.DictReader(file))
    if not rows or any(None in row or not all(row.values()) for row in rows):
        raise ValueError(f"Empty or malformed row in {name}")
    return rows


def verify(live):
    inventory = read_rows("evidence/api-inventory.csv")
    operations = {row["Method"] + " " + row["Path"] for row in inventory}
    if len(operations) != len(inventory):
        raise ValueError("Duplicate operation in inventory")
    guards = read_rows("evidence/guard-checks.csv")
    sessions = {
        "F": "Farmer (other farm)",
        "B": "Buyer",
        "I": "IT",
        "S": "Signed out",
        "R": "Revoked",
        "switch": "Switched with stale stamp",
    }
    measured = {}
    for guard in guards:
        key = guard["Operation"], guard["Session"]
        if (
            key in measured
            or guard["Actual"] != guard["Expected"]
            or guard["Scope"] != "True"
            or guard["Unchanged"] != "True"
        ):
            raise ValueError(f"Failed or duplicate guard {key}")
        measured[key] = guard["Actual"]
    for item in inventory:
        op = item["Method"] + " " + item["Path"]
        for session, column in sessions.items():
            status = measured.pop((op, session), None)
            if status is None and session not in {"B", "I"}:
                raise ValueError(f"Missing guard for {op} {session}")
            if item[column] != (status or "Unresolved"):
                raise ValueError(f"Guard mismatch for {op} {session}")
    if measured:
        raise ValueError(f"Unknown guard keys {list(measured)}")
    if live:
        with urlopen("http://127.0.0.1:18110/openapi.json", timeout=15) as response:
            paths = json.load(response)["paths"]
        actual = {
            method.upper() + " " + path
            for path, spec in paths.items()
            for method in spec
            if method
            in {"get", "post", "put", "patch", "delete", "head", "options", "trace"}
        }
        if actual != operations:
            raise ValueError(f"API inventory mismatch {actual ^ operations}")
        print(len(actual), "operations verified against the local schema")
    rows = []
    for name in ["engineering", "systems", "role-checks", "journey-cases"]:
        batch = read_rows(name + ".csv")
        print(name, len(batch), dict(Counter(row["State"] for row in batch)))
        rows.extend(batch)
        if name == "role-checks":
            cases = Counter((r["Operation"], r["Actor case"]) for r in batch)
            actors = {r["Actor case"] for r in batch}
            if len(actors) != 5 or cases != Counter(
                (op, a) for op in operations for a in actors
            ):
                raise ValueError("Incomplete or duplicated role matrix")
        if name == "journey-cases":
            dimensions = ("Journey", "Condition", "Language", "Surface")
            keys = {tuple(r[k] for k in dimensions) for r in batch}
            if len(keys) != len(batch) or len(batch) != 48 * 3 * 4 * 2:
                raise ValueError("Incomplete or duplicated journey matrix")
    ids = {r["ID"] for r in rows}
    if len(ids) != len(rows):
        raise ValueError("Duplicate task ID")
    for row in rows:
        if row["State"] not in {"Open", "In progress", "Pass", "Fail", "Blocked"}:
            raise ValueError(row["ID"])
        if (
            row["State"] != "Open"
            and not (ROOT / row["Evidence link"].split("#")[0]).is_file()
        ):
            raise ValueError(f"Missing local evidence for {row['ID']}")
    for spiral in range(1, 7):
        group = [r for r in rows if r["Spiral"] == str(spiral)]
        print("Spiral", spiral, len(group), dict(Counter(r["State"] for r in group)))
    print(len(rows), "rows checked. This verifies the register, not the product.")
    return rows


def require_first(rows):
    expected = {
        f"E{card}-{step}"
        for card in ("01", "R1", "R2", "R3", "07", "02", "03")
        for step in "ABCD"
    }
    expected.update(f"SYS-{number:02}" for number in range(1, 8))
    expected.update(
        f"UX-{journey:02}-{condition}-{surface}-{lang}"
        for journey in range(1, 11)
        for condition in range(1, 4)
        for surface in "PKTZ"
        for lang in ("en", "my")
    )
    expected.update(
        f"AUTH-{number:03}-{actor}" for number in range(1, 159) for actor in "FBISR"
    )
    first = [r for r in rows if r["Spiral"] == "1"]
    missing = expected.difference(r["ID"] for r in first)
    if missing:
        raise SystemExit(f"Missing Spiral 1 cases: {sorted(missing)}")
    pending = [r for r in first if r["State"] != "Pass"]
    if pending:
        groups = Counter(r["Parent"] for r in pending)
        raise SystemExit(
            f"Spiral 1 remains open. {len(pending)} incomplete rows {dict(groups)}"
        )
    print(
        "Spiral 1 register is green. Review physical evidence and sign-off separately."
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--live", action="store_true")
    parser.add_argument("--require-spiral-1", action="store_true")
    args = parser.parse_args()
    records = verify(args.live)
    if args.require_spiral_1:
        require_first(records)
