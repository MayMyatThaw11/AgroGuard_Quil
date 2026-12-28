import subprocess
import sys
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr

from agriquill import store, telemetry
from agriquill.api.main import create_app
from agriquill.config import get_settings
from agriquill.ledger import get_ledger

client = TestClient(create_app())
NOW = (datetime.now(UTC) - timedelta(minutes=1)).isoformat(timespec="seconds")
TTN = {
    "end_device_ids": {
        "device_id": "PD-02-tube",
        "application_ids": {"application_id": "delta-coop"},
        "dev_eui": "70B3D57ED0000001",
    },
    "received_at": NOW,
    "uplink_message": {
        "f_cnt": 42,
        "frm_payload": "AAA=",
        "decoded_payload": {"water_depth_cm": -9.0, "battery_v": 3.6},
        "received_at": NOW,
    },
}
CHIRPSTACK = {
    "deduplicationId": "3ac7e3c4-4401-4b8d-9386-a5c902f9202d",
    "time": NOW,
    "deviceInfo": {"devEui": "0101010101010101", "deviceName": "ws-01", "tenantName": "coop"},
    "fPort": 1,
    "data": "qg==",
    "object": {"wind_speed": 4.2, "temperature": 31.5, "humidity": 70},
}


@pytest.fixture(autouse=True)
def isolated(tmp_path: Path) -> Iterator[None]:
    settings = get_settings()
    saved = settings.data_dir, settings.ledger_path, settings.telemetry_webhook_token
    store.close_all()
    settings.data_dir = str(tmp_path / "data")
    settings.ledger_path = str(tmp_path / "data" / "ledger.jsonl")
    settings.telemetry_webhook_token = SecretStr("field-secret")
    yield
    store.close_all()
    settings.data_dir, settings.ledger_path, settings.telemetry_webhook_token = saved


def post(path, body, token="field-secret"):
    headers = {"X-AgriQuill-Token": token} if token else {}
    return client.post(f"/api/v1/agriquill{path}", json=body, headers=headers)


def test_ttn_uplink_is_stored_and_ledgered():
    r = post("/telemetry/ttn", TTN)
    assert r.status_code == 200
    out = r.json()
    assert [s["metric"] for s in out["stored"]] == ["water_depth_cm", "battery_v"]
    assert out["rejected"] == []
    assert telemetry.latest("PD-02-tube", "water_depth_cm")["value"] == -9.0
    entries = get_ledger(get_settings().ledger_path).entries()
    assert entries[-1]["kind"] == "telemetry_ingested"


def test_chirpstack_uplink_maps_aliases():
    out = post("/telemetry/chirpstack?event=up", CHIRPSTACK).json()
    assert {s["metric"] for s in out["stored"]} == {"wind_ms", "temperature_c", "humidity_pct"}
    assert post("/telemetry/chirpstack?event=join", CHIRPSTACK).json() == {"ignored": "join"}


def test_token_missing_wrong_and_unset():
    assert post("/telemetry/ttn", TTN, token=None).status_code == 401
    assert post("/telemetry/ttn", TTN, token="nope").status_code == 401
    get_settings().telemetry_webhook_token = None
    assert post("/telemetry/ttn", TTN).status_code == 503


def test_out_of_range_and_bad_timestamps_rejected():
    out = telemetry.ingest("x", NOW, {"water_depth_cm": 80.0, "wind_ms": True}, "test")
    assert out["stored"] == [] and len(out["rejected"]) == 2
    with pytest.raises(telemetry.TelemetryError):
        telemetry.ingest("x", "2026-10-14T10:00:00", {"wind_ms": 2.0}, "test")
    future = (datetime.now(UTC) + timedelta(hours=1)).isoformat()
    with pytest.raises(telemetry.TelemetryError):
        telemetry.ingest("x", future, {"wind_ms": 2.0}, "test")


def test_radio_receipts_preserve_distinct_frames_and_refuse_changed_replay():
    first = post("/telemetry/ttn", TTN).json()
    second = {**TTN, "uplink_message": {**TTN["uplink_message"], "f_cnt": 43}}
    other = post("/telemetry/ttn", second).json()
    assert first["event_id"] != other["event_id"]
    assert first["source"] == "lorawan:ttn" and first["accepted_at"]
    assert post("/telemetry/ttn", second).json()["duplicate"]
    changed = {
        **second,
        "uplink_message": {**second["uplink_message"], "decoded_payload": {"water_depth_cm": -10}},
    }
    assert post("/telemetry/ttn", changed).status_code == 409
    assert len(telemetry.series("PD-02-tube", "water_depth_cm")) == 2
    assert len(get_ledger(get_settings().ledger_path).entries()) == 2


