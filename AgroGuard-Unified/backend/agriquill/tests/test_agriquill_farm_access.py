import hashlib
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr

from agriquill import jobs, live, sites, store, telemetry
from agriquill.api.main import create_app
from agriquill.config import get_settings
from agriquill.ledger import Ledger, get_ledger
from tests.field_capture_server import seed_review

client = TestClient(create_app())
BASE = "/api/v1/agriquill"
DEMO = "farm_ayeyarwady_demo"
A, B = "farm_a", "farm_b"
ADMIN = {"X-AgriQuill-Write-Token": "admin-code"}
ANN = {"X-AgriQuill-Write-Token": "code-a"}
BEN = {"X-AgriQuill-Write-Token": "code-b"}
USERS = (
    "Admin:admin-code:crew,manager; Ann:code-a:crew,manager:farm_a; Ben:code-b:crew,manager:farm_b"
)


def contract_text(farm_id: str, tube: str | None = None) -> str:
    text = live.SITE_TEMPLATE.format(
        boundary="",
        farm_id=farm_id,
        name="Test farm",
        country="MM",
        lat=16.7,
        lon=95.6,
        osm="way/1",
        area=1.0,
        crop_id="rice_lowland",
        standard="",
    )
    return text.replace(f"{farm_id}-F-01-tube", tube) if tube else text


@pytest.fixture(autouse=True)
def two_farms(tmp_path: Path) -> Iterator[None]:
    settings = get_settings()
    saved = settings.data_dir, settings.ledger_path, settings.public_farms
    store.close_all()
    settings.data_dir = str(tmp_path / "data")
    settings.ledger_path = str(tmp_path / "data" / "ledger.jsonl")
    settings.public_farms = DEMO
    live.register(A, contract_text(A), "tester")
    live.register(B, contract_text(B), "tester")
    get_ledger(settings.ledger_path).append("sim_run", {"task_id": "t1"})
    get_ledger(settings.ledger_path).append("ops_plan", {"farm_id": DEMO})
    settings.users = SecretStr(USERS)
    yield
    store.close_all()
    settings.data_dir, settings.ledger_path, settings.public_farms = saved


def add_proposal(farm_id: str) -> str:
    pid = f"prop_{farm_id}"
    row = {
        "proposal_id": pid,
        "farm_id": farm_id,
        "status": "proposed",
        "created_at": datetime.now(UTC).isoformat(),
        "patched_text": "secret contract text",
    }
    live._STORE.put("proposal", pid, row, f"agriquill:proposal/{pid}", pid, None)
    return pid


def denied(response, farm_id: str) -> bool:
    return response.status_code == 403 and farm_id in response.json()["detail"]


@pytest.mark.parametrize("legacy", [False, True])
def test_assigned_reporter_matches_binary_attachment_after_restart(legacy, monkeypatch):
    get_settings().users = SecretStr("Ann:code-a:farmer:farm_a;Ben:code-b:farmer:farm_a")
    account = client.get(f"{BASE}/auth/me", headers=ANN).json()
    headers = {**ANN, "X-AgriQuill-Assignment": f"{account['account']}@1"}
    url = f"{BASE}/telemetry/readings"
    reading = {
        "device_id": "farm_a-F-01-tube",
        "reporter": " aNN ",
        "submission_id": "entry-with-photo",
        "observed_at": datetime.now(UTC).isoformat(),
        "values": {"water_depth_cm": 7},
        "photo_pending": True,
    }
    with monkeypatch.context() as patch:
        if legacy:
            patch.setattr("agriquill.api.main._assigned_reporter", lambda req, _: req.reporter)
        first = client.post(url, headers=headers, json=reading)
    assert first.status_code == 200
    store.close_all()
    data = b"\xff\xd8\xff\x00"
    digest = "sha256:" + hashlib.sha256(data).hexdigest()
    binary = {
        **headers,
        "X-Submission": reading["submission_id"],
        "X-Device": reading["device_id"],
        "Content-Type": "application/octet-stream",
        "X-Digest": digest,
        "X-Photo-Size": str(len(data)),
        "X-Photo-Offset": "0",
    }
    other = client.get(f"{BASE}/auth/me", headers=BEN).json()
    other_headers = {**BEN, "X-AgriQuill-Assignment": f"{other['account']}@1"}
    assert other["account"] != account["account"]
    denied_upload = client.put(url + "/photo", headers={**binary, **other_headers}, content=data)
    assert denied_upload.status_code == 409
    assert "evidence" not in denied_upload.json()
    media = {
        "submission_id": reading["submission_id"],
        "device_id": reading["device_id"],
        "reporter": "Ben",
        "photo_base64": "/9j/AA==",
    }
    assert client.post(url + "/photo", headers=other_headers, json=media).status_code == 409
    latest = client.get(
        f"{BASE}/telemetry/latest",
        headers=headers,
        params={"device_id": reading["device_id"], "metric": "water_depth_cm"},
    )
    assert latest.status_code == 200
    recorded = latest.json()["reading"]
    assert recorded["source"] == "manual" and recorded["device_id"] == reading["device_id"]
    assert recorded["observed_at"] == first.json()["observed_at"]
    assert recorded["value"] == 7 and recorded["evidence"] is None
    attached = client.put(url + "/photo", headers=binary, content=data)
    assert attached.status_code == 200, attached.text
    assert attached.json()["evidence"] == digest
    media["reporter"] = "ann"
    assert client.post(url + "/photo", headers=headers, json=media).json() == attached.json()
    media["photo_base64"] = "/9j/AQ=="
    assert client.post(url + "/photo", headers=headers, json=media).status_code == 409
    assert first.json()["stored"][0]["reporter"] == (" aNN " if legacy else "Ann")
    replay = client.post(url, headers=headers, json={**reading, "reporter": "Ann"})
    assert replay.json()["event_id"] == first.json()["event_id"]
    assert len(telemetry.series(reading["device_id"], "water_depth_cm")) == 1
    assert client.post(url, headers=headers, json={**reading, "reporter": "Ben"}).status_code == 403


