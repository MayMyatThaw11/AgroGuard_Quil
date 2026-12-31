import csv
import io
import json
import threading
import time
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr

from agriquill import harvests, live, reports, store
from agriquill.api.main import create_app
from agriquill.config import get_settings

client = TestClient(create_app())
BASE = "/api/v1/agriquill"
ADMIN = {"X-AgriQuill-Write-Token": "admin-code"}
FARMER = {"X-AgriQuill-Write-Token": "code-a"}
BUYER = {"X-AgriQuill-Write-Token": "code-d"}
MANAGER = {"X-AgriQuill-Write-Token": "code-m"}
USERS = (
    "Admin:admin-code:it; Ann:code-a:farmer:farm_a; Bo:code-b:farmer:farm_a;"
    "Chit:code-c:farmer:farm_a; Dee:code-d:buyer; Mya:code-m:crew,manager:farm_a,farm_b"
)
PERIOD = "2025-04/2026-03"


def text(farm_id: str) -> str:
    return live.SITE_TEMPLATE.format(
        boundary="",
        farm_id=farm_id,
        name=f"Synthetic {farm_id}",
        country="MM",
        lat=16.7,
        lon=95.6,
        osm="way/1",
        area=1.0,
        crop_id="rice_lowland",
        standard="",
    )


@pytest.fixture(autouse=True)
def farms(tmp_path: Path) -> Iterator[None]:
    settings = get_settings()
    saved = settings.data_dir, settings.ledger_path, settings.public_farms
    store.close_all()
    settings.data_dir = str(tmp_path / "data")
    settings.ledger_path = str(tmp_path / "data" / "ledger.jsonl")
    settings.public_farms = "farm_ayeyarwady_demo"
    settings.users = SecretStr(USERS)
    live.register("farm_a", text("farm_a"), "tester")
    live.register("farm_b", text("farm_b"), "tester")
    live.register("farm_c", text("farm_c").replace("    location: [16.7, 95.6]\n", ""), "tester")
    yield
    store.close_all()
    settings.data_dir, settings.ledger_path, settings.public_farms = saved


def get(path: str, headers: dict[str, str] = ADMIN):
    return client.get(f"{BASE}{path}", headers=headers)


def place(farm: str, region: str = "ayeyarwady"):
    return client.put(
        f"{BASE}/admin/report/farms/{farm}/region",
        headers=ADMIN,
        json={"region": region, "reason": "checked on the map"},
    )


def harvest(farm: str, kg: float, method: str = "whole_field_weighed", day: str = "2026-01-10"):
    row = {"parcel": "F-01", "harvested_on": day, "method": method, "fresh_kg": kg}
    if method == "crop_cut":
        row["cut_area_m2"] = 10.0
    return harvests.record(farm, row, "tester")


def test_country_report_counts_a_farm_with_several_users_once():
    assert place("farm_a").status_code == 200
    harvest("farm_a", 4000)
    report = get("/admin/report").json()
    assert report["totals"]["farms"] == 3
    [country] = report["countries"]
    [region] = country["regions"]
    assert country["country"] == "MM" and region["region"] == "ayeyarwady"
    assert region["totals"]["farms"] == 1 and region["totals"]["users"] == 4
    assert region["totals"]["harvest_kg"] == {"rice_lowland": 4000.0}
    assert region["totals"]["reporting_farms"] == 1
    assert report["totals"]["users"] == 4


def test_unresolved_geography_stays_separate_and_reconciles():
    place("farm_a")
    report = get("/admin/report").json()
    waiting = {f["farm_id"]: f["location_status"] for f in report["unlocated"]["farms"]}
    assert waiting == {"farm_b": "region_not_reviewed", "farm_c": "no_location"}
    located = sum(c["totals"]["farms"] for c in report["countries"])
    assert located + report["unlocated"]["totals"]["farms"] == report["totals"]["farms"]
    assert place("farm_c").status_code == 422
    assert place("farm_b", "atlantis").status_code == 422
    assert place("missing").status_code == 404


