"""Exercise own-farm, fresh-session and IT access for every operation on a disposable store."""

import argparse
import base64
import csv
import os
import re
import socket
import sys
from collections import Counter
from datetime import UTC, datetime
from pathlib import Path
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parent
BACKEND = ROOT.parent / "AgroGuard-Unified/backend/agriquill"
API = "/api/v1/agriquill"
TOKEN = "X-AgriQuill-Write-Token"
STAMP = "X-AgriQuill-Assignment"
PUBLIC = {"/health", f"{API}/health", f"{API}/market/enabled"}
SELF_AUDITED = {f"{API}/{name}" for name in ("contracts", "ledger", "proposals", "sites")}
DEVICE = "farm_a-F-01-tube"
PHOTO = b"\xff\xd8\xff\x00"

POINT = {"lat": 16.7, "lon": 95.6}
DAYS = {**POINT, "start": "2025-01-01", "end": "2025-01-05"}
PRODUCE = {"produce": "rice", "on": "2027-02-15"}
QUERY = {
    "/territory-profile": POINT,
    "/weather/now": POINT,
    "/volcano/nearest": POINT,
    "/faostat/qcl": {"country": "Myanmar", "item": "Rice"},
    "/fao/crop-calendar": {"country": "MM", "crop": "rice"},
    "/chirps/rainfall": DAYS,
    "/nasa-power/daily": DAYS,
    "/agronomy/et0": {**POINT, "date": "2025-01-05"},
    "/gleam/stress": POINT,
    "/gleam/daily": DAYS,
    "/gfw/forest-compliance": POINT,
    "/gfw/datasets": {"q": "tree"},
    "/gfw/coastal-vessels": POINT,
    "/gfw/vessels": {"q": "fixture"},
    "/telemetry/latest": {"device_id": DEVICE, "metric": "water_depth_cm"},
    "/contracts/{farm_id}/evidence-pack": {"parcel": "F-01"},
    "/proposals": {"farm_id": "farm_a"},
    "/knowledge/search": {"q": "rice"},
    "/market/outlook": {**PRODUCE, "town": "Pathein"},
    "/market/outlook/towns": PRODUCE,
    "/planner/water": {**POINT, "area_ha": 1},
    "/admin/national-accounts": {"period": "2025"},
}
CLIMATE = {"soil_ph": 6.4, "rainfall_mm": 1500, "temperature_c": 28}
BODY = {
    "/dsl/lint": {"script_content": "farm x {}"},
    "/sim/run": {"parcel_id": "F-01"},
    "/ml/crop-predict": CLIMATE,
    "/ml/plant-recommend": CLIMATE,
    "/sim/snapshot": {},
    "/evidence/validate": {"evidence": {}},
    "/evidence/passport": {"items": []},
    "/agronomy/eto": {
        "tmax_c": 33,
        "tmin_c": 24,
        "rh_mean_pct": 80,
        "wind2_ms": 1,
        "solar_mj_m2_day": 18,
    },
    "/ecocrop/screen": {"crop": "rice", "mean_temp_c": 28},
    "/contracts/{farm_id}/plan": {},
    "/contracts/{farm_id}/persona-plan": {
        "variations": [{"persona": "manual", "crew": 2}]
    },
    "/planner/suggest": {
        "area_ha": 1.2,
        "rice": True,
        "salinity_ppt": 0.4,
        "soil": "clay",
    },
    "/admin/report/farms/{farm_id}/region": {"region": "ayeyarwady", "reason": "scope fixture"},
    "/admin/national-accounts/releases": {
        "series": "Synthetic GDP",
        "sector": "Agriculture",
        "country": "MM",
        "period": "2025",
        "price_basis": "current",
        "unit": "million MMK",
        "value": 18,
        "edition": "fixture",
        "published_on": "2026-01-01",
        "source_url": "https://example.org/release",
    },
    "/admin/harvest-outlook": {
        "window_from": "2027-01-01",
        "window_to": "2027-01-31",
        "plans": [{"farm_id": "farm_a", "parcel": "F-01", "area_ha": 1, "yield_t_ha": 4}],
    },
    "/admin/incidents": {"signal_id": "fixture", "reviewer": "code:May"},
    "/admin/incidents/{case_id}/reviewer": {
        "reviewer": "code:May",
        "expected_revision": 1,
        "reason": "scope fixture",
    },
    "/admin/incidents/{case_id}/resolve": {"note": "scope fixture"},
}
# IT reaches these handlers, which refuse a record that does not exist.
IT_REFUSED_RECORDS = {
    "POST /admin/incidents": 404,
    "PUT /admin/incidents/{case_id}/reviewer": 404,
    "POST /admin/incidents/{case_id}/resolve": 404,
    "POST /admin/recovery/jobs/{run_id}/retry": 404,
}
# Farm crop work an assigned farmer may do. Decisions, watch and livestock also need a manager.
FARMER = {
    "POST /telemetry/readings",
    "PUT /telemetry/readings/photo",
    "POST /telemetry/readings/photo",
    "GET /telemetry/latest",
    "POST /contracts/{farm_id}/plan",
    "GET /contracts/{farm_id}/monitoring",
    "GET /contracts/{farm_id}/capture",
    "GET /proposals",
    "GET /contracts/{farm_id}/followups",
    "POST /contracts/{farm_id}/followups",
}
IT_MARKET = {"benchmarks", "status", "outlook", "outlook/towns", "preorders"}
IT_REFUSED_READS = {"GET /metrics", "GET /contracts/{farm_id}/capture"}
# Planning output, with no signer, approval or equipment command.
PLAN_KINDS = {"ops_plan", "twin_tasks_recorded", "vault_write"}
# IT reporting records. None of them approves work, moves stock or changes a farm record.
OVERSIGHT_KINDS = {"farm_region_reviewed", "official_series_imported", "harvest_outlook_issued"}
ADMIN_CHANGE = "PUT /admin/assignments/{account}"