def test_it_assignment_revision_and_revocation_fence():
    settings = get_settings()
    settings.users = SecretStr(
        "Admin:admin-code:it,manager; Ann:code-a:farmer:farm_a; Ben:code-b:buyer"
    )
    directory = f"{BASE}/admin/assignments"
    for actor in (ANN, BEN, {}):
        assert client.get(directory, headers=actor).status_code in {401, 403}
    [account] = client.get(directory, headers=ADMIN).json()["accounts"]
    assert set(account) == {"account", "name", "farm_id", "revision", "eligible"}
    assert account["name"] == "Ann" and account["revision"] == 1
    url = directory + "/" + account["account"]

    def change(farm, revision, reason="reviewed", actor=ADMIN):
        return client.put(
            url,
            headers=actor,
            json={"expected_revision": revision, "farm_id": farm, "reason": reason},
        )

    assert change(B, 1, actor=BEN).status_code == 403
    assert change(B, 1, actor=ANN).status_code == 403
    assert change(B, 1, " ").status_code == 422
    assert change(DEMO, 1).status_code == 422
    assert change("missing", 1).status_code == 422
    assert change(None, 1).json()["revision"] == 2
    assert client.get(f"{BASE}/auth/me", headers=ANN).json()["workspace"] == "unassigned"
    assert change(B, 1).status_code == 409
    assert change(B, 2).json()["revision"] == 3
    store.close_all()
    assert client.get(f"{BASE}/auth/me", headers=ANN).json()["farms"] == [B]
    assert change(A, 3).json()["revision"] == 4

    def stamp(v):
        return {**ANN, "X-AgriQuill-Assignment": f"{account['account']}@{v}"}

    reading = {
        "device_id": "farm_a-F-01-tube",
        "reporter": "Ann",
        "submission_id": "field-1",
        "observed_at": datetime.now(UTC).isoformat(),
        "values": {"water_depth_cm": 7},
    }

    def submit(headers):
        return client.post(f"{BASE}/telemetry/readings", headers=headers, json=reading)

    for stale in (ANN, stamp(1), stamp(3)):
        assert submit(stale).status_code == 403
    assert not telemetry.series(reading["device_id"], "water_depth_cm")
    receipt = submit(stamp(4)).json()
    assert receipt["assignment_revision"] == 4
    assert submit(stamp(4)).json() == receipt
    history = client.get(url + "/history", headers=ADMIN).json()["changes"]
    assert all(change["account"] == account["account"] for change in history)
    assert [e["revision"] for e in history] == [4, 3, 2, 1]
    assert history[0]["actor"] == "code:Admin" and history[0]["reason"] == "reviewed"
    assert history[0]["previous"] == B and history[0]["farm"] == A
    settings.users = SecretStr("Admin:admin-code:it,manager")
    assert client.get(directory, headers=ADMIN).json()["accounts"] == []
    settings.users = SecretStr("Admin:admin-code:it,manager; Ann:code-a:farmer:farm_a")
    assert submit(stamp(1)).status_code == 403
    assert client.get(f"{BASE}/auth/me", headers=ANN).json()["account"] != account["account"]