def test_moved_farm_needs_a_new_region_review():
    place("farm_a")
    live.register("farm_a", text("farm_a").replace("16.7", "21.9"), "tester")
    unlocated = get("/admin/report").json()["unlocated"]["farms"]
    waiting = {f["farm_id"]: f["location_status"] for f in unlocated}
    assert waiting["farm_a"] == "moved_since_review"


def test_unreadable_farm_is_listed_not_dropped():
    with live._STORE.transaction() as tx:
        row = tx.get("contract", "farm_b")
        tx.put("contract", "farm_b", {**row, "text": "farm broken {"}, "test")
    report = get("/admin/report").json()
    [bad] = [f for f in report["unlocated"]["farms"] if f["farm_id"] == "farm_b"]
    assert bad["location_status"] == "farm_file_unreadable"
    assert report["totals"]["farms"] == 3 and report["totals"]["farms_unknown_area"] == 1


def test_totals_leave_out_voids_samples_and_mill_receipts():
    harvest("farm_a", 4000)
    harvest("farm_a", 3900, "mill_receipt", "2026-01-12")
    harvest("farm_a", 5, "crop_cut", "2026-01-09")
    harvest("farm_b", 700)
    harvests.void("farm_b", "F-01~2026-01-10", "typed twice", "tester")
    totals = get("/admin/report").json()["totals"]
    assert totals["harvest_kg"] == {"rice_lowland": 4000.0}
    assert totals["reporting_farms"] == 1


def test_corrected_harvest_replaces_its_earlier_figure():
    harvest("farm_a", 4000)
    harvests.correct(
        "farm_a", "F-01~2026-01-10", {"fresh_kg": 3600}, lambda row: row, "scale", "tester"
    )
    assert get("/admin/report").json()["totals"]["harvest_kg"] == {"rice_lowland": 3600}


def test_it_drills_from_country_to_user_and_source_record():
    harvest("farm_a", 4000)
    detail = get("/admin/report/farms/farm_a").json()
    assert {u["name"] for u in detail["users"]} == {"Ann", "Bo", "Chit", "Mya"}
    assert detail["harvests"][0]["id"] == "F-01~2026-01-10"
    assert get("/admin/report/farms/missing").status_code == 404


@pytest.mark.parametrize(
    "path",
    [
        "/admin/report",
        "/admin/report/export",
        "/admin/report/farms/farm_a",
        "/admin/national-accounts?period=2025-04/2026-03",
        "/admin/harvest-outlook",
    ],
)
def test_restricted_accounts_cannot_read_reports_or_exports(path):
    account = get("/auth/me", FARMER).json()
    farmer = {**FARMER, "X-AgriQuill-Assignment": f"{account['account']}@1"}
    manager = get("/auth/me", MANAGER).json()
    assert manager["roles"] == ["crew", "manager"]
    for headers in (farmer, BUYER, MANAGER):
        assert get(path, headers).status_code == 403
    assert get(path, {}).status_code in {401, 403}


def test_it_report_reads_and_exports_are_in_the_access_audit():
    get("/admin/report")
    get("/admin/report/export")
    get("/admin/report/farms/farm_a")
    lines = (Path(get_settings().data_dir) / "access-audit.jsonl").read_text("utf-8").splitlines()
    seen = [json.loads(line)["payload"] for line in lines]
    assert {(p["actor"], p["purpose"], p["farm_id"]) for p in seen} >= {
        ("code:Admin", "GET /admin/report", None),
        ("code:Admin", "GET /admin/report/export", None),
        ("code:Admin", "GET /admin/report/farms/{farm_id}", "farm_a"),
    }


def test_export_has_no_personal_data_and_cannot_run_formulas():
    live.register("farm_a", text("farm_a").replace("Synthetic farm_a", "=HYPERLINK(1)"), "tester")
    response = get("/admin/report/export")
    assert response.headers["content-type"].startswith("text/csv")
    rows = list(csv.DictReader(io.StringIO(response.text)))
    assert len(rows) == 3 and rows[0]["name"] == "'=HYPERLINK(1)"
    assert "Ann" not in response.text and "code:" not in response.text


