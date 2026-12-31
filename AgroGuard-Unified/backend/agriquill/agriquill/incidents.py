from __future__ import annotations

import json
import sqlite3
from collections.abc import Callable, Iterable, Mapping
from datetime import UTC, datetime, timedelta
from typing import Any

from . import farmers, followups, jobs, live, obs, outages, release, reports, telemetry
from .config import get_settings
from .ledger import get_ledger
from .store import RecordCache, RecordConflict, now_iso, record_id

_STORE = RecordCache("contracts.sqlite")
METRIC = "water_depth_cm"
HISTORY_DAYS = 90
SHARED_WINDOW = timedelta(hours=2)
GAP_WINDOW = timedelta(hours=72)
REJECTED_DAYS = 7
REJECTED_LIMIT = 100
SENSOR_KINDS = ("shared_sensor_failure", "sensor_failure")
TASK = {
    "shared_sensor_failure": "Check the water sensor",
    "sensor_failure": "Check the water sensor",
    "low_water_confirmed": "Check the water level",
    "low_water_unconfirmed": "Measure the water level by hand",
}
SERVICE_USE = {
    "gfw_forest": "forest checks",
    "global_fishing_watch": "vessel checks",
    "gleam": "satellite soil moisture",
    "sitecontext_open_meteo": "weather and rain history",
    "sitecontext_overpass": "roads and buildings near a farm",
    "sitecontext_soilgrids": "soil estimates",
}


class NotReviewer(PermissionError):
    pass


class UnknownCase(LookupError):
    pass


def _now() -> datetime:
    return datetime.now(UTC)


def _seen(row: Mapping[str, Any]) -> datetime:
    return datetime.fromisoformat(row["observed_at"])


def _fresh(row: Mapping[str, Any], now: datetime) -> bool:
    hours = telemetry.STALE_AFTER_H.get(row["source"].split(":")[0], 24.0)
    return now - _seen(row) <= timedelta(hours=hours)


def _last(device: str, by_hand: bool, since: datetime, limit: int) -> list[dict[str, Any]]:
    match = "LIKE" if by_hand else "NOT LIKE"
    args = (device, METRIC, since.isoformat(), limit)
    conn, lock = telemetry._conn()
    with lock:
        rows = conn.execute(
            "SELECT value, source, observed_at FROM readings WHERE device_id=? AND metric=? "
            f"AND observed_at>=? AND source {match} 'manual%' ORDER BY observed_at DESC LIMIT ?",
            args,
        ).fetchall()
        sent = conn.execute(
            "SELECT payload FROM field_readings WHERE device_id=? AND metric=? AND observed_at>=? "
            f"AND json_extract(payload,'$.source') {match} 'manual%' "
            "ORDER BY observed_at DESC, rowid DESC LIMIT ?",
            args,
        ).fetchall()
    found = [dict(r) for r in reversed(rows)] + [json.loads(r["payload"]) for r in reversed(sent)]
    return sorted(found, key=lambda r: r["observed_at"])[-limit:]


def _device_state(device: str, now: datetime) -> dict[str, Any]:
    since = now - timedelta(days=HISTORY_DAYS)
    sensed = _last(device, False, since, telemetry.STUCK_READINGS)
    manual = _last(device, True, now - timedelta(hours=telemetry.STALE_AFTER_H["manual"]), 1)
    values = [r["value"] for r in sensed]
    stuck = len(values) == telemetry.STUCK_READINGS and max(values) - min(values) < 0.05
    problem = None
    if sensed and not _fresh(sensed[-1], now):
        problem = "silent"
    elif stuck:
        problem = "stuck"
    return {
        "sensed": sensed[-1] if sensed else None,
        "manual": manual[-1] if manual else None,
        "manual_fresh": bool(manual) and _fresh(manual[-1], now),
        "sensor_ok": bool(sensed) and problem is None,
        "sensor_problem": problem,
    }


def water_devices() -> list[tuple[str, str, float]]:
    fallback = farmers.resolve_thresholds()["awd_safe_depth_cm"]
    out = set()
    for farm_id in reports.enrolled():
        loaded = live.load(farm_id)
        spec = loaded[1]["contract"] if loaded else None
        if spec is None:
            continue
        terms = spec["farm"]["terms"]
        floor = (terms.get("hydrology") or {}).get("trigger_cm")
        for block in (terms, *(p["terms"] for p in spec["parcels"])):
            for metric, device in block.get("sensors", {}).items():
                if telemetry.ALIASES.get(metric, metric) == METRIC:
                    out.add((farm_id, device, fallback if floor is None else floor))
    return sorted(out)