def test_ambiguous_credentials_and_public_only_assignments_do_not_open_private_workspaces():
    settings = get_settings()
    for users in (
        "Ann:code-a:farmer:farm_a;ANN:code-b:farmer:farm_b",
        "Ann:code-a:farmer:farm_a;Ben:code-a:it",
    ):
        settings.users = SecretStr(users)
        assert client.get(f"{BASE}/auth/me", headers=ANN).status_code == 503
    settings.users = SecretStr("Ann:code-a:farmer:" + DEMO)
    assert client.get(f"{BASE}/auth/me", headers=ANN).json()["workspace"] == "unassigned"
    assert client.get(f"{BASE}/contracts/{DEMO}/capture", headers=ANN).status_code == 403


def test_private_workspaces_do_not_confer_market_or_anonymous_access(monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "environment", "production")
    monkeypatch.setattr(settings, "public_farms", "")
    monkeypatch.setattr(settings, "farm_market_enabled", True)
    settings.users = SecretStr("Admin:admin-code:it,manager;Ben:code-b:buyer")
    for path in ("contracts", "ledger", "jobs", "market/preorders", "telemetry/latest"):
        assert client.get(f"{BASE}/{path}").status_code == 401
    body = {
        "produce": "rice",
        "town": "Pathein",
        "qty_kg": 5000,
        "ready_on": "2027-02-15",
        "lat": 16.78,
        "lon": 94.73,
    }
    for path in ("listings", "preorders", "producers", "preorders/test/offers"):
        assert client.post(f"{BASE}/market/{path}", headers=ADMIN, json=body).status_code == 403
    assert client.get(f"{BASE}/market/offers/mine", headers=ADMIN).status_code == 403
    assert client.get(f"{BASE}/market/status", headers=ADMIN).status_code == 200
    from agriquill import market

    assert not market.listings() and not market.offers() and not market.preorders()


@pytest.mark.parametrize(
    ("path", "key", "purpose"),
    [
        ("contracts", "contracts", "farm directory"),
        ("ledger", "entries", "activity review"),
        ("sites", "sites", "site directory"),
        ("proposals", "proposals", "proposal review"),
    ],
)
def test_it_review_audit(monkeypatch, path, key, purpose):
    settings = get_settings()
    monkeypatch.setattr(settings, "environment", "production")
    settings.users = SecretStr("Admin:admin-code:it;Ann:code-a:crew;Ben:code-b:manager;Bao:b:buyer")
    pid = add_proposal(A)
    add_proposal(B)
    url = f"{BASE}/{path}"
    if path == "sites":
        site = {
            "type": "Feature",
            "properties": {"id": "mill", "precision_level": "fixture"},
            "geometry": {
                "type": "Polygon",
                "coordinates": [[[95, 16], [95.1, 16], [95, 16.1], [95, 16]]],
            },
        }
        sites.upload({"type": "FeatureCollection", "features": [site]}, "fixture")
    audit = Path(settings.data_dir) / "access-audit.jsonl"
    before = get_ledger(settings.ledger_path).entries()
    for headers in (ANN, BEN, {"X-AgriQuill-Write-Token": "b"}):
        assert client.get(url, headers=headers).status_code == 403
    assert not audit.exists()
    params = {"farm_id": A} if path == "proposals" else {}
    result = client.get(url, params=params, headers=ADMIN)
    assert result.status_code == 200
    rows = result.json()[key]
    if path == "contracts":
        assert {row["farm_id"] for row in rows} == {A, B, DEMO}
        for row in rows:
            assert set(row) == {
                "farm_id",
                "name",
                "location",
                "parcels",
                "area_ha",
                "herds",
                "osm",
                "valid",
                "seed",
                "scenario_access",
            }
    elif path == "sites":
        [mill] = rows
        assert mill["id"] == "mill"
        assert set(mill) == {
            "id",
            "name",
            "properties",
            "geometry",
            "centroid",
            "area_ha",
            "area_basis",
            "precision_level",
            "uploaded_by",
            "uploaded_at",
            "suppliers",
        }
    elif path == "ledger":
        assert rows == before
    elif path == "proposals":
        assert [row["proposal_id"] for row in rows] == [pid]
        assert set(rows[0]) == {"proposal_id", "farm_id", "status", "created_at"}
        assert "patched_text" not in result.text
        decision = {"decision": "approved", "decided_by": "Admin"}
        assert client.post(f"{url}/{pid}/decision", headers=ADMIN, json=decision).status_code == 403
    assert get_ledger(settings.ledger_path).entries() == before
    reopened = Ledger(audit)
    assert reopened.verify()
    [entry] = [e for e in reopened.entries() if e["kind"] == "it_review"]
    assert entry["payload"] == {
        "actor": "code:Admin",
        "purpose": purpose,
        "farm_id": params.get("farm_id"),
        "rows": len(rows),
    }
    settings.users = SecretStr("Admin:admin-code:crew")
    assert client.get(url, headers=ADMIN).status_code == 403
    settings.users = SecretStr("Admin:admin-code:it")
    with audit.open("ab") as stream:
        stream.write(b"partial")
    failed = client.get(url, headers=ADMIN)
    assert failed.status_code == 503
    assert failed.json()["detail"] == "IT review could not be recorded"
    assert key not in failed.json()