def account(farm: str, output: float | None, inputs: float | None, **extra):
    return {
        "farm_id": farm,
        "period": PERIOD,
        "kind": "farm",
        "price_basis": "current",
        "revision": 1,
        "output_mmk": output,
        "intermediate_mmk": inputs,
        **extra,
    }


TWO = [account("a", 18e6, 7e6), account("b", 12e6, 5e6)]


def test_two_farm_value_added_is_18_million():
    result = reports.value_added([*TWO, account("c", 9e6, None)], ["a", "b", "c"], PERIOD)
    assert result["value_mmk"] == 18_000_000
    assert (result["complete_farms"], result["enrolled_farms"]) == (2, 3)
    assert result["excluded"] == [{"farm_id": "c", "reason": "incomplete_return"}]


def test_resale_duplicates_and_other_periods_cannot_inflate_value_added():
    rows = [
        *TWO,
        TWO[0],
        account("a", 30e6, 0, kind="resale"),
        account("c", 90e6, 0, period="2024-04/2025-03"),
        account("d", 90e6, 0, price_basis="constant"),
        account("not_enrolled", 90e6, 0),
    ]
    result = reports.value_added(rows, ["a", "b", "c", "d"], PERIOD)
    assert result["value_mmk"] == 18_000_000 and result["complete_farms"] == 2


def test_latest_return_wins_and_conflicting_copies_are_withheld():
    newer = account("a", None, 7e6, revision=2)
    assert reports.value_added([*TWO, newer], ["a", "b"], PERIOD)["value_mmk"] == 7_000_000
    clash = account("a", 20e6, 7e6)
    result = reports.value_added([*TWO, clash], ["a", "b"], PERIOD)
    assert result["value_mmk"] == 7_000_000
    assert result["excluded"] == [{"farm_id": "a", "reason": "conflicting_returns"}]


def test_no_complete_return_is_unknown_not_zero():
    result = reports.value_added([], ["a"], PERIOD)
    assert result["value_mmk"] is None and result["reason"] == "no_complete_farm_returns"


def release(value: float, published: str, **extra):
    return {
        "series": "synthetic-test-series",
        "sector": "synthetic sector",
        "country": "MM",
        "period": PERIOD,
        "price_basis": "current",
        "unit": "million MMK",
        "value": value,
        "edition": published,
        "published_on": published,
        "source_url": "https://example.invalid/synthetic",
        **extra,
    }


def test_official_figure_is_null_without_a_release():
    out = get(f"/admin/national-accounts?period={PERIOD}").json()
    assert out["official"] is None and out["official_reason"] == "no_official_release_imported"
    assert out["farms"]["value_mmk"] is None
    assert out["share_pct"] is None and out["national_estimate"] is None


def test_official_vintages_are_kept_and_never_overwritten():
    url = f"{BASE}/admin/national-accounts/releases"
    for row in (release(100, "2026-06-01"), release(110, "2026-09-01"), release(100, "2026-06-01")):
        assert client.post(url, headers=ADMIN, json=row).status_code == 200
    changed = client.post(url, headers=ADMIN, json=release(999, "2026-06-01"))
    assert changed.status_code == 409
    latest = get(f"/admin/national-accounts?period={PERIOD}").json()
    assert latest["official"]["value"] == 110
    assert [v["value"] for v in latest["vintages"]] == [100, 110]
    then = get(f"/admin/national-accounts?period={PERIOD}&as_of=2026-07-01").json()
    assert then["official"]["value"] == 100
    other = get("/admin/national-accounts?period=2024").json()
    assert other["official"] is None and other["official_reason"] == "no_release_for_this_period"
    assert client.post(url, headers=BUYER, json=release(1, "2026-10-01")).status_code == 403


def test_two_series_are_not_merged_as_revisions():
    reports.import_release(release(100, "2026-06-01"), "it")
    reports.import_release(release(5, "2026-07-01", series="other"), "it")
    out = reports.national_accounts(PERIOD, [], [])
    assert out["official"] is None and out["official_reason"] == "choose_a_series"
    assert reports.national_accounts(PERIOD, [], [], series="other")["official"]["value"] == 5


