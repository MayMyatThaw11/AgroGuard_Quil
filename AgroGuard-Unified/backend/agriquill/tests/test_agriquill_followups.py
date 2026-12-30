from concurrent.futures import ThreadPoolExecutor

import pytest

from agriquill import followups, store
from agriquill.config import get_settings
from agriquill.ledger import get_ledger

REPORT = {
    "id": "r-1",
    "paddy_id": "F-01",
    "title": "Pump water into F-01",
    "reason": "no_fuel",
    "note": "",
    "reported_at": "2026-12-29T08:00:00+06:30",
}


@pytest.fixture(autouse=True)
def isolated(tmp_path):
    settings = get_settings()
    saved = settings.data_dir, settings.ledger_path
    store.close_all()
    settings.data_dir = str(tmp_path / "data")
    settings.ledger_path = str(tmp_path / "data" / "ledger.jsonl")
    yield
    store.close_all()
    settings.data_dir, settings.ledger_path = saved


def _kinds():
    return [e["kind"] for e in get_ledger(get_settings().ledger_path).entries()]


def test_a_blocked_task_stays_open_after_a_restart():
    followups.report("farm_a", REPORT, "Ann")
    store.close_all()
    [row] = followups.listing("farm_a")
    assert (row["status"], row["reason"], row["reported_by"]) == ("open", "no_fuel", "Ann")
    assert row["resolved_at"] is None


def test_a_repeated_sync_creates_one_request():
    with ThreadPoolExecutor(4) as pool:
        list(pool.map(lambda _: followups.report("farm_a", REPORT, "Ann"), range(8)))
    followups.report("farm_a", {**REPORT, "id": "r-2"}, "Ann")
    assert [r["id"] for r in followups.listing("farm_a")] == ["r-1"]
    assert _kinds().count("followup_opened") == 1


def test_a_second_farm_cannot_see_or_close_it():
    followups.report("farm_a", REPORT, "Ann")
    assert followups.listing("farm_b") == []
    with pytest.raises(KeyError):
        followups.resolve("farm_b", "r-1", "Fuel arrived, pump ran 2 h", "Ben")
    assert followups.listing("farm_a")[0]["status"] == "open"


def test_it_closes_only_with_evidence_and_only_once():
    followups.report("farm_a", REPORT, "Ann")
    with pytest.raises(ValueError):
        followups.resolve("farm_a", "r-1", "   ", "May")
    done = followups.resolve("farm_a", "r-1", "Fuel arrived, pump ran 2 h", "May")
    assert (done["status"], done["resolved_by"]) == ("done", "May")
    assert followups.resolve("farm_a", "r-1", "Second click", "Lee")["resolved_by"] == "May"
    assert _kinds().count("followup_resolved") == 1


def test_the_same_job_can_be_blocked_again_after_it_was_closed():
    followups.report("farm_a", REPORT, "Ann")
    followups.resolve("farm_a", "r-1", "Fuel arrived, pump ran 2 h", "May")
    followups.report("farm_a", {**REPORT, "id": "r-3"}, "Ann")
    assert sorted(r["status"] for r in followups.listing("farm_a")) == ["done", "open"]


def test_the_same_job_on_another_field_is_a_separate_request():
    followups.report("farm_a", REPORT, "Ann")
    followups.report("farm_a", {**REPORT, "id": "r-4", "paddy_id": "F-02"}, "Ann")
    assert len(followups.listing("farm_a")) == 2
