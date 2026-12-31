import csv
import hashlib
import html
import io
import json
import re
from collections.abc import Iterator
from datetime import date
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr

from agriquill import certificates, cropvalue, evidence_pack, fumigation, live, lots, store
from agriquill.api.main import create_app
from agriquill.config import get_settings
from agriquill.onboard import _INPUTS

client = TestClient(create_app())
ANN = {"X-AgriQuill-Write-Token": "code-a"}
CONTRACT = """farm farm_e {
    name: "Pack farm"
    country: MM
    standard: EU_2018_848
}

parcel p1 {
    area: 1 ha
    crop: "Paw San Hmwe"
    sell_as: organic
    planted: "2026-06-15"
    conversion_start: "2024-01-01"
}
"""


@pytest.fixture(autouse=True)
def farm(tmp_path: Path, monkeypatch) -> Iterator[None]:
    settings = get_settings()
    saved = settings.data_dir, settings.ledger_path
    store.close_all()
    settings.data_dir = str(tmp_path / "data")
    settings.ledger_path = str(tmp_path / "data" / "ledger.jsonl")
    settings.users = SecretStr("Ann:code-a:crew,manager:farm_e")
    monkeypatch.setattr(cropvalue, "_yield", lambda iso3, item: {"t_ha": None, "reason": "test"})
    live.register("farm_e", CONTRACT, "Ann")
    for applied, product in (
        ("2026-07-01T08:00:00+06:30", "Compost tea"),
        ("2026-07-20T08:00:00+06:30", "Roundup <script>alert(1)</script> glyphosate"),
    ):
        row = {
            "farm_id": "farm_e",
            "field": "p1",
            "applied_at": applied,
            "product": product,
            "kind": "spray",
        }
        _INPUTS.put("input", f"farm_e|p1|{applied}", row, "test", "sha256:x", None)
    certificates.add(
        "farm_e",
        {
            "kind": "organic",
            "number": "OC-1",
            "issuer": "Cert",
            "country": "MM",
            "issued": "2026-01-01",
            "expires": "2027-01-01",
        },
        "Ann",
    )
    fumigation.record(
        "farm_e",
        {
            "store": "W1",
            "parcels": ["p1"],
            "product": "Phostoxin",
            "active_ingredient": "aluminium phosphide",
            "method": "synthetic_chemical",
            "applied_at": "2026-10-01",
        },
        "Ann",
    )
    lots.record(
        "farm_e",
        {
            "id": "L1",
            "parcels": ["p1"],
            "harvested_on": "2026-10-10",
            "mass_kg": 3000.0,
            "certifier": "Cert",
        },
        "Ann",
    )
    yield
    store.close_all()
    settings.data_dir, settings.ledger_path = saved


def test_a_certifier_can_check_one_plot_season_from_the_pack_alone():
    pack = evidence_pack.build("farm_e", "p1", date(2026, 6, 1), date(2026, 12, 31))
    assert pack["conversion"]["qualifies"] is True
    banned = [i for i in pack["inputs"] if i["banned_item"]]
    assert [i["banned_item"] for i in banned] == ["glyphosate"]
    assert banned[0]["clause"].startswith("Reg (EU) 2018/848")
    assert pack["certificates"][0]["number"] == "OC-1"
    assert pack["fumigations"][0]["blocks_organic"] == ["p1"]
    assert pack["lots"][0]["certifier"] == "Cert"
    receipt = pack.pop("receipt")
    digest = hashlib.sha256(
        json.dumps(pack, sort_keys=True, default=str).encode("utf-8")
    ).hexdigest()
    assert receipt["pack_sha256"] == f"sha256:{digest}"
    assert receipt["ledger_intact"] is True and receipt["banned_inputs"] == 1


def test_the_season_window_keeps_other_seasons_out():
    pack = evidence_pack.build("farm_e", "p1", date(2026, 7, 10), date(2026, 7, 31))
    assert [i["product"].split()[0] for i in pack["inputs"]] == ["Roundup"]


def test_html_escapes_what_farmers_typed_and_csv_has_a_row_per_field():
    pack = evidence_pack.build("farm_e", "p1")
    page = evidence_pack.to_html(pack)
    assert "<script>" not in page and "&lt;script&gt;" in page
    lines = evidence_pack.to_csv(pack).splitlines()
    assert lines[0] == "section,field,value" and any(
        line.startswith("plot,parcel,p1") for line in lines
    )


def test_api_serves_the_pack_as_csv_and_refuses_an_unknown_plot():
    url = "/api/v1/agriquill/contracts/farm_e/evidence-pack"
    r = client.get(url, params={"parcel": "p1", "format": "csv"}, headers=ANN)
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/csv")
    assert client.get(url, params={"parcel": "nope"}, headers=ANN).status_code == 404


def test_pack_states_scope_and_coverage_the_same_in_every_format():
    lots.record(
        "farm_e",
        {
            "id": "OLD",
            "parcels": ["p1"],
            "harvested_on": "2025-10-10",
            "mass_kg": 10.0,
            "certifier": None,
        },
        "Ann",
    )
    lots.void("farm_e", "L1", "typed twice", "Ann")
    pack = evidence_pack.build("farm_e", "p1", date(2026, 6, 1), date(2026, 12, 31))
    assert [x["id"] for x in pack["lots"]] == ["L1"]
    assert pack["scope"]["parcel"] == "p1" and pack["scope"]["cutoff"]
    assert pack["coverage"]["complete"] is True
    assert pack["coverage"]["sections"]["lots"] == {
        "status": "complete",
        "rows": 1,
        "voided": 1,
        "source": "records read for this pack",
        "reason": None,
    }
    for text in (evidence_pack.to_csv(pack), evidence_pack.to_html(pack)):
        assert "typed twice" in text and "complete" in text
        assert "not a verified shipment" in text.lower()


