import csv
import os
import re
import sys
from collections import Counter
from pathlib import Path
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parent
BACKEND = ROOT.parent / "AgroGuard-Unified/backend/agriquill"


def check():
    sys.path.insert(0, str(BACKEND))
    os.chdir(BACKEND)
    from fastapi.testclient import TestClient
    from pydantic import SecretStr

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
                if (
                    actor in {"F", "B", "I"}
                    and not public
                    and not (
                        rule == "No access through this role"
                        or actor == "I"
                        and "IT status alone" in rule
                    )
                ):
                    continue
                path = re.sub(
                    r"\{[^}]+\}", "fixture", template.replace("{farm_id}", "farm_b")
                )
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
                    actors["R"] = actors["F"]
                    actors["switch"] = {**actors["F"], header: "sample-c"}
                for case in ["R", "switch"] if actor == "R" else [actor]:
                    expected = 401 if case == "S" else 403
                    if public:
                        expected = 200
                    elif case == "S" and path.endswith("/claim"):
                        expected = 404  # Unknown grower. A valid claim needs separate credentials.
                    elif case in {"R", "switch"} and path.endswith("/auth/me"):
                        expected = 200
                    before = changes()
                    response = client.request(
                        method, path, headers=actors[case], json={}
                    )
                    unchanged = before == changes()
                    body = response.json()
                    safe = "farm_a" not in response.text
                    if public:
                        safe = body == (
                            {"status": "ok"}
                            if path.endswith("/health")
                            else {"enabled": True}
                        )
                    elif expected == 200:
                        safe = safe and body.get("farms") == (
                            [] if case == "R" else ["farm_b"]
                        )
                        safe = safe and (body["account"] == identity) == (case == "R")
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
    with (ROOT / "evidence/guard-checks.csv").open(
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
    print(
        "Named fixtures only. Assignment replay checks use the old stamp on both accounts."
    )


if __name__ == "__main__":
    check()