def _signal(
    kind: str, source: str | None, members: Iterable[tuple[str, str]], since: datetime
) -> dict[str, Any]:
    farms: dict[str, list[str]] = {}
    for farm_id, device in sorted(members):
        farms.setdefault(farm_id, []).append(device)
    return {
        "id": record_id(kind, since.isoformat(), json.dumps(farms, sort_keys=True)),
        "kind": kind,
        "source": source,
        "since": since.isoformat(),
        "farms": [{"farm_id": f, "devices": d} for f, d in farms.items()],
    }


def _low_water(state: Mapping[str, Any], floor: float) -> tuple[str, datetime] | None:
    sensed, manual = state["sensed"], state["manual"]
    sensor_low = state["sensor_ok"] and sensed["value"] < floor
    if state["manual_fresh"]:
        sensor_newer = state["sensor_ok"] and _seen(sensed) > _seen(manual)
        if manual["value"] < floor and (sensor_low or not sensor_newer):
            return "low_water_confirmed", _seen(manual)
        if manual["value"] >= floor and not (sensor_low and sensor_newer):
            return None
    return ("low_water_unconfirmed", _seen(sensed)) if sensor_low else None


def signals() -> list[dict[str, Any]]:
    now = _now()
    out: list[dict[str, Any]] = []
    silent: dict[str, list[tuple[datetime, str, str]]] = {}
    for farm_id, device, floor in water_devices():
        state = _device_state(device, now)
        last = state["sensed"]
        if state["sensor_problem"] == "silent":
            silent.setdefault(last["source"], []).append((_seen(last), farm_id, device))
        elif state["sensor_problem"]:
            out.append(_signal("sensor_failure", last["source"], [(farm_id, device)], _seen(last)))
        low = _low_water(state, floor)
        if low:
            out.append(_signal(low[0], None, [(farm_id, device)], low[1]))
    for source, rows in silent.items():
        rows.sort()
        while rows:
            start = rows[0][0]
            group = [r for r in rows if r[0] - start <= SHARED_WINDOW]
            rows = rows[len(group) :]
            shared = len({r[2] for r in group}) > 1
            kind = "shared_sensor_failure" if shared else "sensor_failure"
            out.append(_signal(kind, source, [r[1:] for r in group], start))
    return sorted(out, key=lambda s: (s["kind"], s["since"], s["id"]))


def _log(event: str, case: Mapping[str, Any], actor: str) -> None:
    get_ledger(get_settings().ledger_path).append(
        "field_incident",
        {"case": case["id"], "event": event, "actor": actor, "revision": case["revision"]},
    )


def _entry(event: str, actor: str, note: str | None = None) -> dict[str, Any]:
    return {"at": now_iso(), "event": event, "actor": actor, "note": note}


def _devices(farms: Iterable[Mapping[str, Any]]) -> set[str]:
    return {device for farm in farms for device in farm["devices"]}


def _merge(old: dict[str, Any], signal: Mapping[str, Any], actor: str) -> dict[str, Any] | None:
    known = {f["farm_id"]: set(f["devices"]) for f in old["farms"]}
    if _devices(signal["farms"]) <= _devices(old["farms"]):
        return None
    for farm in signal["farms"]:
        known[farm["farm_id"]] = known.get(farm["farm_id"], set()) | set(farm["devices"])
    return {
        **old,
        "revision": old["revision"] + 1,
        "farms": [{"farm_id": f, "devices": sorted(d)} for f, d in sorted(known.items())],
        "timeline": [*old["timeline"], _entry("farms_added", actor)],
    }


def _sent(case: Mapping[str, Any]) -> dict[str, dict[str, str]]:
    devices = {farm["farm_id"]: farm["devices"] for farm in case["farms"]}
    return {
        farm: dict(ids) if isinstance(ids, dict) else dict.fromkeys(devices.get(farm, ()), ids)
        for farm, ids in case["followups"].items()
    }


def _issue(case: dict[str, Any]) -> dict[str, Any]:
    issued = _sent(case)
    for farm in case["farms"]:
        farm_id = farm["farm_id"]
        known = issued.setdefault(farm_id, {})
        new = [d for d in farm["devices"] if d not in known]
        if not new:
            continue
        row = followups.report(
            farm_id,
            {
                "id": record_id(case["id"], farm_id, *new),
                "paddy_id": None,
                "title": f"{TASK[case['kind']]}: {', '.join(new)}"[:200],
                "reason": "other",
                "note": "",
                "reported_at": now_iso(),
            },
            "IT",
        )
        known.update(dict.fromkeys(new, row["id"]))
    if issued == case["followups"]:
        return case

    def keep(old: dict[str, Any]) -> dict[str, Any]:
        stored = _sent(old)
        for farm_id, ids in issued.items():
            stored[farm_id] = {**ids, **stored.get(farm_id, {})}
        return {**old, "followups": stored}

    saved, _ = _STORE.update("incident", case["id"], keep, "agriquill:incident")
    return dict(saved)