def expected(case, operation):
    """Return the only acceptable status for this session and operation."""
    method, template = operation.split(" ", 1)
    name = template.removeprefix(API)
    short = f"{method} {name}"
    if template in PUBLIC or name == "/auth/me":
        return 200
    if case == "own farm":
        return 200 if short in FARMER else 403
    if case != "IT":
        return 403
    if name.startswith("/market/"):
        return 200 if method == "GET" and name.removeprefix("/market/") in IT_MARKET else 403
    if name in {"/telemetry/ttn", "/telemetry/chirpstack"}:
        return 401
    if name == "/sim/run":
        return 503  # Metered through AgroGuard sign-in, which this store does not have.
    if short in IT_REFUSED_RECORDS:
        return IT_REFUSED_RECORDS[short]
    if short == ADMIN_CHANGE:
        return 422  # The reviewed change itself is made below, with a reason.
    if method == "GET":
        return 403 if short in IT_REFUSED_READS else 200
    return 200 if name in BODY else 403


def block_network():
    connect = socket.socket.connect

    def local_only(self, address):
        if isinstance(address, tuple) and address[0] not in {"127.0.0.1", "::1"}:
            raise OSError("network blocked for this check")
        return connect(self, address)

    def lookup(*_args, **_kwargs):
        raise socket.gaierror("network blocked for this check")

    socket.socket.connect = local_only
    socket.getaddrinfo = lookup