@pytest.mark.parametrize("path", ["ledger", "contracts", "sites"])
def test_private_review_rechecks_same_client_after_revocation(path, monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "environment", "production")
    users = "Admin:admin-code:it;Ben:code-b:farmer:farm_b"
    settings.users = SecretStr(users)
    url = f"{BASE}/{path}"
    first = client.get(url, headers=ADMIN)
    assert first.status_code == 200
    audit = Ledger(Path(settings.data_dir) / "access-audit.jsonl")
    [review] = audit.entries()
    settings.users = SecretStr(users.replace(":it;", ":crew;"))
    revoked = client.get(url, headers=ADMIN)
    assert revoked.status_code == 403
    me = client.get(f"{BASE}/auth/me", headers=BEN).json()
    assert me["farms"] == [B]
    fresh = {**BEN, "X-AgriQuill-Assignment": f"{me['account']}@{me['assignment_revision']}"}
    denied = client.get(url, headers=fresh)
    assert denied.status_code == 403
    assert A not in denied.text
    own = client.get(f"{BASE}/contracts/{B}/capture?include_crop=true", headers=fresh)
    assert own.status_code == 200 and own.json()["farm_id"] == B
    assert audit.entries() == [review] and audit.verify()
    for result in (first, revoked, denied, own):
        assert result.headers.get("cache-control") == "private, no-store"


def test_assigned_proposal_scope_and_decision_replay(monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "environment", "production")
    settings.users = SecretStr(
        "Admin:admin-code:it;Ann:code-a:farmer,manager:farm_a;Ben:code-b:farmer,manager:farm_b;"
        "Tin:tin-code:farmer,manager:farm_a;Aye:aye-code:farmer:farm_a;Bao:bao-code:buyer"
    )

    def signed(code):
        headers = {"X-AgriQuill-Write-Token": code}
        me = client.get(f"{BASE}/auth/me", headers=headers).json()
        if "assignment_revision" in me:
            headers["X-AgriQuill-Assignment"] = f"{me['account']}@{me['assignment_revision']}"
        return headers

    ann, ben, tin, aye, bao = map(signed, ("code-a", "code-b", "tin-code", "aye-code", "bao-code"))
    capture = f"{BASE}/contracts/{A}/capture"
    assert client.get(capture, headers=ADMIN).status_code == 403
    assert client.get(capture, headers=aye).json()["farm_id"] == A
    pid, other = seed_review(A, "Canal"), seed_review(B, "Private")
    patch_id = add_proposal(A)
    url = f"{BASE}/proposals"
    for actor, expected in ((ann, {pid, patch_id}), (aye, {pid, patch_id}), (ben, {other})):
        result = client.get(url, headers=actor)
        assert {p["proposal_id"] for p in result.json()["proposals"]} == expected
        assert "patched_text" not in result.text
    assert client.get(url, params={"farm_id": B}, headers=ann).status_code == 403
    assert client.get(url, headers=bao).status_code == 403
    path = f"{url}/{pid}/decision"

    def choose(actor, name, decision="approved"):
        return client.post(path, headers=actor, json={"decision": decision, "decided_by": name})

    ledger = get_ledger(settings.ledger_path)
    before = ledger.entries()
    for actor, name in (
        (ann, "Tin"),
        (ben, "Ben"),
        (ADMIN, "Admin"),
        (aye, "Aye"),
        (bao, "Bao"),
        (ANN, "Ann"),
    ):
        assert choose(actor, name).status_code == 403
    assert choose({}, "Ann").status_code == 401
    assert ledger.entries() == before and live.proposal(pid)["status"] == "proposed"
    saved = choose(ann, "Ann")
    assert saved.status_code == 200 and saved.json()["ledger_commit_hash"]
    assert choose(ann, "Ann").status_code == choose(tin, "Tin", "rejected").status_code == 409
    store.close_all()
    assert live.proposal(pid)["decided_by"] == "Ann" and live.proposal(pid)["status"] == "approved"
    assert live.proposal(other)["status"] == "proposed"
    assert len(ledger.entries()) == len(before) + 1
    assert ledger.entries()[-1]["kind"] == "proposal_decided"
    account = client.get(f"{BASE}/auth/me", headers=ann).json()["account"]
    moved = client.put(
        f"{BASE}/admin/assignments/{account}",
        headers=ADMIN,
        json={"farm_id": B, "expected_revision": 1, "reason": "fixture transfer"},
    )
    assert moved.status_code == 200
    assert client.get(url, headers=ann).status_code == 403
    assert choose(ann, "Ann").status_code == 403
    fresh = signed("code-a")
    [visible] = client.get(url, headers=fresh).json()["proposals"]
    assert visible["proposal_id"] == other
    assert choose(fresh, "Ann").status_code == 403
    assert live.proposal(other)["status"] == "proposed"
    assert live.proposal(pid)["decided_by"] == "Ann"


