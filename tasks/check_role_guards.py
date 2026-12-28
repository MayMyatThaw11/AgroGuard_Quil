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
        settings.users = SecretStr(
            "Ann:sample-a:farmer:farm_a;Bao:sample-b:buyer;Lee:sample-it:it"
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
        }

        results = []
        try:
            for row in rows:
                actor = row["ID"][-1]
                if (
                    actor not in actors
                    or row["Proposed acceptance"] != "No access through this role"
                ):
                    continue
                method, template = row["Operation"].split(" ", 1)
                path = re.sub(
                    r"\{[^}]+\}", "fixture", template.replace("{farm_id}", "farm_b")
                )
                response = client.request(method, path, headers=actors[actor], json={})
                status = str(response.status_code)
                results.append((row["ID"], row["Operation"], status))
        finally:
            client.close()
            store.close_all()
    with (ROOT / "evidence/guard-checks.csv").open(
        "w", encoding="utf-8", newline=""
    ) as output:
        writer = csv.writer(output, lineterminator="\n")
        writer.writerow(["ID", "Operation", "Guard result"])
        writer.writerows(results)
    print(Counter(status for _, _, status in results))
    if not results or any(status != "403" for _, _, status in results):
        raise SystemExit("Missing or failed denial cases")
    print("403 responses establish denial for these named fixtures only.")


if __name__ == "__main__":
    check()
