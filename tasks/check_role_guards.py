import argparse
import csv
import os
import re
import sys
from collections import Counter
from datetime import UTC, datetime
from pathlib import Path
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parent
BACKEND = ROOT.parent / "AgroGuard-Unified/backend/agriquill"


def write_inventory(rows, results, evidence):
    owners = {
        "Service": {
            "Public health",
            "Administration",
            "IT oversight",
            "Training and scripts",
        },
        "Account": {"Identity", "IT assignment administration"},
        "Reference publisher": {
            "Agronomy reference",
            "Regional reference",
            "Market reference",
        },
        "Farm": {
            "Farm context",
            "Farm change",
            "Farm workflow",
            "Restricted decisions",
            "Evidence processing",
            "Technique comparison",
            "Field capture",
            "Field capture evidence",
            "Field capture plots",
            "Sensor history",
            "Sensor ingestion",
        },
        "Buyer": {
            "Buyer command",
            "Buyer history",
            "Demand board",
            "Request",
            "Saved search",
            "Season demand",
            "Supply search",
        },
        "Producer": {
            "Producer administration",
            "Seller command",
            "Seller history",
            "Surplus",
        },
        "Trade parties": {"Counterparty", "Delivery", "Payment report", "Pickup"},
    }
    owner = {
        purpose: group for group, purposes in owners.items() for purpose in purposes
    }
    purposes = {row["Operation"]: row["Purpose"] for row in rows}
    outcomes = {(r[1], r[2]): r[4] for r in results}
    if len(outcomes) != len(results) or any(
        r["Purpose"] != purposes[r["Operation"]] for r in rows
    ):
        raise ValueError("Duplicate session or inconsistent resource classification")
    path = ROOT / "evidence/api-inventory.csv"
    with path.open(encoding="utf-8-sig", newline="") as source:
        operations = [(r["Method"], r["Path"]) for r in csv.DictReader(source)]
    if Counter(f"{m} {p}" for m, p in operations) != Counter(purposes.keys()):
        raise ValueError("Role matrix differs from API inventory")
    sessions = ("F", "B", "I", "S", "R", "switch")
    inventory = []
    for method, route in operations:
        op = f"{method} {route}"
        purpose = purposes[op]
        inventory.append(
            [
                method,
                route,
                owner[purpose],
                purpose,
                *(outcomes.get((op, session), "Unresolved") for session in sessions),
                "guard-checks.csv",
            ]
        )
    with (evidence / path.name).open("w", encoding="utf-8", newline="") as output:
        writer = csv.writer(output, quoting=csv.QUOTE_ALL, lineterminator="\n")
        writer.writerow(
            [
                "Method",
                "Path",
                "Resource owner",
                "Purpose",
                "Farmer (other farm)",
                "Buyer",
                "IT",
                "Signed out",
                "Revoked",
                "Switched with stale stamp",
                "Evidence",
            ]
        )
        writer.writerows(inventory)