@pytest.mark.parametrize("cause", ["expired", "changed"])
def test_review_must_still_match_the_current_contract_and_window(cause):
    pid = seed_review(A, cause)
    proposal = live.proposal(pid)
    if cause == "expired":
        proposal["expires_at"] = "2000-01-01T00:00"
    else:
        proposal["contract_sha256"] = "stale"
    live._STORE.put("proposal", pid, proposal, f"agriquill:proposal/{pid}", pid, None)
    ledger = get_ledger(get_settings().ledger_path)
    before = ledger.entries()
    result = client.post(
        f"{BASE}/proposals/{pid}/decision",
        headers=ANN,
        json={"decision": "approved", "decided_by": "Ann"},
    )
    assert result.status_code == 409
    assert live.proposal(pid)["status"] == "proposed"
    assert ledger.entries() == before


def test_named_buyer_has_only_procurement_access(monkeypatch):
    settings = get_settings()
    settings.users = SecretStr("Ben:code-b:buyer")
    monkeypatch.setattr(settings, "farm_market_enabled", True)
    base = f"{BASE}/market"
    for resource in (
        "status",
        "producers/plan",
        "producers/mine",
        "plant-ideas",
        "preorders",
        "signals",
    ):
        assert client.get(f"{base}/{resource}", headers=BEN).status_code == 403
    assert (
        client.post(f"{base}/producers", headers=BEN, json={"on_behalf": True}).status_code == 403
    )
    assert client.get(f"{base}/preorders/mine", headers=BEN).json() == []
    order = {
        "produce": "rice",
        "town": "Hmawbi",
        "qty_kg": 500,
        "needed_by": "2027-02-01",
        "lat": 17.1,
        "lon": 96.05,
    }
    created = client.post(f"{base}/preorders", headers=BEN, json=order)
    assert created.status_code == 201
    [visible] = client.get(f"{base}/preorders/mine", headers=BEN).json()
    assert visible["id"] == created.json()["id"]
    assert visible["buyer_kind"] == "bulk"


def test_auth_me_lists_the_farms_of_the_code():
    assert client.get(f"{BASE}/auth/me", headers=ANN).json()["farms"] == [A]
    assert client.get(f"{BASE}/auth/me", headers=ADMIN).json()["farms"] is None


def test_field_workspace_is_assigned_by_server_and_public_demo_is_excluded():
    get_settings().users = SecretStr(
        "Admin:admin-code:it,manager; Ann:code-a:farmer:farm_a; Ben:code-b:buyer"
    )
    ann = client.get(f"{BASE}/auth/me", headers=ANN).json()
    assert ann["workspace"] == "farmer" and ann["farms"] == [A]
    assert client.get(f"{BASE}/auth/me", headers=ADMIN).json()["workspace"] == "it"
    assert client.get(f"{BASE}/auth/me", headers=BEN).json()["workspace"] == "buyer"
    assert client.get(f"{BASE}/contracts/{A}/monitoring", headers=ANN).status_code == 200
    for farm in (B, DEMO):
        assert client.get(f"{BASE}/contracts/{farm}/monitoring", headers=ANN).status_code == 403
    for actor in (ANN, BEN):
        for route in ("contracts", "regions", "fleet", "jobs", "ledger"):
            assert client.get(f"{BASE}/{route}", headers=actor).status_code == 403
    get_settings().users = SecretStr("Ann:code-a:farmer:*")
    assert client.get(f"{BASE}/auth/me", headers=ANN).json()["workspace"] == "unassigned"
    assert client.get(f"{BASE}/contracts/{A}/monitoring", headers=ANN).status_code == 403