def test_aborted_receipt_rolls_back_observations_and_job():
    conn, _ = telemetry._conn()
    conn.execute(
        "CREATE TRIGGER stop BEFORE INSERT ON audit_work "
        "BEGIN SELECT RAISE(ABORT,'interrupted ingest'); END"
    )
    import sqlite3

    with pytest.raises(sqlite3.IntegrityError, match="interrupted ingest"):
        telemetry.ingest("PD-02-tube", NOW, {"water_depth_cm": 3}, "manual", event="broken")
    store.close_all()
    conn, _ = telemetry._conn()
    assert conn.execute("SELECT count(*) FROM field_receipts").fetchone()[0] == 0
    assert not telemetry.series("PD-02-tube", "water_depth_cm")
    assert not get_ledger(get_settings().ledger_path).entries()


@pytest.mark.parametrize("after_append", [False, True])
def test_replace_exited_worker_at_ledger_boundary(after_append, monkeypatch):
    settings = get_settings()
    with monkeypatch.context() as patch:
        patch.setattr(telemetry, "_run_audit", lambda event: None)
        receipt = telemetry.ingest("PD-02-tube", NOW, {"water_depth_cm": 3}, "manual", event="one")
    store.close_all()
    script = """
import os, sys
from agriquill import telemetry
from agriquill.config import get_settings
from agriquill.ledger import get_ledger
settings = get_settings()
settings.data_dir, settings.ledger_path, after = sys.argv[1:]
ledger = get_ledger(settings.ledger_path)
original = ledger.append
def interrupt(*args, **kwargs):
    if after == "True":
        original(*args, **kwargs)
    os._exit(71)
ledger.append = interrupt
telemetry._run_audit("one", 100)
"""
    worker = subprocess.run(
        [sys.executable, "-c", script, settings.data_dir, settings.ledger_path, str(after_append)],
        timeout=60,
        check=False,
    )
    assert worker.returncode == 71
    conn, _ = telemetry._conn()
    job = conn.execute("SELECT * FROM audit_work").fetchone()
    assert job["attempts"] == 1 and job["expires"] == 160 and job["claim"]
    ledger = get_ledger(settings.ledger_path)
    assert len(ledger.entries()) == int(after_append)
    assert not telemetry._claim("one", 159)
    assert telemetry.recover_audits(160) == 0
    assert not conn.execute("SELECT 1 FROM audit_work").fetchone()
    assert conn.execute("SELECT audited FROM field_receipts").fetchone()[0] == 1
    assert (
        telemetry.ingest("PD-02-tube", NOW, {"water_depth_cm": 3}, "manual", event="one") == receipt
    )
    [entry] = ledger.entries()
    assert entry["payload"]["event"] == "one" and ledger.verify()
    assert len(telemetry.series("PD-02-tube", "water_depth_cm")) == 1


def test_audit_claim_expiry_and_terminal_review(monkeypatch):
    with monkeypatch.context() as patch:
        patch.setattr(telemetry, "_run_audit", lambda event: None)
        for event in ("one", "two"):
            telemetry.ingest("PD-02-tube", NOW, {"water_depth_cm": 3}, "manual", event=event)
    assert telemetry._claim("one", 100)
    store.close_all()
    assert not telemetry._claim("one", 159)
    telemetry._run_audit("one", 161)
    ledger = get_ledger(get_settings().ledger_path)
    assert len(ledger.entries()) == 1

    def failed(*args, **kwargs):
        raise OSError("offline")

    monkeypatch.setattr(ledger, "append", failed)
    assert telemetry.recover_audits(200) == 1
    assert telemetry.recover_audits(201) == 0
    for now in (202, 206, 214, 230):
        assert telemetry.recover_audits(now) == 1
    assert telemetry.recover_audits(1000) == 0
    conn, _ = telemetry._conn()
    job = conn.execute("SELECT * FROM audit_work").fetchone()
    assert job["event"] == "two" and job["attempts"] == 5 and job["review"] == "OSError"
    assert len(ledger.entries()) == 1


def test_photo_restart_and_lost_final_reply():
    telemetry.ingest(
        "PD-02-tube",
        NOW,
        {"water_depth_cm": 3},
        "manual",
        event="image",
        submission_id="entry",
        photo_pending=True,
    )
    data = b"\xff\xd8\xff" + bytes(telemetry.CHUNK_BYTES)
    digest = store.sha256(data)

    def upload(offset, payload):
        return telemetry.upload_photo("image", digest, len(data), offset, payload)

    assert upload(0, data[:10])["next_offset"] == 10
    store.close_all()
    assert upload(0, data[:10])["next_offset"] == 10
    with pytest.raises(telemetry.ReceiptConflict):
        upload(0, b"wrong")
    with pytest.raises(telemetry.TelemetryError, match="digest"):
        upload(10, data[10:-1] + b"!")
    done = upload(10, data[10:])
    store.close_all()
    assert upload(0, data[:10]) == done
    assert done["evidence"] == digest
    assert len(get_ledger(get_settings().ledger_path).entries()) == 2