def open_case(signal_id: str, reviewer: str, actor: str, reviewers: set[str]) -> dict[str, Any]:
    if reviewer not in reviewers:
        raise ValueError("choose an IT account as reviewer")
    signal = next((s for s in signals() if s["id"] == signal_id), None)
    if signal is None:
        raise UnknownCase("this alert is no longer active")
    wanted, event = _devices(signal["farms"]), None
    with _STORE.transaction() as tx:
        case = next(
            (
                c
                for c in tx.items("incident")
                if c["status"] == "open"
                and c["kind"] == signal["kind"]
                and _devices(c["farms"]) & wanted
            ),
            None,
        )
        if case is None:
            event = "opened"
            case = {
                **signal,
                "id": record_id("incident", signal_id, now_iso()),
                "status": "open",
                "revision": 1,
                "reviewer": reviewer,
                "opened_at": now_iso(),
                "followups": {},
                "timeline": [_entry("opened", actor)],
            }
        else:
            merged = _merge(case, signal, actor)
            if merged is not None:
                case, event = merged, "farms_added"
        if event:
            tx.put("incident", case["id"], case, "agriquill:incident")
    if event:
        _log(event, case, actor)
    return _view(_issue(case))


def _view(case: Mapping[str, Any]) -> dict[str, Any]:
    replies = {}
    timeline = list(case["timeline"])
    issued = _sent(case)
    for farm in sorted(case["farms"], key=lambda f: str(f["farm_id"])):
        farm_id = farm["farm_id"]
        sent = issued.get(farm_id, {})
        wanted = set(sent.values())
        rows = [r for r in followups.listing(farm_id) if r["id"] in wanted]
        states = {r["status"] for r in rows}
        if len(rows) < len(wanted) or not set(farm["devices"]) <= set(sent):
            states.add("missing")
        replies[farm_id] = {
            "status": next(s for s in ("missing", "open", "done") if s in states),
            "evidence": "; ".join(r["evidence"] for r in rows if r["evidence"]) or None,
        }
        timeline += [
            {
                "at": r["resolved_at"],
                "event": "farm_replied",
                "actor": farm_id,
                "note": r["evidence"],
            }
            for r in rows
            if r["resolved_at"]
        ]
    return {**case, "followups": replies, "timeline": sorted(timeline, key=lambda t: t["at"])}


def _change(
    case_id: str, event: str, actor: str, fn: Callable[[dict[str, Any]], dict[str, Any]]
) -> dict[str, Any]:
    with _STORE.transaction() as tx:
        old = tx.get("incident", case_id)
        if old is None:
            raise UnknownCase("case not found")
        if old["status"] != "open":
            raise RecordConflict("this case is already closed")
        case = {**fn(old), "revision": old["revision"] + 1}
        tx.put("incident", case_id, case, "agriquill:incident")
    _log(event, case, actor)
    return _view(case)


def assign_reviewer(
    case_id: str, reviewer: str, revision: int, actor: str, reason: str, reviewers: set[str]
) -> dict[str, Any]:
    if reviewer not in reviewers:
        raise ValueError("choose an IT account as reviewer")

    def move(old: dict[str, Any]) -> dict[str, Any]:
        if old["revision"] != revision:
            raise RecordConflict("this case changed, load it again")
        entry = _entry("reviewer_changed", actor, reason)
        return {**old, "reviewer": reviewer, "timeline": [*old["timeline"], entry]}

    return _change(case_id, "reviewer_changed", actor, move)


def _proven(kind: str, device: str, floor: float | None, opened: datetime, now: datetime) -> bool:
    state = _device_state(device, now)
    if kind in SENSOR_KINDS:
        return bool(state["sensor_ok"] and _seen(state["sensed"]) >= opened)
    row = state["manual"]
    if floor is None or not state["manual_fresh"] or _seen(row) < opened:
        return False
    return bool(row["value"] >= floor and _low_water(state, floor) is None)


def _unproven(case: Mapping[str, Any]) -> list[str]:
    now, opened = _now(), datetime.fromisoformat(case["opened_at"])
    floors = {device: floor for _, device, floor in water_devices()}
    return [
        farm["farm_id"]
        for farm in case["farms"]
        if not all(_proven(case["kind"], d, floors.get(d), opened, now) for d in farm["devices"])
    ]