def test_a_farmer_reads_the_flood_outlook_of_their_own_farm_only(monkeypatch):
    get_settings().users = SecretStr("Ann:code-a:farmer:farm_a; Ben:code-b:buyer")
    monkeypatch.setattr("agriquill.live.risk", lambda farm: {"farm_id": farm, "level": "watch"})
    own = client.get(f"{BASE}/contracts/{A}/risk", headers=ANN)
    assert own.status_code == 200 and own.json()["level"] == "watch"
    for farm in (B, DEMO):
        assert client.get(f"{BASE}/contracts/{farm}/risk", headers=ANN).status_code == 403
    assert client.get(f"{BASE}/contracts/{A}/risk", headers=BEN).status_code == 403
    assert client.get(f"{BASE}/rivers/myanmar", headers=ANN).status_code == 403


def test_capture_does_not_depend_on_weather_or_allow_cross_farm_access():
    get_settings().users = SecretStr("Ann:code-a:farmer:farm_a; Ben:code-b:buyer")
    url = f"{BASE}/contracts/{A}/capture"
    assert client.get(url, headers=ANN).json() == {
        "farm_id": A,
        "name": "Test farm",
        "plots": [{"id": "F-01", "device_id": "farm_a-F-01-tube"}],
    }
    crop = client.get(url + "?include_crop=true", headers=ANN)
    assert crop.json()["plots"] == [
        {"id": "F-01", "device_id": "farm_a-F-01-tube", "crop_id": "rice_lowland"}
    ]
    assert client.get(url + "?include_crop=true", headers=BEN).status_code == 403
    assert (
        client.get(f"{BASE}/contracts/{B}/capture?include_crop=true", headers=ANN).status_code
        == 403
    )
    assert client.get(url, headers=BEN).status_code == 403
    assert client.get(f"{BASE}/contracts/{B}/capture", headers=ANN).status_code == 403
    assert client.get(f"{BASE}/contracts/{A}/summary", headers=ANN).status_code == 403
    get_settings().users = SecretStr("Ann:code-a:farmer:farm_b")
    assert client.get(url, headers=ANN).status_code == 403
    get_settings().users = SecretStr("Ann:code-a:farmer:farm_a,farm_b")
    assert client.get(url, headers=ANN).status_code == 403
    get_settings().users = SecretStr("Ben:code-b:buyer")
    assert client.get(url, headers=ANN).status_code == 401


def test_star_or_missing_farm_list_means_every_farm():
    get_settings().users = SecretStr(USERS.replace(":farm_b", ":*"))
    assert client.get(f"{BASE}/auth/me", headers=BEN).json()["farms"] is None
    assert client.get(f"{BASE}/contracts/{A}", headers=BEN).status_code == 200


def test_reads_of_another_farm_are_refused():
    for path in (f"contracts/{B}", f"contracts/{B}/monitoring", f"contracts/{B}/summary"):
        assert denied(client.get(f"{BASE}/{path}", headers=ANN), B), path
    assert denied(client.get(f"{BASE}/contracts/{B}/check", headers=ANN), B)
    assert denied(client.post(f"{BASE}/contracts/{B}/plan", headers=ANN), B)
    assert denied(client.get(f"{BASE}/proposals", params={"farm_id": B}, headers=ANN), B)
    assert client.get(f"{BASE}/contracts/{A}", headers=ANN).status_code == 200
    assert client.get(f"{BASE}/contracts/{B}").status_code == 401


