import json
from collections.abc import Iterator
from datetime import UTC, datetime
from pathlib import Path

import pytest

from agriquill import release, store, telemetry
from agriquill.config import get_settings

EN = {"water": "Water", "save": "Save"}
MY = {"water": "synthetic-my-water", "save": "synthetic-my-save"}


@pytest.fixture(autouse=True)
def isolated(tmp_path: Path) -> Iterator[None]:
    settings = get_settings()
    saved = settings.data_dir, settings.ledger_path
    store.close_all()
    settings.data_dir = str(tmp_path / "data")
    settings.ledger_path = str(tmp_path / "data" / "ledger.jsonl")
    yield
    store.close_all()
    settings.data_dir, settings.ledger_path = saved


def build(root: Path, name: str, my: dict[str, str], **versions: str) -> Path:
    folder = root / "releases" / name
    (folder / "language").mkdir(parents=True)
    (folder / "language" / "en.json").write_text(json.dumps(EN), "utf-8")
    (folder / "language" / "my.json").write_text(json.dumps(my), "utf-8")
    parts = {part: "1" for part in release.PARTS} | versions
    release.write_manifest(folder, name, parts, "closed test group")
    return folder


def events(root: Path) -> list[str]:
    return [e["kind"] for e in release.history(root)]


def test_manifest_records_every_part_and_finds_a_changed_file(tmp_path):
    folder = build(tmp_path, "r1", MY)
    assert release.check(folder) == []
    (folder / "language" / "en.json").write_text('{"water": "Rice", "save": "Save"}', "utf-8")
    assert release.check(folder) == ["language/en.json was changed after the manifest was made"]
    (folder / "language" / "en.json").unlink()
    assert release.check(folder) == ["language/en.json is missing"]


def test_manifest_without_a_version_or_with_an_outside_path_is_refused(tmp_path):
    folder = build(tmp_path, "r1", MY)
    path = folder / "manifest.json"
    body = json.loads(path.read_text("utf-8"))
    del body["versions"]["schema"]
    body["files"]["../outside.txt"] = "sha256:0"
    path.write_text(json.dumps(body), "utf-8")
    assert release.check(folder) == [
        "schema version is missing",
        "../outside.txt is outside the release folder",
    ]
    path.write_text("not json", "utf-8")
    assert release.check(folder) == ["the manifest cannot be read"]


def test_unlisted_file_is_reported(tmp_path):
    folder = build(tmp_path, "r1", MY)
    (folder / "extra.js").write_text("x", "utf-8")
    assert release.check(folder) == ["extra.js is not in the manifest"]


def test_faulty_language_pack_stops_the_release_and_keeps_the_current_one(tmp_path):
    build(tmp_path, "r1", MY)
    build(tmp_path, "r2", {"water": ""}, language="2")
    release.activate(tmp_path, "r1", "it")
    with pytest.raises(release.ReleaseRefused, match="my.json"):
        release.activate(tmp_path, "r2", "it")
    assert release.current(tmp_path) == {"release": "r1", "previous": None, "paused": True}
    assert events(tmp_path) == ["release_activated", "release_refused"]
    build(tmp_path, "r3", MY)
    with pytest.raises(release.ReleaseRefused, match="paused"):
        release.activate(tmp_path, "r3", "it")


def test_changed_parts_name_what_a_regression_can_come_from(tmp_path):
    one = build(tmp_path, "r1", MY)
    two = build(tmp_path, "r2", MY, language="2", rules="7")
    assert release.changed_parts(one, two) == ["rules", "language"]


def test_rollback_rehearsal_keeps_unsent_phone_readings_exactly_once(tmp_path):
    build(tmp_path, "r1", MY)
    build(tmp_path, "r2", MY, language="2")
    release.activate(tmp_path, "r1", "it")

    def send(entry: str, cm: float) -> dict:
        return telemetry.ingest(
            "tube-1",
            f"2026-12-01T0{cm:.0f}:00:00+00:00",
            {"water_depth_cm": cm},
            "manual",
            reporter="Synthetic",
            event=entry,
            submission_id=entry,
        )

    phone = [("e1", 1.0), ("e2", 2.0), ("e3", 3.0)]
    send(*phone[0])
    release.activate(tmp_path, "r2", "it")
    send(*phone[1])
    release.pause(tmp_path, "it", "Burmese words are wrong on the save button")
    back = release.rollback(tmp_path, "it", "Burmese words are wrong on the save button")
    assert back["release"] == "r1" and back["paused"] is True
    store.close_all()
    for _ in range(2):
        for entry in phone:
            send(*entry)
    values = [r["value"] for r in telemetry.series("tube-1", "water_depth_cm")]
    assert values == [1.0, 2.0, 3.0]
    assert events(tmp_path) == [
        "release_activated",
        "release_activated",
        "release_paused",
        "release_rolled_back",
    ]
    assert release.history(tmp_path)[-1]["payload"]["actor"] == "it"
    assert datetime.fromisoformat(release.history(tmp_path)[-1]["payload"]["at"]) <= datetime.now(
        UTC
    )


def test_rollback_needs_an_intact_earlier_release(tmp_path):
    first = build(tmp_path, "r1", MY)
    build(tmp_path, "r2", MY)
    release.activate(tmp_path, "r1", "it")
    with pytest.raises(release.ReleaseRefused, match="no earlier release"):
        release.rollback(tmp_path, "it", "test")
    release.activate(tmp_path, "r2", "it")
    (first / "language" / "en.json").write_text("{}", "utf-8")
    with pytest.raises(release.ReleaseRefused, match="changed"):
        release.rollback(tmp_path, "it", "test")
    assert release.current(tmp_path)["release"] == "r2"


def test_release_name_cannot_leave_the_release_folder(tmp_path):
    with pytest.raises(release.ReleaseRefused):
        release.activate(tmp_path, "../elsewhere", "it")


def test_a_nested_file_named_like_the_manifest_is_still_checked(tmp_path):
    folder = tmp_path / "r1"
    folder.mkdir()
    (folder / "language").mkdir()
    (folder / "language" / "manifest.json").write_text("{}", "utf-8")
    assert "language/manifest.json" in release._files(folder)