def check(evidence):
    block_network()
    from fastapi.testclient import TestClient
    from pydantic import SecretStr

    sys.path.insert(0, str(BACKEND))
    os.chdir(BACKEND)
    from agriquill import jobs, live, planner_api, store
    from agriquill.api import main
    from agriquill.api.main import app
    from agriquill.config import get_settings
    from agriquill.data import ecocrop
    from agriquill.ledger import Ledger
    from tests.field_capture_server import seed_review
    from tests.test_agriquill_farm_access import contract_text
    from tests.test_agriquill_ops import _plan_body
    from tests.test_agriquill_season_run import body as season_body
    from tests.test_agriquill_twin import _task
    from tests.test_comparison import sheet
    from tests.test_water_replay import BODY as WATER

    BODY["/ops/plan"] = _plan_body()
    BODY["/tasks"] = [_task("D-01", "FM-001", "Scout & NDVI scan", ["PD-01"])]
    BODY["/farms/{farm_id}/parcels/{parcel_id}/season-run"] = season_body()
    BODY["/simulations/water"] = WATER
    BODY["/simulations/compare"] = {
        "context": WATER["context"],
        "revision": 0,
        "worksheet": sheet().model_dump(mode="json"),
        "independent_yield": 4,
    }
    crop = ecocrop.load()["crops"][0]["name"]
    BODY["/ecocrop/screen"]["crop"] = crop
    BODY["/contracts/verify"] = {"text": contract_text("farm_a")}

    async def outside(*_args):
        return {"source": "fixture"}

    main.fetch_soil = main.fetch_weather = outside
    planner_api._daily = lambda *_args: [
        {"date": f"2027-01-0{day}", "rain_mm": 0.0, "et0_mm": 4.0} for day in range(1, 8)
    ]
    jobs._RUNS["fixture"] = {"run_id": "fixture", "job": "fixture", "status": "DONE"}
    main._JOBS["fixture"] = {"task_id": "fixture", "status": "COMPLETED"}
    main._JOB_OWNERS["fixture"] = "code:May"

    with (ROOT / "role-checks.csv").open(encoding="utf-8-sig", newline="") as source:
        operations = {
            r["Operation"]: (r["ID"][:-2], r["Proposed acceptance"])
            for r in csv.DictReader(source)
            if r["ID"].endswith("-I")
        }
    results = []
    with TemporaryDirectory() as directory:
        settings = get_settings()
        settings.environment = "production"
        settings.data_dir = directory
        settings.ledger_path = str(Path(directory) / "ledger.jsonl")
        for unset in ("agroguard_url", "write_token", "builtin_user", "agroguard_jwt_secret"):
            setattr(settings, unset, None)
        settings.public_farms = ""
        settings.farm_market_enabled = True
        settings.telemetry_webhook_token = SecretStr("fixture-hook")
        users = "Ann:a:farmer:farm_a;Ben:b:farmer:farm_b;Bao:c:buyer;May:it:it;Lee:ops:it"
        settings.users = SecretStr(users)
        for farm in ("farm_a", "farm_b"):
            live.register(farm, contract_text(farm), "fixture")
        proposal = seed_review("farm_a", "Canal")
        client = TestClient(app, raise_server_exceptions=False)
        access = Path(directory) / "access-audit.jsonl"
        observed = datetime.now(UTC).isoformat()

        def session(code):
            headers = {TOKEN: code}
            me = client.get(f"{API}/auth/me", headers=headers).json()
            if "assignment_revision" in me:
                headers[STAMP] = f"{me['account']}@{me['assignment_revision']}"
            return headers, me

        def state():
            ledger = Path(settings.ledger_path)
            return (
                sum(conn.total_changes for conn, _ in store._CONNS.values()),
                ledger.stat().st_size if ledger.exists() else 0,
            )

        def call(operation, headers):
            method, template = operation.split(" ", 1)
            name = template.removeprefix(API)
            path = template.replace("{farm_id}", "farm_a").replace("{proposal_id}", proposal)
            path = path.replace("{parcel_id}", "F-01").replace("{town}", "Pathein")
            path = path.replace("{key}", crop)
            if name in {"/farms/{farm_id}", "/farms/{farm_id}/region"}:
                path = path.replace("farm_a", "FM-001")
            path = re.sub(r"\{[^}]+\}", "fixture", path)
            data = {"params": QUERY.get(name)}
            person = client.get(f"{API}/auth/me", headers=headers).json()["name"]
            entry = {"device_id": DEVICE, "submission_id": "scope", "reporter": person}
            if name == "/telemetry/readings":
                data["json"] = {
                    **entry,
                    "observed_at": observed,
                    "values": {"water_depth_cm": 7},
                    "photo_pending": True,
                }
            elif name == "/telemetry/readings/photo" and method == "POST":
                data["json"] = {**entry, "photo_base64": base64.b64encode(PHOTO).decode()}
            elif name == "/telemetry/readings/photo":
                data["content"] = PHOTO
                headers = {
                    **headers,
                    "Content-Type": "application/octet-stream",
                    "X-Submission": "scope",
                    "X-Device": DEVICE,
                    "X-Digest": store.sha256(PHOTO),
                    "X-Photo-Size": str(len(PHOTO)),
                    "X-Photo-Offset": "0",
                }
            elif operation == f"POST {API}/contracts/{{farm_id}}/followups":
                data["json"] = {
                    "id": "scope-job",
                    "title": "Pump water",
                    "paddy_id": "F-01",
                    "reason": "no_fuel",
                    "reported_at": observed,
                }
            elif name.endswith("/decision"):
                data["json"] = {"decision": "approved", "decided_by": person}
            elif method != "GET":
                data["json"] = BODY.get(name, {})
            before = state()
            response = client.request(method, path, headers=headers, **data)
            return response, before == state()

        def record(case, operation, response, unchanged, audited=""):
            file = "json" not in response.headers.get("content-type", "")
            body = response.headers.get("content-type", "") if file else response.json()
            farm_b = case == "own farm" and "farm_b" in response.text
            results.append(
                {
                    "ID": operations[operation][0],
                    "Operation": operation,
                    "Session": case,
                    "Expected": expected(case, operation),
                    "Status": response.status_code,
                    "Other farm": farm_b,
                    "Unchanged": unchanged,
                    "Not cached": response.headers.get("cache-control") == "private, no-store",
                    "Audited": audited,
                    "Fields": body
                    if file
                    else "|".join(sorted(body))[:160]
                    if isinstance(body, dict)
                    else f"{len(body)} rows",
                }
            )

        def audits():
            return Ledger(access).entries() if access.exists() else []

        try:
            ann, first = session("a")
            for operation in operations:
                record("own farm", operation, *call(operation, ann))
            it, _ = session("it")
            for operation in operations:
                seen = len(audits())
                logged = len(Ledger(settings.ledger_path).entries())
                response, unchanged = call(operation, it)
                new = audits()[seen:]
                kinds = {e["kind"] for e in Ledger(settings.ledger_path).entries()[logged:]}
                assert kinds <= PLAN_KINDS | OVERSIGHT_KINDS, (operation, kinds)
                purpose = " ".join(operation.replace(API, "").split())
                template = operation.split(" ", 1)[1]
                good = (
                    len(new) == 1
                    and new[0]["payload"]["actor"] == "code:May"
                    and (template in SELF_AUDITED or new[0]["payload"]["purpose"] == purpose)
                    and (
                        "{farm_id}" not in template or new[0]["payload"]["farm_id"] in {"farm_a", "FM-001"}
                    )
                )
                record("IT", operation, response, unchanged, good if new else "none")
            ops, _ = session("ops")
            revoked = client.put(
                f"{API}/admin/assignments/{first['account']}",
                headers=ops,
                json={
                    "expected_revision": first["assignment_revision"],
                    "farm_id": None,
                    "reason": "scope fixture",
                },
            )
            assert revoked.status_code == 200, revoked.text
            settings.users = SecretStr(users.replace("May:it:it", "May:it:farmer"))
            sessions = {
                "farmer revoked, signed in again": session("a")[0],
                "next farmer, same phone": session("b")[0],
                "IT revoked, signed in again": session("it")[0],
            }
            for case, headers in sessions.items():
                for operation in operations:
                    record(case, operation, *call(operation, headers))
        finally:
            client.close()
            store.close_all()
    with (evidence / "role-scope.csv").open("w", encoding="utf-8", newline="") as output:
        writer = csv.DictWriter(output, list(results[0]), lineterminator="\n")
        writer.writeheader()
        writer.writerows(results)
    failures = [
        r
        for r in results
        if r["Status"] != r["Expected"]
        or r["Other farm"]
        or not r["Not cached"]
        or (r["Status"] >= 400 and not r["Unchanged"])
        or r["Audited"] is False
        or (
            r["Audited"] == "none"
            and r["Operation"].split(" ", 1)[1] not in PUBLIC | {f"{API}/auth/me"}
        )
    ]
    if len(results) != 5 * len(operations) or failures:
        for row in failures[:35]:
            print(*row.values())
        raise SystemExit("Missing or failed scope cases")
    print(datetime.now(UTC).isoformat(), Counter((r["Session"], r["Status"]) for r in results))
    return results


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=ROOT / "evidence")
    target = parser.parse_args().output.resolve()
    target.mkdir(exist_ok=True, parents=True)
    check(target)