def test_writes_to_another_farm_are_refused():
    put = {"text": contract_text(B), "registered_by": "Ann"}
    assert denied(client.put(f"{BASE}/contracts/{B}", json=put, headers=ANN), B)
    fresh = {"text": contract_text("farm_new"), "registered_by": "Ann"}
    assert denied(client.put(f"{BASE}/contracts/farm_new", json=fresh, headers=ANN), "farm_new")
    herd = {"id": "FISH-1", "kind": "fish", "count": 10, "added_by": "Ann"}
    assert denied(client.post(f"{BASE}/contracts/{B}/herds", json=herd, headers=ANN), B)
    assert denied(client.post(f"{BASE}/contracts/{B}/watch", headers=ANN), B)
    pid = add_proposal(B)
    decision = {"decision": "approved", "decided_by": "Ann"}
    r = client.post(f"{BASE}/proposals/{pid}/decision", json=decision, headers=ANN)
    assert denied(r, B)
    actuate = {"target": "drone", "wind_speed_ms": 1.0, "farm_id": B}
    assert denied(client.post(f"{BASE}/actuation/approve", json=actuate, headers=ANN), B)
    site = {
        "osm": "way/42",
        "name": "New site",
        "lat": 16.7,
        "lon": 95.6,
        "area_ha": 1.0,
        "country_iso2": "MM",
        "created_by": "Ann",
    }
    r = client.post(f"{BASE}/contracts/from-site", json=site, headers=ANN)
    assert denied(r, live.site_farm_id("way/42"))
    assert live.load(live.site_farm_id("way/42")) is None


def test_public_demo_farm_is_read_only_for_scoped_codes():
    assert client.get(f"{BASE}/contracts/{DEMO}", headers=ANN).status_code == 200
    put = {"text": live.load(DEMO)[0], "registered_by": "Ann"}
    assert denied(client.put(f"{BASE}/contracts/{DEMO}", json=put, headers=ANN), DEMO)


def test_lists_only_show_visible_farms():
    add_proposal(A)
    add_proposal(B)
    farms = {c["farm_id"] for c in client.get(f"{BASE}/contracts", headers=ANN).json()["contracts"]}
    assert farms == {A, DEMO}
    listing = client.get(f"{BASE}/contracts", headers=ANN).json()["contracts"]
    assert {r["farm_id"] for r in listing if r["scenario_access"]} == {A}
    rows = client.get(f"{BASE}/proposals", headers=ANN).json()["proposals"]
    assert {r["farm_id"] for r in rows} == {A}
    everyone = client.get(f"{BASE}/contracts", headers=ADMIN).json()["contracts"]
    assert {A, B, DEMO} <= {c["farm_id"] for c in everyone}


def test_private_ledger_is_not_probed_before_sign_in(monkeypatch):
    monkeypatch.setattr(get_settings(), "public_farms", "")
    response = client.get(f"{BASE}/ledger")
    assert response.status_code == 401
    assert "head" not in response.json() and "entries" not in response.json()


def test_ledger_is_filtered_but_verified_over_the_whole_chain():
    chain = get_ledger(get_settings().ledger_path)
    full = client.get(f"{BASE}/ledger", headers=ADMIN).json()
    assert len(full["entries"]) == len(chain.entries())
    ann = client.get(f"{BASE}/ledger", headers=ANN).json()
    assert {e["payload"]["farm_id"] for e in ann["entries"]} == {A, DEMO}
    anonymous = client.get(f"{BASE}/ledger").json()
    assert {e["payload"].get("farm_id") for e in anonymous["entries"]} == {DEMO}
    assert anonymous["valid"] is True and anonymous["head"] == chain.head_hash()


def test_telemetry_is_scoped_by_the_farm_that_declares_the_sensor():
    stamp = (datetime.now(UTC) - timedelta(minutes=5)).isoformat(timespec="seconds")
    tube = f"{B}-F-01-tube"
    telemetry.ingest(tube, stamp, {"water_depth_cm": -4.0}, "manual", "Ben")
    telemetry.ingest("ws-01", stamp, {"wind_ms": 2.0}, "lorawan:ttn")
    query = {"device_id": tube, "metric": "water_depth_cm"}
    assert client.get(f"{BASE}/telemetry/latest", params=query, headers=ANN).status_code == 403
    assert client.get(f"{BASE}/telemetry/latest", params=query).status_code == 401
    found = client.get(f"{BASE}/telemetry/latest", params=query, headers=BEN).json()
    assert found["reading"]["value"] == -4.0
    demo = {"device_id": "ws-01", "metric": "wind_ms"}
    assert client.get(f"{BASE}/telemetry/latest", params=demo).status_code == 200
    reading = {"device_id": tube, "observed_at": stamp, "values": {"water_depth_cm": 1.0}}
    r = client.post(f"{BASE}/telemetry/readings", json={**reading, "reporter": "Ann"}, headers=ANN)
    assert r.status_code == 403