def test_share_needs_the_same_sector_period_and_price_basis():
    farm = reports.value_added(TWO, ["a", "b"], PERIOD)
    same = release(100, "2026-06-01", sector=reports.FARM_SECTOR)
    assert reports.share(farm, same) == (18.0, None)
    assert reports.share(farm, release(100, "2026-06-01")) == (None, "sector_differs")
    assert reports.share(farm, {**same, "price_basis": "constant"}) == (None, "price_basis_differs")
    assert reports.share(farm, {**same, "period": "2024"}) == (None, "period_differs")


PLANS = [
    {"farm_id": "farm_a", "parcel": "F-01", "area_ha": 10, "yield_t_ha": 4},
    {"farm_id": "farm_b", "parcel": "F-01", "area_ha": 5, "yield_t_ha": 3},
]
WINDOW = {"window_from": "2026-01-01", "window_to": "2026-01-31"}


def test_outlook_is_55_t_with_a_15_t_gap_then_51_t():
    first = reports.outlook(PLANS, [], 40)
    assert (first["expected_t"], first["gap_t"]) == (55, 15)
    seen = [{"farm_id": "farm_a", "parcel": "F-01", "fresh_kg": 36000}]
    later = reports.outlook(PLANS, seen, 40)
    assert (later["observed_t"], later["planned_t"], later["expected_t"]) == (36, 15, 51)
    assert reports.outlook(PLANS, [], None)["gap_t"] is None


def test_outlook_keeps_the_first_vintage_and_reads_recorded_harvests():
    url = f"{BASE}/admin/harvest-outlook"
    body = {**WINDOW, "capacity_t": 40, "capacity_source": "synthetic dryer list", "plans": PLANS}
    assert client.post(url, headers=ADMIN, json=body).status_code == 200
    harvest("farm_a", 36000)
    harvest("farm_b", 3, "crop_cut")
    [row] = get("/admin/harvest-outlook").json()["outlooks"]
    assert row["issued"]["expected_t"] == 55 and row["issued"]["gap_t"] == 15
    assert row["now"]["expected_t"] == 51
    assert row["coverage"] == {
        "farms_in_plan": 2,
        "enrolled_farms": 3,
        "farms_without_plan": ["farm_c"],
    }
    assert client.post(url, headers=MANAGER, json=body).status_code == 403


def test_outlook_refuses_unknown_or_repeated_parcels():
    url = f"{BASE}/admin/harvest-outlook"
    base = {**WINDOW, "capacity_t": None, "capacity_source": None}
    twice = client.post(url, headers=ADMIN, json={**base, "plans": [PLANS[0], PLANS[0]]})
    assert twice.status_code == 422
    wrong = {**PLANS[0], "parcel": "F-99"}
    assert client.post(url, headers=ADMIN, json={**base, "plans": [wrong]}).status_code == 422


def test_outlook_leaves_out_a_crop_weighed_before_the_window():
    late = {"window_from": "2099-01-01", "window_to": "2099-01-31"}
    body = {**late, "capacity_t": 40, "capacity_source": "synthetic dryer list", "plans": PLANS}
    assert client.post(f"{BASE}/admin/harvest-outlook", headers=ADMIN, json=body).status_code == 200
    harvest("farm_a", 9000, day=reports.now_iso()[:10])
    [row] = get("/admin/harvest-outlook").json()["outlooks"]
    assert row["now"]["observed_t"] == 0 and row["now"]["expected_t"] == 55


def test_a_correction_moves_the_farm_region_and_country_by_the_same_amount():
    live.register("farm_d", text("farm_d"), "tester")
    place("farm_a")
    place("farm_b")
    place("farm_d", "bago")
    for farm, kg in (("farm_a", 4000), ("farm_b", 700), ("farm_d", 1000)):
        harvest(farm, kg)

    def seen() -> dict[str, float]:
        report = get("/admin/report").json()
        [country] = report["countries"]
        blocks = {"all": report["totals"], "MM": country["totals"]}
        for region in country["regions"]:
            blocks[region["region"]] = region["totals"]
            blocks |= {f["farm_id"]: f for f in region["farms"]}
        return {name: block["harvest_kg"]["rice_lowland"] for name, block in blocks.items()}

    before = seen()
    harvests.correct(
        "farm_a", "F-01~2026-01-10", {"fresh_kg": 3600}, lambda row: row, "scale", "tester"
    )
    after = seen()
    moved = {name: before[name] - after[name] for name in before if before[name] != after[name]}
    assert moved == {"all": 400, "MM": 400, "ayeyarwady": 400, "farm_a": 400}
    assert after["all"] == 5300 and after["bago"] == 1000