def test_duplicate_uplink_is_idempotent():
    post("/telemetry/ttn", TTN)
    again = post("/telemetry/ttn", TTN).json()
    assert again["stored"] == []
    assert len(telemetry.series("PD-02-tube", "water_depth_cm")) == 1


def test_uplink_without_decoder_is_422():
    body = {**TTN, "uplink_message": {"frm_payload": "AAA="}}
    assert post("/telemetry/ttn", body).status_code == 422


def test_manual_reading_needs_a_reporter():
    body = {"device_id": "PD-02-tube", "observed_at": NOW, "values": {"water_depth_cm": -12}}
    assert client.post("/api/v1/agriquill/telemetry/readings", json=body).status_code == 422
    r = client.post("/api/v1/agriquill/telemetry/readings", json={**body, "reporter": "Daw Hla"})
    assert r.status_code == 200 and r.json()["stored"][0]["source"] == "manual"
    latest = client.get(
        "/api/v1/agriquill/telemetry/latest",
        params={"device_id": "PD-02-tube", "metric": "water_depth_cm"},
    ).json()
    assert latest["reading"]["reporter"] == "Daw Hla"


def test_manual_receipt_replays_and_rejects_changed_values():
    url = "/api/v1/agriquill/telemetry/readings"
    body = {
        "submission_id": "obs_1",
        "device_id": "PD-02-tube",
        "observed_at": NOW,
        "reporter": "Daw Hla",
        "values": {"water_depth_cm": 2, "wind_ms": 61},
    }
    first = client.post(url, json=body).json()
    assert first["submission_id"] == "obs_1"
    assert first["rejected"][0]["field"] == "wind_ms"
    assert first["stored"][0]["value"] == 2
    assert client.post(url, json=body).json() == first
    changed = {**body, "values": {"water_depth_cm": 3}}
    assert client.post(url, json=changed).status_code == 409
    assert client.post(url, json={**changed, "submission_id": "obs_2"}).status_code == 200
    post("/telemetry/ttn", TTN)
    readings = telemetry.series("PD-02-tube", "water_depth_cm")
    assert sorted(r["value"] for r in readings) == [-9, 2, 3]
    assert len(get_ledger(get_settings().ledger_path).entries()) == 3


def test_recover_committed_observation_after_lost_audit_confirmation(monkeypatch):
    ledger = get_ledger(get_settings().ledger_path)
    append = ledger.append

    def interrupted(*args, **kwargs):
        append(*args, **kwargs)
        raise OSError("interrupted after append")

    with monkeypatch.context() as patch, pytest.raises(OSError):
        patch.setattr(ledger, "append", interrupted)
        telemetry.ingest(
            "PD-02-tube",
            NOW,
            {"water_depth_cm": 2},
            "manual",
            "Ann",
            event="event-a",
            submission_id="reading-a",
        )
    store.close_all()
    telemetry.recover_audits()
    telemetry.recover_audits()
    assert len(ledger.entries()) == 1
    assert len(telemetry.series("PD-02-tube", "water_depth_cm")) == 1
    assert ledger.verify()


def test_photo_receipt_is_separate_and_retry_safe():
    url = "/api/v1/agriquill/telemetry/readings"
    body = {
        "submission_id": "obs_photo",
        "device_id": "PD-02-tube",
        "observed_at": NOW,
        "reporter": "Daw Hla",
        "values": {"water_depth_cm": 2},
        "photo_pending": True,
    }
    media = {k: body[k] for k in ("submission_id", "device_id", "reporter")}
    media["photo_base64"] = "/9j/AA=="
    assert client.post(url + "/photo", json=media).status_code == 409
    receipt = client.post(url, json=body).json()
    assert receipt["photo_pending"] is True
    attached = client.post(url + "/photo", json=media).json()
    assert attached["evidence"] == telemetry.latest("PD-02-tube", "water_depth_cm")["evidence"]
    assert client.post(url + "/photo", json=media).json() == attached
    entries = get_ledger(get_settings().ledger_path).entries()
    assert [e["kind"] for e in entries] == ["telemetry_ingested", "telemetry_photo_attached"]
    assert entries[1]["payload"]["readings"][0]["sha256"] == attached["stored"][0]["sha256"]
    changed = {**media, "photo_base64": "/9j/AQ=="}
    assert client.post(url + "/photo", json=changed).status_code == 409
    assert len(telemetry.series("PD-02-tube", "water_depth_cm")) == 1


# test_agroguard_bridge_records_temperature_and_humidity was removed here
# during the unified-workspace reconciliation (2026-10-16): it exercised a
# direct in-process import from AgroGuard's `app` package
# (`app.services.observation._bridge_to_agriquill`), which only worked when
# both apps shared one Python process. With AgroGuard and AgriQill as two
# separate processes, that bridge is disabled and documented instead (see
# backend/agroguard/app/services/observation.py) rather than wired up —
# see docs/RECONCILIATION.md for the reasoning.