def test_job_status_drops_other_farms():
    run = {
        "run_id": "job_farm_access",
        "job": jobs.WATCH_JOB,
        "status": "COMPLETED",
        "result": {f: {"status": "OK", "proposals": 0} for f in (A, B, DEMO)},
    }
    jobs._RUNS[run["run_id"]] = run
    try:
        out = client.get(f"{BASE}/jobs/status/job_farm_access", headers=ANN).json()
        assert set(out["result"]) == {A, DEMO}
        assert set(client.get(f"{BASE}/jobs/status/job_farm_access").json()["result"]) == {DEMO}
    finally:
        jobs._RUNS.pop(run["run_id"])


def test_contract_cannot_claim_another_farms_sensor():
    stolen = contract_text("farm_c", tube=f"{B}-F-01-tube")
    r = client.put(
        f"{BASE}/contracts/farm_c", json={"text": stolen, "registered_by": "Admin"}, headers=ADMIN
    )
    assert r.status_code == 422
    assert any(d["code"] == "AGRI-E031" for d in r.json()["detail"])
    assert live.load("farm_c") is None
    assert live.register(B, contract_text(B), "tester")["farm_id"] == B


def test_anonymous_ledger_writes_need_a_code():
    sim = {"parcel_id": "P1", "simulation_days": 30}
    assert client.post(f"{BASE}/sim/run", json=sim).status_code == 401
    assert client.post(f"{BASE}/sim/run", json=sim, headers=ANN).status_code == 202


def test_open_mode_keeps_everything_open():
    get_settings().users = None
    farms = {c["farm_id"] for c in client.get(f"{BASE}/contracts").json()["contracts"]}
    assert {A, B, DEMO} <= farms
    assert client.get(f"{BASE}/contracts/{B}").status_code == 200
    chain = get_ledger(get_settings().ledger_path)
    assert len(client.get(f"{BASE}/ledger").json()["entries"]) == len(chain.entries())
    me = client.get(f"{BASE}/auth/me").json()
    assert me["farms"] is None and me["sign_in_required"] is False


def test_every_it_request_is_audited_before_it_runs(monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "environment", "production")
    settings.users = SecretStr("Admin:admin-code:it;Ann:code-a:farmer:farm_a;Cat:cat:crew,manager")
    audit = Path(settings.data_dir) / "access-audit.jsonl"
    for path in ("health", "auth/me", "market/enabled"):
        assert client.get(f"{BASE}/{path}", headers=ADMIN).status_code == 200
    ann = client.get(f"{BASE}/auth/me", headers=ANN).json()
    headers = {**ANN, "X-AgriQuill-Assignment": f"{ann['account']}@{ann['assignment_revision']}"}
    assert client.get(f"{BASE}/contracts/{A}/capture", headers=headers).status_code == 200
    cat = {"X-AgriQuill-Write-Token": "cat"}
    assert client.get(f"{BASE}/contracts/{A}", headers=cat).status_code == 200
    assert not audit.exists()

    tube = {"device_id": f"{A}-F-01-tube", "metric": "water_depth_cm"}
    assert client.get(f"{BASE}/contracts/{A}", headers=ADMIN).status_code == 200
    assert client.get(f"{BASE}/telemetry/latest", params=tube, headers=ADMIN).status_code == 200
    note = {"text": "x", "written_by": "Admin"}
    assert client.post(f"{BASE}/farms/{A}/vault/notes", headers=ADMIN, json=note).status_code == 403
    reopened = Ledger(audit)
    assert reopened.verify()
    assert [(e["kind"], e["payload"]) for e in reopened.entries()] == [
        (
            "it_access",
            {"actor": "code:Admin", "purpose": purpose, "farm_id": A, "device_id": device},
        )
        for purpose, device in (
            ("GET /contracts/{farm_id}", None),
            ("GET /telemetry/latest", tube["device_id"]),
            ("POST /farms/{farm_id}/vault/notes", None),
        )
    ]
    with audit.open("ab") as stream:
        stream.write(b"partial")
    failed = client.get(f"{BASE}/contracts/{A}", headers=ADMIN)
    assert failed.status_code == 503
    assert failed.json()["detail"] == "IT review could not be recorded"


def test_simulation_result_is_only_returned_to_the_account_that_ran_it():
    get_settings().users = SecretStr("Admin:admin-code:it;Lee:lee:it")
    run = client.post(
        f"{BASE}/sim/run", headers=ADMIN, json={"parcel_id": "P1", "simulation_days": 30}
    )
    url = run.json()["check_status_url"]
    own = client.get(url, headers=ADMIN)
    assert own.status_code == 200
    assert set(own.json()) == {"task_id", "status", "result", "elapsed_ms", "design_target_ms"}
    assert client.get(url, headers={"X-AgriQuill-Write-Token": "lee"}).status_code == 404