def test_country_reports_run_one_at_a_time_and_a_long_queue_is_told_to_wait(monkeypatch):
    running, most = [], []
    real = reports._farm_row

    def slow(*args):
        running.append(1)
        most.append(len(running))
        time.sleep(0.02)
        running.pop()
        return real(*args)

    monkeypatch.setattr(reports, "_farm_row", slow)
    codes: list[int] = []
    jobs = [
        threading.Thread(target=lambda path=path: codes.append(get(path).status_code))
        for path in ("/admin/report", "/admin/report/export", "/admin/report")
    ]
    for job in jobs:
        job.start()
    for job in jobs:
        job.join()
    assert codes == [200, 200, 200] and max(most) == 1
    monkeypatch.setattr(reports, "SCAN_WAIT_S", 0.01)
    with reports._SCAN:
        busy = get("/admin/report")
    assert busy.status_code == 503 and busy.headers["Retry-After"] == "5"
    assert get("/admin/report").status_code == 200


def test_farm_detail_lists_its_parcels_and_location():
    detail = get("/admin/report/farms/farm_a").json()
    assert detail["location"] == [16.7, 95.6]
    assert get("/admin/report/farms/farm_c").json()["location"] is None
    [parcel] = detail["parcel_list"]
    assert parcel == {"id": "F-01", "area_ha": 1.0, "crop_id": "rice_lowland"}


def give(farm: str, output: float | None, inputs: float | None, headers=ADMIN, **extra):
    body = {
        "farm_id": farm,
        "kind": "farm",
        "period": PERIOD,
        "price_basis": "current",
        "output_mmk": output,
        "intermediate_mmk": inputs,
        "source": "synthetic account book",
        **extra,
    }
    return client.post(f"{BASE}/admin/national-accounts/returns", headers=headers, json=body)


def national() -> dict:
    return get(f"/admin/national-accounts?period={PERIOD}").json()


def test_entered_farm_accounts_give_18_million_for_two_of_three_farms():
    assert national()["farms"]["value_mmk"] is None
    give("farm_a", 18e6, 7e6)
    give("farm_b", 12e6, 5e6)
    give("farm_c", 9e6, None)
    give("farm_a", 18e6, 7e6)
    give("farm_a", 30e6, 0, kind="resale")
    give("farm_c", 90e6, 0, period="2024-04/2025-03")
    give("farm_c", 90e6, 0, price_basis="constant")
    result = national()
    assert result["farms"]["value_mmk"] == 18_000_000
    assert (result["farms"]["complete_farms"], result["farms"]["enrolled_farms"]) == (2, 3)
    assert result["farms"]["excluded"] == [{"farm_id": "farm_c", "reason": "incomplete_return"}]
    assert result["share_pct"] is None and result["national_estimate"] is None


def test_a_corrected_farm_account_replaces_the_earlier_one_and_keeps_both():
    first = give("farm_a", 18e6, 7e6).json()
    again = give("farm_a", 18e6, 7e6).json()
    fixed = give("farm_a", 15e6, 7e6).json()
    assert (first["revision"], again["revision"], fixed["revision"]) == (1, 1, 2)
    assert national()["farms"]["value_mmk"] == 8_000_000
    assert [r["output_mmk"] for r in reports.returns()] == [18e6, 15e6]


def test_farm_accounts_are_checked_and_only_it_enters_them():
    assert give("missing", 1, 1).status_code == 404
    assert give("farm_a", -1, 1).status_code == 422
    for headers in (FARMER, BUYER, MANAGER):
        assert give("farm_a", 1, 1, headers).status_code == 403
    assert reports.returns() == []
