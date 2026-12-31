from __future__ import annotations

import json
import os
import re
from pathlib import Path
from typing import Any

from .ledger import get_ledger
from .store import data_path, now_iso, sha256

PARTS = ("app", "schema", "rules", "language", "data", "model")
MANIFEST = "manifest.json"
BASE_LANGUAGE = "en.json"
HISTORY_ROWS = 20
_NAME = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$")


class ReleaseRefused(ValueError):
    pass


def _files(folder: Path) -> dict[str, str]:
    return {
        path.relative_to(folder).as_posix(): sha256(path.read_bytes())
        for path in sorted(folder.rglob("*"))
        if path.is_file() and path != folder / MANIFEST
    }


def write_manifest(folder: Path, name: str, versions: dict[str, str], group: str) -> None:
    body = {"release": name, "versions": versions, "test_group": group, "files": _files(folder)}
    (folder / MANIFEST).write_text(json.dumps(body, indent=2), "utf-8")


def _manifest(folder: Path) -> dict[str, Any]:
    body = json.loads((folder / MANIFEST).read_text("utf-8"))
    if not isinstance(body, dict) or not all(
        isinstance(body.get(k), dict) for k in ("versions", "files")
    ):
        raise ValueError("incomplete manifest")
    return body


def _language_problems(folder: Path) -> list[str]:
    try:
        packs = {
            path.name: json.loads(path.read_text("utf-8"))
            for path in sorted((folder / "language").glob("*.json"))
        }
    except (OSError, ValueError):
        return ["a language file cannot be read"]
    base = packs.get(BASE_LANGUAGE)
    if not isinstance(base, dict) or not base:
        return [f"language/{BASE_LANGUAGE} is missing or empty"]
    out = []
    for name, pack in packs.items():
        words = pack if isinstance(pack, dict) else {}
        empty = [k for k in base if not str(words.get(k) or "").strip()]
        if empty:
            out.append(f"language/{name} has no words for: {', '.join(sorted(empty))}")
    return out


def check(folder: Path) -> list[str]:
    try:
        body = _manifest(folder)
    except (OSError, ValueError):
        return ["the manifest cannot be read"]
    out = [f"{part} version is missing" for part in PARTS if not body["versions"].get(part)]
    if not str(body.get("test_group") or "").strip():
        out.append("the test group is missing")
    if body.get("release") != folder.name:
        out.append("the manifest names another release")
    found = _files(folder)
    for name, digest in body["files"].items():
        if not (folder / name).resolve().is_relative_to(folder.resolve()):
            out.append(f"{name} is outside the release folder")
        elif name not in found:
            out.append(f"{name} is missing")
        elif found[name] != digest:
            out.append(f"{name} was changed after the manifest was made")
    out += [f"{name} is not in the manifest" for name in found if name not in body["files"]]
    return out or _language_problems(folder)


def changed_parts(old: Path, new: Path) -> list[str]:
    before, after = _manifest(old)["versions"], _manifest(new)["versions"]
    return [part for part in PARTS if before.get(part) != after.get(part)]


def _received(root: Path, old: str | None, new: str) -> dict[str, Any]:
    folder = _folder(root, new)
    try:
        group = _manifest(folder)["test_group"]
    except (OSError, ValueError, KeyError):
        return {"changed": None, "test_group": None}
    try:
        changed = changed_parts(_folder(root, old), folder) if old else list(PARTS)
    except (OSError, ValueError):
        changed = None
    return {"changed": changed, "test_group": group}


def current(root: Path) -> dict[str, Any]:
    path = root / "current.json"
    if not path.exists():
        return {"release": None, "previous": None, "paused": False}
    return dict(json.loads(path.read_text("utf-8")))


def _switch(root: Path, state: dict[str, Any]) -> dict[str, Any]:
    draft = root / "current.json.tmp"
    with draft.open("w", encoding="utf-8") as handle:
        json.dump(state, handle)
        handle.flush()
        os.fsync(handle.fileno())
    os.replace(draft, root / "current.json")
    return state


def _log(root: Path, kind: str, actor: str, **detail: Any) -> None:
    get_ledger(root / "release-audit.jsonl").append(
        kind, {"actor": actor, "at": now_iso(), **detail}
    )


def history(root: Path) -> list[dict[str, Any]]:
    return get_ledger(root / "release-audit.jsonl").entries()


def _folder(root: Path, name: str) -> Path:
    if not _NAME.match(name):
        raise ReleaseRefused("the release name is not allowed")
    return root / "releases" / name


def activate(root: Path, name: str, actor: str) -> dict[str, Any]:
    folder, state = _folder(root, name), current(root)
    if state["paused"]:
        raise ReleaseRefused("releases are paused; review the last problem first")
    if state["release"] == name:
        return state
    problems = check(folder)
    if problems:
        _switch(root, {**state, "paused": True})
        _log(root, "release_refused", actor, release=name, problems=problems)
        raise ReleaseRefused("; ".join(problems))
    received = _received(root, state["release"], name)
    state = _switch(root, {"release": name, "previous": state["release"], "paused": False})
    _log(root, "release_activated", actor, **state, **received)
    return state


def pause(root: Path, actor: str, reason: str) -> dict[str, Any]:
    state = _switch(root, {**current(root), "paused": True})
    _log(root, "release_paused", actor, reason=reason, **state)
    return state


def resume(root: Path, actor: str, reason: str) -> dict[str, Any]:
    state = _switch(root, {**current(root), "paused": False})
    _log(root, "release_resumed", actor, reason=reason, **state)
    return state


def rollback(root: Path, actor: str, reason: str) -> dict[str, Any]:
    state = current(root)
    if not state["previous"]:
        raise ReleaseRefused("no earlier release to return to")
    problems = check(_folder(root, state["previous"]))
    if problems:
        raise ReleaseRefused("; ".join(problems))
    received = _received(root, state["previous"], state["release"])
    back = _switch(root, {"release": state["previous"], "previous": None, "paused": True})
    _log(
        root, "release_rolled_back", actor, reason=reason, left=state["release"], **back, **received
    )
    return back


def view() -> dict[str, Any]:
    root = data_path("release")
    if not root.exists():
        return {"state": "off", "reason": "no_release_recorded", "rows": []}
    state = current(root)
    return {
        "current": state["release"],
        "paused": state["paused"],
        "rows": [
            {
                "event": entry["kind"],
                **{
                    k: entry["payload"].get(k)
                    for k in (
                        "at",
                        "actor",
                        "release",
                        "left",
                        "reason",
                        "problems",
                        "changed",
                        "test_group",
                    )
                },
            }
            for entry in reversed(history(root)[-HISTORY_ROWS:])
        ],
    }
