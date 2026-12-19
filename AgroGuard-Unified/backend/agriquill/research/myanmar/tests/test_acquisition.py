import hashlib
import json
from unittest.mock import patch

from pipeline import acquisition


def test_fresh_discovery_for_cached_source(tmp_path):
    meta = tmp_path / "data/metadata"
    meta.mkdir(parents=True)
    row = "<tr>file_down('mask','Agricultural_Statistics.pdf','N','Y','123')</tr>"
    (meta / "catalogue-1.html").write_text(row, encoding="utf-8")
    calls = []

    class Response:
        status_code = 404
        is_success = False
        content = row.replace("123", "456").encode()

        def raise_for_status(self):
            pass

    class Client:
        def __init__(self, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            pass

        def get(self, url):
            calls.append(url)
            return Response()

    with (
        patch.object(acquisition.httpx, "Client", Client),
        patch.object(acquisition.time, "sleep"),
        patch.object(
            acquisition.subprocess, "run", side_effect=OSError("fixture download disabled")
        ),
    ):
        acquisition.acquire(tmp_path, sources=["123"])
    assert acquisition.CAT in calls
    assert "456" in (meta / "catalogue-1.html").read_text(encoding="utf-8")


def test_offline_checksum_mismatch_excludes_manifest_record(tmp_path):
    raw = tmp_path / "data/raw"
    meta = tmp_path / "data/metadata"
    raw.mkdir(parents=True)
    meta.mkdir(parents=True)
    (raw / "floods.pdf").write_bytes(b"changed")
    record = {
        "source_id": "floods",
        "path": "data/raw/floods.pdf",
        "file_checksum_sha256": hashlib.sha256(b"original").hexdigest(),
    }
    (meta / "manifest.json").write_text(json.dumps([record]), encoding="utf-8")
    with patch.object(acquisition, "valid", return_value=True):
        assert acquisition.acquire(tmp_path, offline=True, sources=["floods"]) == []
        assert acquisition.acquire(tmp_path, offline=True, sources=["floods"]) == []
    failures = json.loads((meta / "acquisition_failures.json").read_text(encoding="utf-8"))
    assert "checksum mismatch" in failures[0]["reason"]


def test_unknown_source_is_reported(tmp_path):
    assert acquisition.acquire(tmp_path, offline=True, sources=["missing"]) == []
    failures = json.loads(
        (tmp_path / "data/metadata/acquisition_failures.json").read_text(encoding="utf-8")
    )
    assert failures[0]["source_id"] == "missing"


def test_offline_preserves_unselected_manifest_records(tmp_path):
    raw = tmp_path / "data/raw"
    meta = tmp_path / "data/metadata"
    raw.mkdir(parents=True)
    meta.mkdir(parents=True)
    (raw / "floods.pdf").write_bytes(b"fixture")
    record = {
        "source_id": "floods",
        "path": "data/raw/floods.pdf",
        "file_checksum_sha256": hashlib.sha256(b"fixture").hexdigest(),
    }
    (meta / "manifest.json").write_text(json.dumps([record]), encoding="utf-8")
    with patch.object(acquisition, "valid", return_value=True):
        assert acquisition.acquire(tmp_path, offline=True, sources=["unknown"]) == [record]