def resolve(case_id: str, actor: str, note: str) -> dict[str, Any]:
    found = _STORE.get("incident", case_id)
    if found is None:
        raise UnknownCase("case not found")
    before = found["payload"]
    waiting = _unproven(before)

    def close(old: dict[str, Any]) -> dict[str, Any]:
        if old["reviewer"] != actor:
            raise NotReviewer("only the assigned reviewer can close this case")
        if old["revision"] != before["revision"]:
            raise RecordConflict("this case changed, load it again")
        if waiting:
            raise RecordConflict(f"no newer good reading from {', '.join(waiting)}")
        entry = _entry("resolved", actor, note)
        return {**old, "status": "resolved", "timeline": [*old["timeline"], entry]}

    return _change(case_id, "resolved", actor, close)


def cases() -> list[dict[str, Any]]:
    rows = _STORE.items("incident")
    rows.sort(key=lambda c: (c["status"] == "open", c["opened_at"]), reverse=True)
    return [_view(c) for c in rows]


def feed_rows() -> list[dict[str, Any]]:
    now = _now()
    out = []
    for farm_id, device, _ in water_devices():
        last = telemetry.latest(device, METRIC)
        if last is None or not _fresh(last, now):
            out.append(
                {
                    "farm_id": farm_id,
                    "device": device,
                    "state": "stale" if last else "never_received",
                    "last_seen": last["observed_at"] if last else None,
                }
            )
    return out


def gap_rows() -> list[dict[str, Any]]:
    now = _now()
    out = []
    for farm_id, device, _ in water_devices():
        sent = [
            r["observed_at"]
            for r in telemetry.series(device, METRIC, (now - GAP_WINDOW).isoformat())
            if r["source"].startswith("lorawan")
        ]
        if not sent:
            continue
        seen = telemetry.report_gaps(device, METRIC, datetime.fromisoformat(sent[0]), now)
        if seen["gaps"]:
            longest = max(seen.pop("gaps"), key=lambda g: g["missing"])
            out.append({"farm_id": farm_id, "device": device, **seen, "longest": longest})
    return out


def rejected_rows() -> list[dict[str, Any]]:
    since = (_now() - timedelta(days=REJECTED_DAYS)).isoformat()
    owners = live.device_owners()
    conn, lock = telemetry._conn()
    with lock:
        rows = conn.execute(
            "SELECT event, receipt FROM field_receipts "
            "WHERE json_array_length(receipt,'$.rejected')>0 "
            "AND json_extract(receipt,'$.accepted_at')>=? "
            "ORDER BY json_extract(receipt,'$.accepted_at') DESC LIMIT ?",
            (since, REJECTED_LIMIT),
        ).fetchall()
    out = []
    for row in rows:
        receipt = json.loads(row["receipt"])
        fields = {telemetry.ALIASES.get(r["field"], r["field"]) for r in receipt["rejected"]}
        out.append(
            {
                "reference": record_id(row["event"]),
                "farm_id": next(iter(sorted(owners.get(receipt["device_id"], ()))), None),
                "device": receipt["device_id"],
                "at": receipt["accepted_at"],
                "fields": sorted(f if f in telemetry.METRICS else "unknown_field" for f in fields),
                "partly_saved": bool(receipt["stored"]),
            }
        )
    return out


def _refused() -> int:
    return sum(
        r["errors_4xx"]
        for r in obs.routes()
        if "/telemetry/" in r["route"] and r["method"] in {"POST", "PUT"}
    )


def _audits_waiting() -> int:
    conn, lock = telemetry._conn()
    with lock:
        return int(conn.execute("SELECT COUNT(*) FROM audit_work").fetchone()[0])


def _section(read: Callable[[], dict[str, Any]]) -> dict[str, Any]:
    try:
        return {"state": "ok", "reason": None, "rows": [], **read()}
    except (OSError, sqlite3.Error, ValueError, KeyError, TypeError) as exc:
        return {"state": "unavailable", "reason": type(exc).__name__, "rows": []}


def _market() -> dict[str, Any]:
    if not get_settings().farm_market_enabled:
        return {"state": "off", "reason": "market_switched_off"}
    _STORE.get("listing", "")
    return {}


def recovery(breakers: Iterable[Any]) -> dict[str, Any]:
    return {
        "checked_at": now_iso(),
        "market": _section(_market),
        "services": [
            {"name": b.name, "affects": SERVICE_USE.get(b.name, b.name), **b.state()}
            for b in breakers
        ],
        "uploads": {"outages": [], "photos_waiting": [], **_section(outages.view)},
        "feeds": _section(lambda: {"rows": feed_rows()}),
        "gaps": _section(lambda: {"rows": gap_rows(), "every_min": telemetry.REPORT_EVERY_S // 60}),
        "rejected": _section(
            lambda: {
                "rows": rejected_rows(),
                "refused_since_start": _refused(),
                "audits_waiting": _audits_waiting(),
            }
        ),
        "jobs": _section(lambda: {"rows": jobs.problems()}),
        "releases": {"current": None, "paused": False, **_section(release.view)},
    }