def test_one_failed_section_marks_every_format_incomplete(monkeypatch):
    def broken(*_args, **_kwargs):
        raise OSError("page two did not load")

    monkeypatch.setattr(evidence_pack.fumigation, "history", broken)
    pack = evidence_pack.build("farm_e", "p1")
    assert pack["fumigations"] == [] and pack["coverage"]["complete"] is False
    assert pack["coverage"]["sections"]["fumigations"]["status"] == "failed"
    assert "INCOMPLETE" in evidence_pack.to_csv(pack).splitlines()[1]
    assert "INCOMPLETE" in evidence_pack.to_html(pack)


def test_example_history_is_labelled_and_never_a_verified_shipment(monkeypatch):
    monkeypatch.setattr(evidence_pack, "is_example", lambda spec, farm_id: True)
    pack = evidence_pack.build("farm_e", "p1")
    assert pack["shipment"] == {
        "verified": False,
        "example": True,
        "statement": "EXAMPLE DATA. This is not a verified shipment.",
    }
    assert "EXAMPLE DATA" in evidence_pack.to_csv(pack).splitlines()[1]
    assert "EXAMPLE DATA" in evidence_pack.to_html(pack)


SECTIONS = ("inputs", "certificates", "fumigations", "lots", "harvests", "gate_history")


def test_csv_and_html_carry_the_same_rows_as_the_pack_on_screen():
    lots.void("farm_e", "L1", "typed twice", "Ann")
    pack = evidence_pack.build("farm_e", "p1", date(2026, 6, 1), date(2026, 12, 31))
    table = [tuple(r) for r in csv.reader(io.StringIO(evidence_pack.to_csv(pack)))][2:]
    page = evidence_pack.to_html(pack)
    cells = [
        tuple(html.unescape(c) for c in re.findall(r"<td>(.*?)</td>", row, re.S))
        for row in re.findall(r"<tr>(<td>.*?)</tr>", page, re.S)
    ]
    assert table == cells
    for name in SECTIONS:
        seen = {section for section, _, _ in table if section.startswith(f"{name}[")}
        assert len(seen) == len(pack[name]) == pack["coverage"]["sections"][name]["rows"]
    assert ("lots[0]", "void_reason", "typed twice") in table


def test_a_typed_formula_never_runs_when_the_csv_is_opened():
    row = {
        "farm_id": "farm_e",
        "field": "p1",
        "applied_at": "2026-07-05T08:00:00+06:30",
        "product": '=HYPERLINK("http://x","y")',
        "kind": "spray",
    }
    _INPUTS.put("input", "farm_e|p1|x", row, "test", "sha256:y", None)
    text = evidence_pack.to_csv(evidence_pack.build("farm_e", "p1"))
    values = [r[2] for r in csv.reader(io.StringIO(text))]
    assert any("HYPERLINK" in v for v in values)
    assert not [v for v in values if v.startswith(("=", "+", "-", "@"))]


def during(monkeypatch, act):
    real = evidence_pack.harvests.farm_harvests

    def read(*args, **kwargs):
        act()
        return real(*args, **kwargs)

    monkeypatch.setattr(evidence_pack.harvests, "farm_harvests", read)


def heavier(mass):
    lots.correct("farm_e", "L1", {"mass_kg": mass}, lambda lot: lot, "scale was off", "Ann")


def test_a_correction_during_the_export_gives_one_complete_revision(monkeypatch):
    left = [2500.0]
    during(monkeypatch, lambda: left and heavier(left.pop()))
    pack = evidence_pack.build("farm_e", "p1")
    assert pack["coverage"]["complete"] is True
    assert [x["mass_kg"] for x in pack["lots"]] == [2500.0]
    for text in (evidence_pack.to_csv(pack), evidence_pack.to_html(pack)):
        assert "2500.0" in text and "scale was off" in text and "INCOMPLETE" not in text


def test_records_that_keep_changing_make_every_format_say_incomplete(monkeypatch):
    masses = iter(range(100, 200))
    during(monkeypatch, lambda: heavier(float(next(masses))))
    pack = evidence_pack.build("farm_e", "p1")
    assert pack["coverage"]["complete"] is False
    assert pack["coverage"]["label"].startswith("INCOMPLETE: records changed")
    assert "INCOMPLETE" in evidence_pack.to_csv(pack).splitlines()[1]
    assert "INCOMPLETE" in evidence_pack.to_html(pack)
    receipt = pack.pop("receipt")
    body = json.dumps(pack, sort_keys=True, default=str).encode("utf-8")
    assert receipt["pack_sha256"] == "sha256:" + hashlib.sha256(body).hexdigest()


def test_changes_on_another_farm_do_not_disturb_an_export(monkeypatch):
    live.register("farm_f", CONTRACT.replace("farm_e", "farm_f"), "Ann")
    lot = {"parcels": ["p1"], "harvested_on": "2026-10-10", "mass_kg": 1.0, "certifier": None}
    names = iter(range(100))
    during(monkeypatch, lambda: lots.record("farm_f", {**lot, "id": f"X{next(names)}"}, "Ann"))
    assert evidence_pack.build("farm_e", "p1")["coverage"]["complete"] is True
    assert next(names) == 1