def check(evidence):
    from fastapi.testclient import TestClient
    from pydantic import SecretStr

    sys.path.insert(0, str(BACKEND))
    os.chdir(BACKEND)
    from agriquill import store
    from agriquill.api.main import app
    from agriquill.config import get_settings
    from tests.test_agriquill_farm_access import contract_text, live

    with (ROOT / "role-checks.csv").open(encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    with TemporaryDirectory() as directory:
        settings = get_settings()
        settings.environment = "production"
        settings.data_dir = directory
        settings.ledger_path = str(Path(directory) / "ledger.jsonl")
        settings.agroguard_url = None
        settings.write_token = None
        settings.builtin_user = None
        settings.public_farms = ""
        settings.farm_market_enabled = True
        settings.telemetry_webhook_token = SecretStr("fixture-hook")
        settings.agroguard_jwt_secret = None
        settings.users = SecretStr(
            "Ann:sample-a:farmer:farm_a;Bao:sample-b:buyer;Lee:sample-it:it;"
            "Ben:sample-c:farmer:farm_b"
        )
        live.register("farm_a", contract_text("farm_a"), "fixture")
        live.register("farm_b", contract_text("farm_b"), "fixture")
        client = TestClient(app)
        header = "X-AgriQuill-Write-Token"
        profile = client.get(
            "/api/v1/agriquill/auth/me", headers={header: "sample-a"}
        ).json()
        identity = profile["account"]
        stamp = identity + "@" + str(profile["assignment_revision"])
        actors = {
            "F": {header: "sample-a", "X-AgriQuill-Assignment": stamp},
            "B": {header: "sample-b"},
            "I": {header: "sample-it"},
            "S": {},
        }

        def changes():
            # Count writes on this isolated store's shared SQLite connections and ledger.
            ledger = Path(settings.ledger_path)
            return (
                sum(conn.total_changes for conn, _ in store._CONNS.values()),
                ledger.stat().st_size if ledger.exists() else 0,
            )

        results = []
        timeline = []
        try:
            # Run revoked sessions last, after testing the original assigned user.
            for row in sorted(rows, key=lambda r: r["ID"].endswith("-R")):
                actor = row["ID"][-1]
                method, template = row["Operation"].split(" ", 1)
                public = template in {
                    "/health",
                    "/api/v1/agriquill/health",
                    "/api/v1/agriquill/market/enabled",
                }
                # The simulator and planning endpoints are computations, not
                # signatures. Their effects require a separate positive test.
                if actor == "I" and template.endswith(
                    ("/tasks", "/plan", "/persona-plan", "/season-run")
                ):
                    continue
                rule = row["Proposed acceptance"]
                identity_route = template.endswith("/auth/me")
                market_restricted = (
                    actor == "I"
                    and "/market/" in template
                    and not (
                        method == "GET"
                        and template.rsplit("/market/", 1)[1]
                        in {
                            "enabled",
                            "benchmarks",
                            "status",
                            "outlook",
                            "outlook/towns",
                            "preorders",
                        }
                    )
                )
                if (
                    actor in {"B", "I"}
                    and not public
                    and not identity_route
                    and not market_restricted
                    and not (
                        actor == "B"
                        and row["Operation"]
                        in {
                            "GET /api/v1/agriquill/market/preorders",
                            "GET /api/v1/agriquill/market/buyers/{account}/reliability",
                        }
                    )
                    and not (
                        rule == "No access through this role"
                        or actor == "I"
                        and (
                            "IT status alone" in rule or template.endswith("/decision")
                        )
                    )
                ):
                    continue
                path = re.sub(
                    r"\{[^}]+\}", "fixture", template.replace("{farm_id}", "farm_b")
                )
                data = {"json": {}}
                if template.endswith("/proposals/{proposal_id}/decision"):
                    data = {
                        "json": {
                            "decision": "rejected",
                            "decided_by": "Lee" if actor == "I" else "Ann",
                        }
                    }
                if actor == "F":
                    device = "farm_b-F-01-tube"
                    field = {
                        "device_id": device,
                        "submission_id": "other-farm",
                        "reporter": "Ann",
                    }
                    if path.endswith("/telemetry/latest"):
                        data = {
                            "params": {"device_id": device, "metric": "water_depth_cm"}
                        }
                    elif path.endswith("/telemetry/readings"):
                        data = {
                            "json": {
                                **field,
                                "observed_at": datetime.now(UTC).isoformat(),
                                "values": {"water_depth_cm": 7},
                            }
                        }
                    elif path.endswith("/telemetry/readings/photo"):
                        if method == "POST":
                            data = {"json": {**field, "photo_base64": "/9j/AA=="}}
                        else:
                            data = {"content": b"\xff\xd8\xff\x00"}
                    elif path.endswith("/proposals"):
                        data = {"params": {"farm_id": "farm_b"}}
                if actor == "R" and actor not in actors:
                    revoke = client.put(
                        "/api/v1/agriquill/admin/assignments/" + identity,
                        headers=actors["I"],
                        json={
                            "expected_revision": profile["assignment_revision"],
                            "farm_id": None,
                            "reason": "isolated revocation fixture",
                        },
                    )
                    assert revoke.status_code == 200, revoke.status_code
                    history = client.get(
                        "/api/v1/agriquill/admin/assignments/" + identity + "/history",
                        headers=actors["I"],
                    ).json()["changes"]
                    latest, original = history
                    assert latest["revision"] == original["revision"] + 1
                    assert latest["previous"] == original["farm"] == "farm_a"
                    assert latest["farm"] is None
                    for change in (original, latest):
                        timeline.append(
                            (
                                change["at"],
                                "Ann",
                                "assignment",
                                change["revision"],
                                change["farm"] or "unassigned",
                            )
                        )
                    actors["R"] = actors["F"]
                    actors["switch"] = {**actors["F"], header: "sample-c"}
                for case in ["R", "switch"] if actor == "R" else [actor]:
                    expected = 401 if case == "S" else 403
                    if public:
                        expected = 200
                    elif case == "S" and path.endswith("/claim"):
                        expected = 404  # Unknown grower. A valid claim needs separate credentials.
                    elif case != "S" and identity_route:
                        expected = 200
                    headers = actors[case]
                    if "content" in data:
                        headers = {
                            **headers,
                            "Content-Type": "application/octet-stream",
                            "X-Submission": "other-farm",
                            "X-Device": device,
                            "X-Digest": store.sha256(data["content"]),
                            "X-Photo-Size": "4",
                            "X-Photo-Offset": "0",
                        }
                    before = changes()
                    response = client.request(method, path, headers=headers, **data)
                    unchanged = before == changes()
                    body = response.json()
                    if case in {"R", "switch"} and template.endswith(
                        "/telemetry/readings"
                    ):
                        timeline.append(
                            (
                                datetime.now(UTC).isoformat(),
                                "Ann" if case == "R" else "Ben",
                                "stale reading",
                                profile["assignment_revision"],
                                response.status_code,
                            )
                        )
                    safe = "farm_a" not in response.text
                    if public:
                        safe = body == (
                            {"status": "ok"}
                            if path.endswith("/health")
                            else {"enabled": True}
                        )
                    elif expected == 200:
                        name, workspace, farms = {
                            "F": ("Ann", "farmer", ["farm_a"]),
                            "B": ("Bao", "buyer", []),
                            "I": ("Lee", "it", None),
                            "R": ("Ann", "unassigned", []),
                            "switch": ("Ben", "farmer", ["farm_b"]),
                        }[case]
                        safe = (body["name"], body["workspace"], body["farms"]) == (
                            name,
                            workspace,
                            farms,
                        )
                        safe = safe and (body["account"] == identity) == (name == "Ann")
                        safe = safe and set(body) <= {
                            "name",
                            "workspace",
                            "farms",
                            "account",
                            "roles",
                            "sign_in_required",
                            "buyer_kind",
                            "assignment_revision",
                        }
                    elif case in {"R", "switch"}:
                        safe = (
                            safe
                            and body.get("detail")
                            == "assignment changed, sign in again"
                        )
                    if expected >= 400:
                        safe = safe and set(body) == {
                            "code",
                            "detail",
                            "message",
                            "request_id",
                            "status",
                            "timestamp",
                        }
                    results.append(
                        (
                            row["ID"],
                            row["Operation"],
                            case,
                            expected,
                            response.status_code,
                            "|".join(sorted(body)),
                            safe,
                            unchanged,
                        )
                    )
        finally:
            client.close()
            store.close_all()
    with (evidence / "guard-checks.csv").open(
        "w", encoding="utf-8", newline=""
    ) as output:
        writer = csv.writer(output, lineterminator="\n")
        writer.writerow(
            [
                "ID",
                "Operation",
                "Session",
                "Expected",
                "Actual",
                "Fields",
                "Scope",
                "Unchanged",
            ]
        )
        writer.writerows(results)
    print(Counter(row[4] for row in results))
    failures = [row for row in results if row[3] != row[4] or not row[6] or not row[7]]
    if not results or failures:
        for row in failures[:35]:
            print(*row)
        raise SystemExit("Missing or failed denial cases")
    write_inventory(rows, results, evidence)
    if len(timeline) != 4:
        raise ValueError("Incomplete revocation trace")
    with (evidence / "assignment-trace.csv").open(
        "w", encoding="utf-8", newline=""
    ) as output:
        writer = csv.writer(output, lineterminator="\n")
        writer.writerow(["Time", "Fixture", "Event", "Assignment revision", "Outcome"])
        writer.writerows(timeline)
    print(
        "Named fixtures only. Assignment replay checks use the old stamp on both accounts."
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path, default=ROOT / "evidence")
    target = parser.parse_args().output.resolve()
    target.mkdir(exist_ok=True, parents=True)
    check(target)
