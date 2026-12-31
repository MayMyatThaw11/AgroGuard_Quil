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


def build(
    root: Path, name: str, my: dict[str, str], group: str = "closed test group", **versions: str
) -> Path:
    folder = root / "releases" / name
    (folder / "language").mkdir(parents=True)
    (folder / "language" / "en.json").write_text(json.dumps(EN), "utf-8")
    (folder / "language" / "my.json").write_text(json.dumps(my), "utf-8")
    parts = {part: "1" for part in release.PARTS} | versions
    release.write_manifest(folder, name, parts, group)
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


def test_each_release_records_what_changed_and_who_received_it(tmp_path):
    build(tmp_path, "r1", MY, "office phones")
    build(tmp_path, "r2", MY, "Pathein pilot, 12 phones", language="2")
    build(tmp_path, "r3", MY, "Bago pilot, 8 phones", language="2", rules="7")
    for name in ("r1", "r2", "r3"):
        release.activate(tmp_path, name, "it")
    seen = {
        e["payload"]["release"]: (e["payload"]["changed"], e["payload"]["test_group"])
        for e in release.history(tmp_path)
    }
    assert seen == {
        "r1": (list(release.PARTS), "office phones"),
        "r2": (["language"], "Pathein pilot, 12 phones"),
        "r3": (["rules"], "Bago pilot, 8 phones"),
    }
    release.rollback(tmp_path, "it", "wrong rule")
    last = release.history(tmp_path)[-1]["payload"]
    assert (last["left"], last["changed"], last["test_group"]) == (
        "r3",
        ["rules"],
        "Bago pilot, 8 phones",
    )


def test_a_release_without_a_named_test_group_is_refused(tmp_path):
    folder = build(tmp_path, "r1", MY, " ")
    assert release.check(folder) == ["the test group is missing"]


def test_the_admin_view_shows_the_rollback_and_never_creates_a_release(tmp_path):
    root = store.data_path("release")
    assert release.view() == {"state": "off", "reason": "no_release_recorded", "rows": []}
    assert not root.exists()
    build(root, "r1", MY)
    build(root, "r2", MY, language="2")
    build(root, "r3", {"water": ""}, language="3")
    release.activate(root, "r1", "code:Admin")
    release.activate(root, "r2", "code:Admin")
    with pytest.raises(release.ReleaseRefused):
        release.activate(root, "r3", "code:Admin")
    release.rollback(root, "code:Admin", "Burmese words are missing")
    view = release.view()
    assert (view["current"], view["paused"]) == ("r1", True)
    assert [r["event"] for r in view["rows"]] == [
        "release_rolled_back",
        "release_refused",
        "release_activated",
        "release_activated",
    ]
    assert view["rows"][0]["reason"] == "Burmese words are missing"
    assert view["rows"][0]["left"] == "r2" and view["rows"][0]["actor"] == "code:Admin"
    assert view["rows"][1]["problems"] == ["language/my.json has no words for: save, water"]


def test_a_damaged_release_can_still_be_rolled_back(tmp_path):
    build(tmp_path, "r1", MY)
    broken = build(tmp_path, "r2", MY, language="2")
    release.activate(tmp_path, "r1", "it")
    release.activate(tmp_path, "r2", "it")
    (broken / "manifest.json").write_text("not json", "utf-8")
    assert release.rollback(tmp_path, "it", "files are damaged")["release"] == "r1"
    last = release.history(tmp_path)[-1]["payload"]
    assert (last["changed"], last["test_group"]) == (None, None)
