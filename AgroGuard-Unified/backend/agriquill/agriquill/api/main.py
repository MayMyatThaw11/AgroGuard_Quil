from __future__ import annotations

import asyncio
import base64
import binascii
import csv
import hashlib
import hmac
import json
import logging
import math
import re
import sqlite3
import tempfile
import time
import uuid
import zipfile
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any, Literal, NamedTuple

from fastapi import APIRouter, Body, Depends, FastAPI, Header, HTTPException, Query, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, Response
from pydantic import AwareDatetime, BaseModel, Field, model_validator
from starlette.exceptions import HTTPException as StarletteHTTPException

from .. import (
    agronomy,
    assignments,
    cache,
    certificates,
    contract,
    crops,
    cropvalue,
    dsl,
    entitlements,
    evidence,
    evidence_pack,
    fleet,
    floods,
    flows,
    followups,
    fumigation,
    harvest_score,
    harvests,
    jobs,
    knowledge,
    live,
    lots,
    market,
    market_api,
    ml,
    modelcard,
    obs,
    onboard,
    ops,
    pending,
    personas,
    planner_api,
    producers,
    safety,
    season_run,
    seasons,
    sim,
    sitecontext,
    sites,
    telemetry,
    twin,
    vault,
)
from ..config import Settings, get_settings
from ..data import (
    chirps,
    ecocrop,
    fao_pack,
    gfw_forest,
    gfw_marine,
    gleam,
    nasapower,
    pinksheet,
    regions,
    rivers,
)
from ..data.soil import fetch_soil
from ..data.weather import fetch_current, fetch_weather, issued_rain
from ..ledger import Ledger, get_ledger
from ..store import RecordConflict, latest_local_date
from . import admin, benchmarks, comparison, water_replay


def _ledger() -> Ledger:
    return get_ledger(get_settings().ledger_path)


ROLES = frozenset({"crew", "manager", "buyer"})


class Caller(NamedTuple):
    name: str | None
    roles: frozenset[str]
    farms: frozenset[str] | None = None
    account: str | None = None
    buyer_kind: str | None = None
    revision: int | None = None


User = tuple[str, str, frozenset[str], frozenset[str] | None]


def parse_users(raw: str) -> list[User]:
    users: list[User] = []
    for entry in (e.strip() for e in raw.split(";")):
        if not entry:
            continue
        parts = [p.strip() for p in entry.split(":")]
        if len(parts) not in (3, 4) or not parts[0] or not parts[1]:
            raise ValueError("each user is name:code:roles[:farm1,farm2]")
        roles = frozenset(r.strip() for r in parts[2].split(",")) & (ROLES | {"it", "farmer"})
        farms = None
        if len(parts) == 4 and parts[3] != "*":
            farms = frozenset(f.strip() for f in parts[3].split(",") if f.strip())
        users.append((parts[0], parts[1], roles, farms))
    return users


def _user_entries(settings: Settings) -> str:
    sources = [settings.users]
    if settings.is_development:
        sources.append(settings.builtin_user)
    return ";".join(s.get_secret_value() for s in sources if s)


def require_sign_in_configured(settings: Settings) -> None:
    """Refuse to serve outside development with no way to sign in.

    The alternative is an open API that treats every request as a full-access caller.
    """
    if settings.is_development:
        return
    if settings.write_token is None and not _user_entries(settings):
        raise RuntimeError(
            f"AGRIQUILL_ENVIRONMENT is {settings.environment!r} and no sign-in is configured. "
            "Set AGRIQUILL_USERS (or AGRIQUILL_WRITE_TOKEN), or set "
            "AGRIQUILL_ENVIRONMENT=development for local use."
        )


def _same(given: str | None, expected: str) -> bool:
    return given is not None and hmac.compare_digest(given.encode(), expected.encode())


def _agroguard_caller(authorization: str | None) -> Caller | None:
    secret = get_settings().agroguard_jwt_secret
    scheme, _, bearer = (authorization or "").partition(" ")
    if secret is None or scheme.lower() != "bearer" or not bearer:
        return None
    try:
        claims = entitlements.verify_claims(bearer.strip(), secret.get_secret_value())
    except HTTPException:
        return None
    name = str(claims.get("name") or f"agroguard-user-{claims['sub']}")
    role = claims.get("role")
    account = f"ag:{claims['sub']}"
    if role == "dev":
        return Caller(name, ROLES, None, account, "cooperative")
    roles = frozenset({"buyer"}) if role == "buyer" else frozenset({"crew"})
    kind = claims.get("buyer_kind") if "buyer" in roles else None
    return Caller(name, roles, frozenset(), account, kind)


def _farmer_accounts(users: list[User]) -> dict[str, dict[str, Any]]:
    if len({u[0].casefold() for u in users}) != len(users) or len({u[1] for u in users}) != len(
        users
    ):
        raise HTTPException(status_code=503, detail="ambiguous named accounts")
    settings = get_settings()
    roster = {
        name: next(iter(farms)) if farms and len(farms) == 1 else None
        for name, _, roles, farms in users
        if "farmer" in roles
        or (
            not settings.is_development
            and farms is not None
            and roles.intersection({"crew", "manager"})
        )
    }
    if not roster and not (Path(settings.data_dir) / "assignments.sqlite").exists():
        return {}
    return assignments.sync(roster)


def _eligible_farm(farm: str | None) -> bool:
    if not farm or farm in _public_farms() or farm in live.SEEDS:
        return False
    loaded = live.load(farm)
    return bool(loaded and loaded[1]["is_valid"])


def _reader(
    token: str | None = Header(None, alias="X-AgriQuill-Write-Token"),
    authorization: str | None = Header(None),
    producer_token: str | None = Header(None, alias="X-AgriQuill-Producer-Token"),
) -> Caller | None:
    settings = get_settings()
    try:
        users = parse_users(_user_entries(settings))
    except ValueError as exc:
        raise HTTPException(
            status_code=500, detail="AGRIQUILL_USERS or AGRIQUILL_BUILTIN_USER is malformed"
        ) from exc
    farmers = _farmer_accounts(users)
    for name, code, roles, farms in users:
        if _same(token, code):
            if name.casefold() in farmers:
                row = farmers[name.casefold()]
                assigned = row["farm"]
                farms = frozenset({assigned}) if _eligible_farm(assigned) else frozenset()
                roles = (roles - {"buyer", "it"}) | {"crew", "farmer"}
                return Caller(name, roles, farms, row["id"], revision=row["revision"])
            elif roles == {"buyer"}:
                farms = frozenset()
            elif "manager" in roles and farms is None and "it" not in roles:
                roles = roles | {"buyer"}
            kind = "cooperative" if "buyer" in roles and roles != {"buyer"} else None
            return Caller(name, roles, farms, f"code:{name}", kind)
    shared = settings.write_token
    if shared is not None and _same(token, shared.get_secret_value()):
        return Caller(None, ROLES)
    signed_in = _agroguard_caller(authorization)
    if signed_in is not None:
        return signed_in
    if producer_token:
        device = producers.account_for_token(producer_token)
        if device is None:
            raise HTTPException(status_code=401, detail="this phone's farm key is not valid")
        return Caller(None, frozenset({"crew"}), frozenset(), device)
    if shared is None and not users:
        if not settings.is_development:
            # Startup refuses this state; guard anyway so a runtime change can't open the API.
            raise HTTPException(status_code=503, detail="server sign-in is not configured")
        return Caller(None, ROLES)
    if token is None:
        return None
    raise HTTPException(status_code=401, detail="this action needs the farm write token")


_READER = Depends(_reader)


def _caller(caller: Caller | None = _READER) -> Caller:
    if caller is None:
        raise HTTPException(status_code=401, detail="this action needs the farm write token")
    return caller


_CALLER = Depends(_caller)


def _public_farms() -> set[str]:
    return {f.strip() for f in get_settings().public_farms.split(",") if f.strip()}


def _all_farms(caller: Caller | None) -> bool:
    return caller is not None and caller.farms is None


def visible(caller: Caller | None, farm_id: str) -> bool:
    if caller and ("farmer" in caller.roles or caller.roles == {"buyer"}):
        return caller.farms is not None and farm_id in caller.farms
    if _all_farms(caller) or farm_id in _public_farms():
        return True
    return caller is not None and caller.farms is not None and farm_id in caller.farms


def _denied(caller: Caller | None, farm_id: str) -> HTTPException:
    if caller is None:
        return HTTPException(status_code=401, detail=f"sign in to see farm {farm_id}")
    return HTTPException(
        status_code=403, detail=f"this access code has no access to farm {farm_id}"
    )


def _see(caller: Caller | None, farm_id: str) -> None:
    if not visible(caller, farm_id):
        raise _denied(caller, farm_id)


def _own(caller: Caller, farm_id: str) -> None:
    if caller.farms is not None and farm_id not in caller.farms:
        raise _denied(caller, farm_id)


def _device_farms(device_id: str) -> set[str]:
    return live.device_owners().get(device_id, set())


def _crew(caller: Caller = _CALLER) -> Caller:
    if not caller.roles.intersection({"crew", "manager"}):
        raise HTTPException(status_code=403, detail=f"{caller.name} has no field role")
    return caller


def _manager(caller: Caller = _CALLER) -> Caller:
    if "manager" not in caller.roles:
        raise HTTPException(status_code=403, detail=f"{caller.name} does not have the manager role")
    return caller


def _named(caller: Caller, person: str) -> None:
    if caller.name is not None and caller.name.casefold() != person.strip().casefold():
        raise HTTPException(
            status_code=403, detail=f"this access code belongs to {caller.name}; enter that name"
        )


_AS_CREW = Depends(_crew)
_AS_MANAGER = Depends(_manager)
WRITE = [_CALLER]
MANAGER = [_AS_MANAGER]
_BREAKERS = (
    gfw_forest._BREAKER,
    gfw_marine._BREAKER,
    gleam._BREAKER,
    *sitecontext._BREAKERS.values(),
)
_JOBS: dict[str, dict[str, Any]] = {}
_JOB_OWNERS: dict[str, str | None] = {}
_TWIN_TASKS = twin.TaskStore()
_TASKS_BODY = Body(...)
_START = Query(...)
_END = Query(...)
_DAY = Query(..., alias="date")

router = APIRouter(prefix="/agriquill")


@router.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


def _seller_phone(caller: Caller) -> bool:
    return (caller.account or "").startswith("dev:")


@router.get("/auth/me")
async def auth_me(caller: Caller = _CALLER) -> dict[str, Any]:
    settings = get_settings()
    required = settings.write_token is not None or bool(_user_entries(settings))
    farms = sorted(caller.farms) if caller.farms is not None else None
    workspace, name = "unassigned", caller.name
    if _seller_phone(caller):
        workspace = "seller"
        name = next((p["name"] for p in producers.mine(caller.account or "")), None)
    elif caller.roles == {"buyer"}:
        workspace = "buyer"
    elif farms is not None and len(farms) == 1 and caller.roles.intersection({"crew", "manager"}):
        workspace = "farmer"
    elif farms is None and "it" in caller.roles:
        workspace = "it"
    elif (
        farms is None
        and settings.is_development
        and settings.builtin_user
        and any(
            caller.name == name
            for name, *_ in parse_users(settings.builtin_user.get_secret_value())
        )
    ):
        workspace = "training"
    return {
        "account": caller.account,
        "workspace": workspace,
        **({"buyer_kind": caller.buyer_kind} if workspace == "buyer" else {}),
        **({"assignment_revision": caller.revision} if caller.revision is not None else {}),
        "name": name,
        "roles": sorted(caller.roles),
        "farms": farms,
        "sign_in_required": required,
    }


def _it(caller: Caller = _CALLER) -> Caller:
    if "it" not in caller.roles or not caller.account or caller.farms is not None:
        raise HTTPException(403, "IT assignment permission required")
    return caller


_IT = Depends(_it)


async def _audit_review(
    caller: Caller | None, purpose: str, count: int, farm_id: str | None = None
) -> None:
    if not caller or "it" not in caller.roles:
        return
    actor = _it(caller).account
    payload = {"actor": actor, "purpose": purpose, "farm_id": farm_id, "rows": count}
    await asyncio.to_thread(_record_access, "it_review", payload)


def _record_access(kind: str, payload: dict[str, Any]) -> None:
    path = Path(get_settings().data_dir) / "access-audit.jsonl"
    try:
        get_ledger(path).append(kind, payload)
    except (OSError, sqlite3.Error, ValueError, TypeError) as exc:
        raise HTTPException(503, "IT review could not be recorded") from exc


def _audit_it_request(request: Request, caller: Caller) -> None:
    farm_id = request.path_params.get("farm_id") or request.query_params.get("farm_id")
    device_id = request.query_params.get("device_id")
    if device_id and not farm_id:
        farm_id = next(iter(_device_farms(device_id)), None)
    route = request.scope["route"].path.split("/agriquill", 1)[-1]
    _record_access(
        "it_access",
        {
            "actor": caller.account,
            "purpose": f"{request.method} {route}",
            "farm_id": farm_id,
            "device_id": device_id,
        },
    )


class AssignmentChange(BaseModel):
    farm_id: str | None = Field(max_length=100)
    expected_revision: int = Field(ge=1)
    reason: str = Field(min_length=1, max_length=300)


@router.get("/admin/assignments")
def account_assignments(caller: Caller = _IT) -> dict[str, Any]:
    rows = _farmer_accounts(parse_users(_user_entries(get_settings())))
    return {
        "accounts": [
            {
                "account": row["id"],
                "name": row["name"],
                "farm_id": row["farm"],
                "revision": row["revision"],
                "eligible": _eligible_farm(row["farm"]),
            }
            for row in rows.values()
        ]
    }


@router.get("/admin/assignments/{account}/history")
def assignment_history(account: str, caller: Caller = _IT) -> dict[str, Any]:
    return {"changes": assignments.history(account)}


@router.put("/admin/assignments/{account}")
def edit_assignment(account: str, req: AssignmentChange, caller: Caller = _IT) -> dict[str, Any]:
    if req.farm_id is not None and not _eligible_farm(req.farm_id):
        raise HTTPException(422, "select a registered private farm")
    try:
        revision = assignments.assign(
            account, req.farm_id, req.expected_revision, str(caller.account), req.reason
        )
    except assignments.Changed as exc:
        raise HTTPException(409, str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    return {"account": account, "farm_id": req.farm_id, "revision": revision}


def _people() -> list[dict[str, Any]]:
    users = parse_users(_user_entries(get_settings()))
    roster = _farmer_accounts(users)
    out = []
    for name, _, roles, farms in users:
        row = roster.get(name.casefold())
        if row is not None:
            linked = {row["farm"]} if _eligible_farm(row["farm"]) else set()
            out.append({"account": row["id"], "name": name, "farms": linked})
        elif farms and "it" not in roles and roles != {"buyer"}:
            out.append({"account": f"code:{name}", "name": name, "farms": set(farms)})
    return out


def _reviewers() -> set[str]:
    users = parse_users(_user_entries(get_settings()))
    return {f"code:{name}" for name, _, roles, farms in users if "it" in roles and farms is None}


@router.get("/data/health")
async def data_health() -> dict[str, Any]:
    return {breaker.name: breaker.state() for breaker in _BREAKERS}


@router.get("/metrics", dependencies=MANAGER)
async def metrics() -> dict[str, Any]:
    stats = getattr(cache, "stats", None)
    return {
        "uptime_s": obs.uptime_s(),
        "routes": obs.routes(),
        "outside_calls": obs.outside(),
        "breakers": {breaker.name: breaker.snapshot() for breaker in _BREAKERS},
        "cache": stats() if callable(stats) else None,
        "cache_reason": None if callable(stats) else "cache stats not available",
    }


@router.get("/territory-profile")
async def territory_profile(
    lat: float = Query(..., ge=-90, le=90), lon: float = Query(..., ge=-180, le=180)
) -> dict[str, Any]:
    started = time.perf_counter()
    try:
        soil, weather = await asyncio.gather(fetch_soil(lat, lon), fetch_weather(lat, lon))
    except Exception as exc:  # upstream outage surfaces as 502 with detail
        raise HTTPException(status_code=502, detail=f"upstream failed: {exc}") from exc
    elapsed_ms = round((time.perf_counter() - started) * 1000, 1)
    return {
        "location": {"latitude": lat, "longitude": lon, "country_code": "MM"},
        "soil_profile": soil,
        "weather_forecast": weather,
        "latency_ms": elapsed_ms,
        "cached_target_ms": 800,
    }


@router.get("/weather/now")
async def weather_now(
    lat: float = Query(..., ge=-90, le=90),
    lon: float = Query(..., ge=-180, le=180),
    caller: Caller = _CALLER,
) -> dict[str, Any]:
    return await asyncio.to_thread(fetch_current, lat, lon)


@router.get("/rivers/myanmar")
async def rivers_myanmar(caller: Caller = _CALLER) -> dict[str, Any]:
    return await asyncio.to_thread(rivers.outlook)


@router.get("/volcano/nearest")
async def volcano_nearest(
    lat: float = Query(..., ge=-90, le=90),
    lon: float = Query(..., ge=-180, le=180),
    caller: Caller = _CALLER,
) -> dict[str, Any]:
    return await asyncio.to_thread(sitecontext.volcano_near, lat, lon)


class LintReq(BaseModel):
    script_content: str


@router.post("/dsl/lint")
async def dsl_lint(req: LintReq) -> dict[str, Any]:
    return dsl.lint(req.script_content)


class SimReq(BaseModel):
    parcel_id: str = Field(min_length=1)
    engine: str = "analytic-logistic-fixture"
    simulation_days: int = Field(default=120, ge=1, le=365)
    management_override: dict[str, Any] | None = None


async def _farm_quota(
    req: SimReq, authorization: str | None = Header(None)
) -> entitlements.Reservation | None:
    return await entitlements.consume_farm(authorization, req.parcel_id)


_QUOTA = Depends(_farm_quota)


@router.post("/sim/run", status_code=202)
async def sim_run(
    req: SimReq,
    caller: Caller = _CALLER,
    quota: entitlements.Reservation | None = _QUOTA,
) -> dict[str, Any]:
    task_id = f"sim_task_{uuid.uuid4().hex[:12]}"
    started = time.perf_counter()
    try:
        result = sim.simulate(parcel_id=req.parcel_id, days=req.simulation_days)
    except Exception:
        await entitlements.release_farm(quota)
        raise
    elapsed_ms = round((time.perf_counter() - started) * 1000, 1)
    _JOBS[task_id] = {
        "task_id": task_id,
        "status": "COMPLETED",
        "result": result,
        "elapsed_ms": elapsed_ms,
        "design_target_ms": 250,
    }
    _JOB_OWNERS[task_id] = caller.account
    _ledger().append(
        "sim_run", {"task_id": task_id, "parcel_id": req.parcel_id, "days": req.simulation_days}
    )
    return {
        "task_id": task_id,
        "status": "COMPLETED",
        "check_status_url": f"/api/v1/agriquill/sim/status/{task_id}",
    }


@router.get("/sim/status/{task_id}")
async def sim_status(task_id: str, caller: Caller | None = _READER) -> dict[str, Any]:
    job = _JOBS.get(task_id)
    if job is None or _JOB_OWNERS.get(task_id) != (caller.account if caller else None):
        raise HTTPException(status_code=404, detail="Job not found")
    return job


class CropPredictReq(BaseModel):
    soil_ph: float = Field(ge=0.0, le=14.0)
    rainfall_mm: float = Field(ge=0.0, le=20000.0)
    temperature_c: float = Field(ge=-20.0, le=60.0)


@router.post("/ml/crop-predict")
async def ml_crop_predict(req: CropPredictReq) -> dict[str, Any]:
    try:
        return ml.crop_predict(req.soil_ph, req.rainfall_mm, req.temperature_c)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


class PlantRecommendReq(BaseModel):
    soil_ph: float = Field(ge=0.0, le=14.0)
    rainfall_mm: float = Field(ge=0.0, le=20000.0)
    temperature_c: float = Field(ge=-20.0, le=60.0)
    limit: int = Field(default=3, ge=1, le=10)


@router.post("/ml/plant-recommend")
async def ml_plant_recommend(req: PlantRecommendReq) -> dict[str, Any]:
    try:
        return ml.plant_recommend(req.soil_ph, req.rainfall_mm, req.temperature_c, limit=req.limit)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


class SnapshotReq(BaseModel):
    parcel_id: str = "field_01_paddy"
    day_index: int = Field(default=42, ge=1, le=120)
    season_days: int = Field(default=120, ge=1, le=365)
    scenario_id: str = "demo-awd-baseline"


@router.post("/sim/snapshot")
async def sim_snapshot(req: SnapshotReq) -> dict[str, Any]:
    return sim.build_simulation_snapshot(
        parcel_id=req.parcel_id,
        day_index=req.day_index,
        season_days=req.season_days,
        scenario_id=req.scenario_id,
    )


class ActuationReq(BaseModel):
    target: str = Field(pattern="^(drone|irrigation_valve|sluice_gate)$")
    wind_speed_ms: float | None = None
    declared_inputs: list[str] = []
    parcel_standard: str | None = None
    approval_pin: str | None = None
    operator_confirmed: bool = False
    challenge_token: str | None = None
    requested_minutes: float | None = None
    farm_id: str | None = Field(default=None, max_length=60)
    task_title: str | None = Field(default=None, max_length=300)
    paddy_id: str | None = Field(default=None, max_length=60)


@router.post("/actuation/approve")
async def actuation_approve(req: ActuationReq, caller: Caller = _AS_MANAGER) -> dict[str, Any]:
    if req.farm_id:
        _own(caller, req.farm_id)
    wind = req.wind_speed_ms
    live_wind = await asyncio.to_thread(live.fresh_wind, req.farm_id) if req.farm_id else None
    if live_wind is not None:
        wind = max(wind if wind is not None else 0.0, live_wind["value"])
    blocked = (
        await asyncio.to_thread(
            live.approval_block, req.farm_id, req.target, req.task_title, req.paddy_id
        )
        if req.farm_id
        else None
    )
    verdict = (
        {
            "status": "REJECTED",
            "target": req.target,
            "gatesPassed": [],
            "notes": [],
            "failure": blocked,
        }
        if blocked
        else safety.evaluate_actuation(
            req.target,
            wind_speed_ms=wind,
            declared_inputs=req.declared_inputs,
            standard=req.parcel_standard,
            approval_pin=req.approval_pin,
            operator_confirmed=req.operator_confirmed,
            challenge_token=req.challenge_token,
            requested_minutes=req.requested_minutes,
            rate_key=caller.name or "shared-token",
            farm_key=req.farm_id,
        )
    )
    failure = verdict["failure"]
    if failure and failure["code"] == safety.RATE_LIMITED:
        _ledger().append(
            "actuation_rate_limited",
            {
                "target": req.target,
                "caller": caller.name,
                **({"farm_id": req.farm_id} if req.farm_id else {}),
            },
        )
        raise HTTPException(
            status_code=429, detail=failure["detail"], headers={"Retry-After": "60"}
        )
    entry = _ledger().append(
        "actuation_evaluated",
        {
            "status": verdict["status"],
            "target": req.target,
            "failure": verdict["failure"],
            **({"farm_id": req.farm_id} if req.farm_id else {}),
        },
    )
    verdict["ledger_commit_hash"] = entry.hash
    verdict["wind_used"] = {
        "value_ms": wind,
        "source": "on-site anemometer (stricter of live and request)" if live_wind else "request",
        "anemometer": live_wind,
    }
    return verdict


def _entry_visible(caller: Caller | None, entry: dict[str, Any]) -> bool:
    farm_id = entry["payload"].get("farm_id")
    return _all_farms(caller) if farm_id is None else visible(caller, farm_id)


@router.get("/ledger")
async def ledger(caller: Caller | None = _READER) -> dict[str, Any]:
    if caller is None and not _public_farms():
        raise HTTPException(401, "sign in to view the ledger")
    chain = _ledger()
    entries = [e for e in chain.entries() if _entry_visible(caller, e)]
    await _audit_review(caller, "activity review", len(entries))
    return {"valid": chain.verify(), "head": chain.head_hash(), "entries": entries}


class EvidenceReq(BaseModel):
    evidence: dict[str, Any]


@router.post("/evidence/validate")
async def evidence_validate(req: EvidenceReq) -> dict[str, Any]:
    return evidence.validate_evidence(req.evidence)


class PassportReq(BaseModel):
    items: list[dict[str, Any]] = Field(default_factory=list)


@router.post("/evidence/passport")
async def evidence_passport(req: PassportReq) -> dict[str, Any]:
    return evidence.passport_status(req.items)


class EtoReq(BaseModel):
    tmax_c: float
    tmin_c: float
    rh_mean_pct: float = Field(ge=0.0, le=100.0)
    wind2_ms: float = Field(ge=0.0)
    solar_mj_m2_day: float = Field(ge=0.0)
    kc: float | None = Field(default=None, gt=0.0)
    elevation_m: float = Field(default=0.0, ge=-500.0, le=9000.0)
    latitude_deg: float = Field(default=0.0, ge=-90.0, le=90.0)
    day_of_year: int = Field(default=180, ge=1, le=366)


@router.post("/agronomy/eto")
async def agronomy_eto(req: EtoReq) -> dict[str, Any]:
    et0 = agronomy.fao56_eto(
        req.tmax_c,
        req.tmin_c,
        req.rh_mean_pct,
        req.wind2_ms,
        req.solar_mj_m2_day,
        elevation_m=req.elevation_m,
        latitude_rad=math.radians(req.latitude_deg),
        day_of_year=req.day_of_year,
    )
    out: dict[str, Any] = {
        "et0_mm_day": et0,
        "equation": "ETc=Kc x ETo (FAO-56)",
        "aquacrop": agronomy.aquacrop_stub_info(),
    }
    if req.kc is not None:
        out["etc_mm_day"] = agronomy.crop_etc(et0, req.kc)
    return out


@router.get("/ops/crops")
async def ops_crops(country: str | None = None, category: str | None = None) -> dict[str, Any]:
    try:
        items = crops.catalog(country=country, category=category)
    except KeyError as exc:
        raise HTTPException(status_code=422, detail=str(exc.args[0])) from exc
    return {
        "countries": crops.ASEAN_COUNTRIES,
        "categories": list(crops.CATEGORIES),
        "crops": items,
    }


class OpsPaddy(BaseModel):
    id: str = Field(min_length=1, max_length=64)
    crop_id: str
    stage: str
    days_since_planting: int = Field(ge=0, le=400)
    area_ha: float = Field(gt=0.0, le=500.0)
    water_depth_cm: list[float] = Field(min_length=7, max_length=400)
    ndvi: list[float] = Field(min_length=5, max_length=400)
    salinity_ds_m: list[float] = Field(default_factory=list, max_length=400)


class OpsWeatherDay(BaseModel):
    rain_mm: float = Field(ge=0.0, le=1000.0)
    temp_c: float = Field(ge=-20.0, le=60.0)
    rh_pct: float = Field(ge=0.0, le=100.0)
    wind_ms: float = Field(ge=0.0, le=80.0)


class OpsAsset(BaseModel):
    id: str = Field(min_length=1, max_length=32)
    kind: str = Field(pattern="^(pump|gate|sluice|drone|tractor|robot)$")
    label: str
    status: str
    serves: list[str] = Field(default_factory=list)


class OpsPlanReq(BaseModel):
    farm_id: str = Field(min_length=1)
    country: str = Field(min_length=2, max_length=2)
    standard: str | None = None
    start_date: date
    paddies: list[OpsPaddy] = Field(min_length=1, max_length=64)
    weather_history: list[OpsWeatherDay] = Field(min_length=7, max_length=400)
    weather_forecast: list[OpsWeatherDay] = Field(min_length=1, max_length=21)
    backtest_rain_issued: list[float] | None = Field(default=None, max_length=21)
    assets: list[OpsAsset] = Field(default_factory=list)
    threshold_overrides: dict[str, float] = Field(default_factory=dict)
    lat: float | None = Field(default=None, ge=-90, le=90)
    lon: float | None = Field(default=None, ge=-180, le=180)

    @model_validator(mode="after")
    def _location_pair(self) -> OpsPlanReq:
        if (self.lat is None) != (self.lon is None):
            raise ValueError("lat and lon must be sent together")
        return self


async def _issued_rain_for(payload: dict[str, Any]) -> dict[str, Any] | None:
    """Rain forecast issued before the backtest hold-out; history is taken to end the day before."""
    if payload["lat"] is None or payload.get("backtest_rain_issued") is not None:
        return None
    horizon = len(payload["weather_forecast"])
    cut = payload["start_date"] - timedelta(days=horizon + 1)
    found = await asyncio.to_thread(issued_rain, payload["lat"], payload["lon"], cut, horizon)
    if found["rain_mm"] is None:
        return {"missing": found["missing"]}
    payload["backtest_rain_issued"] = found["rain_mm"]
    return {"source": found["source"], "cut": found["cut"]}


@router.post("/ops/plan", dependencies=WRITE)
async def ops_plan(req: OpsPlanReq) -> dict[str, Any]:
    payload = req.model_dump()
    issued = await _issued_rain_for(payload)
    try:
        plan = await asyncio.to_thread(ops.build_plan, payload)
    except KeyError as exc:
        raise HTTPException(status_code=422, detail=str(exc.args[0])) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    if issued is not None:
        plan["forecast"]["issued_rain"] = issued
    location = {"lat": req.lat, "lon": req.lon} if req.lat is not None else None
    entry = _ledger().append(
        "ops_plan",
        {
            "farm_id": req.farm_id,
            "location": location,
            "method": plan["forecast"]["method"],
            "task_count": len(plan["tasks"]),
            "proposed_actuations": sum(1 for t in plan["tasks"] if t["actuation"]),
        },
    )
    return {**plan, "location": location, "ledger_commit_hash": entry.hash}


@router.get("/fleet/fields")
async def fleet_fields(
    limit: int = Query(100, ge=1, le=fleet.MAX_LIMIT),
    offset: int = Query(0, ge=0),
    region: str | None = Query(None, pattern="^(AY|BG|SG|MD|YG)$"),
    status: str | None = Query(None, pattern="^(ok|watch|alert|offline)$"),
    awd_safe_depth_cm: float | None = Query(None, ge=-30, le=-1),
) -> dict[str, Any]:
    overrides = {"awd_safe_depth_cm": awd_safe_depth_cm} if awd_safe_depth_cm is not None else None
    return fleet.list_fields(
        limit=limit, offset=offset, region=region, status=status, overrides=overrides
    )


@router.get("/farms")
async def twin_farms(count: int = Query(100, ge=1, le=twin.MAX_FARMS)) -> list[dict[str, Any]]:
    return twin.fixture(count)["farms"]


@router.get("/farms/{farm_id}")
async def twin_farm(farm_id: str) -> dict[str, Any]:
    data = twin.fixture(twin.MAX_FARMS)
    farm = next((f for f in data["farms"] if f["id"] == farm_id), None)
    if farm is None:
        raise HTTPException(status_code=404, detail=f"farm {farm_id} not found")
    return {**farm, "machines": [m for m in data["fleet"] if m["farmId"] == farm_id]}


class EcocropScreenReq(BaseModel):
    crop: str = Field(min_length=1, max_length=120)
    mean_temp_c: float | None = Field(None, ge=-60, le=60)
    annual_rain_mm: float | None = Field(None, ge=0, le=15000)
    elevation_m: float | None = Field(None, ge=-500, le=9000)
    soil_ph: float | None = Field(None, ge=0, le=14)


@router.get("/ecocrop/crops")
async def ecocrop_crops(
    q: str | None = Query(None, max_length=120), limit: int = Query(50, ge=1, le=500)
) -> dict[str, Any]:
    store = ecocrop.load()
    return {
        "source": store.get("source"),
        "retrieved_at": store.get("retrieved_at"),
        "crops": ecocrop.search(q, limit),
    }


@router.get("/ecocrop/crops/{key}")
async def ecocrop_crop(key: str) -> dict[str, Any]:
    crop = ecocrop.get(key)
    if crop is None:
        raise HTTPException(status_code=404, detail=f"crop {key} not in the local EcoCrop store")
    return crop


@router.post("/ecocrop/screen")
async def ecocrop_screen(req: EcocropScreenReq) -> dict[str, Any]:
    crop = ecocrop.get(req.crop)
    if crop is None:
        raise HTTPException(status_code=404, detail=f"crop {req.crop} not in the EcoCrop store")
    return ecocrop.screen(crop, req.model_dump(exclude={"crop"}))


@router.get("/fleet")
async def twin_fleet(count: int = Query(100, ge=1, le=twin.MAX_FARMS)) -> list[dict[str, Any]]:
    return twin.fixture(count)["fleet"]


@router.post("/tasks", dependencies=WRITE)
async def twin_post_tasks(body: Any = _TASKS_BODY) -> list[dict[str, Any]]:
    data = twin.fixture(twin.MAX_FARMS)
    farms = {f["id"]: f for f in data["farms"]}
    machines = {m["id"]: m for m in data["fleet"]}
    accepted, issues = twin.validate_tasks(body, farms, machines)
    if issues:
        raise HTTPException(status_code=422, detail=issues)
    recorded = _TWIN_TASKS.record(accepted, datetime.now(UTC))
    _ledger().append(
        "twin_tasks_recorded",
        {"count": len(recorded), "simulated": True, "actuation_emitted": False},
    )
    return recorded


class AgentEvidence(BaseModel):
    label: str = Field(min_length=1, max_length=80)
    value: str = Field(max_length=300)
    source: str = Field(min_length=1, max_length=160)


class AgentDecisionReq(BaseModel):
    proposal_id: str = Field(min_length=1, max_length=40)
    agent: str = Field(pattern="^(water|scout|protect|harvest|auditor)$")
    farm_id: str = Field(min_length=1, max_length=40)
    paddy_ids: list[str] = Field(default_factory=list, max_length=16)
    title: str = Field(min_length=1, max_length=200)
    action: str | None = Field(default=None, max_length=60)
    decision: str = Field(pattern="^(approved|rejected)$")
    decided_by: str = Field(min_length=1, max_length=80)
    task_ids: list[str] = Field(default_factory=list, max_length=64)
    evidence: list[AgentEvidence] = Field(default_factory=list, max_length=12)

    @model_validator(mode="after")
    def _named_person(self) -> AgentDecisionReq:
        if not self.decided_by.strip():
            raise ValueError("a named person must decide")
        return self


@router.post("/agents/decisions")
async def agent_decision(req: AgentDecisionReq, caller: Caller = _AS_MANAGER) -> dict[str, Any]:
    _own(caller, req.farm_id)
    entry = _ledger().append(
        "agent_decision",
        {**req.model_dump(), "signed_in_as": caller.name, "actuation_emitted": False},
    )
    return {"recorded": True, "ledger_commit_hash": entry.hash}


@router.get("/tasks")
async def twin_get_tasks(since: str | None = Query(None)) -> list[dict[str, Any]]:
    moment = twin.parse_iso(since) if since else None
    if since and moment is None:
        raise HTTPException(status_code=422, detail="since must be an ISO timestamp")
    return _TWIN_TASKS.since(moment)


def _run_view(caller: Caller | None, run: dict[str, Any] | None) -> dict[str, Any] | None:
    if run is None or run["job"] != jobs.WATCH_JOB or not isinstance(run.get("result"), dict):
        return run
    farms = {k: v for k, v in run["result"].items() if visible(caller, k)}
    return {**run, "result": farms}


@router.get("/jobs")
async def jobs_list(caller: Caller | None = _READER) -> dict[str, Any]:
    listed = [{**j, "last_run": _run_view(caller, j["last_run"])} for j in jobs.catalog()]
    return {"jobs": listed, "scheduler_interval_s": get_settings().job_interval_s}


@router.post("/jobs/{name}/run", status_code=202, dependencies=MANAGER)
async def jobs_run(name: str) -> dict[str, Any]:
    try:
        return jobs.start(name)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=f"unknown job {name}") from exc


@router.get("/jobs/status/{run_id}")
async def jobs_status(run_id: str, caller: Caller | None = _READER) -> dict[str, Any]:
    run = _run_view(caller, jobs.status(run_id))
    if run is None:
        raise HTTPException(status_code=404, detail="Job run not found")
    return run


@router.get("/faostat/qcl")
async def faostat_qcl(
    country: str = Query(..., min_length=2, max_length=60),
    item: str = Query(..., min_length=1, max_length=80),
    element: str | None = Query(None, max_length=60),
    year_from: int | None = Query(None, ge=1961, le=2100),
    year_to: int | None = Query(None, ge=1961, le=2100),
    live: bool = False,
) -> dict[str, Any]:
    try:
        return await asyncio.to_thread(
            fao_pack.faostat_qcl, country, item, element, year_from, year_to, live
        )
    except KeyError as exc:
        raise HTTPException(status_code=422, detail=str(exc.args[0])) from exc


@router.get("/fao/crop-calendar")
async def fao_crop_calendar(
    country: str = Query(..., min_length=2, max_length=60),
    crop: str | None = Query(None, max_length=60),
) -> dict[str, Any]:
    try:
        return await asyncio.to_thread(fao_pack.crop_calendar, country, crop)
    except KeyError as exc:
        raise HTTPException(status_code=422, detail=str(exc.args[0])) from exc


@router.get("/chirps/rainfall")
async def chirps_rainfall(
    lat: float = Query(..., ge=-50, le=50),
    lon: float = Query(..., ge=-180, le=180),
    start: date = _START,
    end: date = _END,
    step: str = Query("monthly", pattern="^(monthly|daily)$"),
) -> dict[str, Any]:
    try:
        return await asyncio.to_thread(chirps.rainfall, lat, lon, start, end, step)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/nasa-power/daily")
async def nasa_power_daily(
    lat: float = Query(..., ge=-90, le=90),
    lon: float = Query(..., ge=-180, le=180),
    start: date = _START,
    end: date = _END,
) -> dict[str, Any]:
    try:
        return await asyncio.to_thread(nasapower.daily, lat, lon, start, end)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/agronomy/et0")
async def agronomy_et0(
    lat: float = Query(..., ge=-90, le=90),
    lon: float = Query(..., ge=-180, le=180),
    day: date = _DAY,
) -> dict[str, Any]:
    return await asyncio.to_thread(nasapower.et0, lat, lon, day)


@router.get("/regions")
async def regions_list() -> dict[str, Any]:
    return await asyncio.to_thread(regions.listing)


@router.get("/regions/{town}")
async def regions_get(town: str) -> dict[str, Any]:
    out = await asyncio.to_thread(regions.get, town)
    if "built_at" not in out:
        raise HTTPException(status_code=404, detail=out["missing"][0]["reason"])
    return out


@router.get("/farms/{farm_id}/region")
async def farm_region(farm_id: str) -> dict[str, Any]:
    out = await asyncio.to_thread(regions.for_farm, farm_id)
    if "built_at" not in out:
        raise HTTPException(status_code=404, detail=out["missing"][0]["reason"])
    return out


@router.get("/gleam/stress")
async def gleam_stress(
    lat: float = Query(..., ge=-89.95, le=89.95),
    lon: float = Query(..., ge=-179.95, le=179.95),
    year: int | None = Query(None, ge=1980, le=2100),
) -> dict[str, Any]:
    try:
        return await asyncio.to_thread(gleam.stress, lat, lon, year)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/gleam/daily")
async def gleam_daily(
    lat: float = Query(..., ge=-89.95, le=89.95),
    lon: float = Query(..., ge=-179.95, le=179.95),
    start: date = _START,
    end: date = _END,
) -> dict[str, Any]:
    try:
        return await asyncio.to_thread(gleam.daily, lat, lon, start, end)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/gfw/forest-compliance")
async def gfw_forest_compliance(
    lat: float = Query(..., ge=-90, le=90),
    lon: float = Query(..., ge=-180, le=180),
    radius_km: float = Query(1.0, ge=0.05, le=25),
) -> dict[str, Any]:
    return await asyncio.to_thread(gfw_forest.compliance, lat, lon, radius_km)


@router.get("/gfw/datasets")
async def gfw_datasets(
    q: str = Query(..., min_length=2, max_length=80), limit: int = Query(10, ge=1, le=50)
) -> dict[str, Any]:
    return await asyncio.to_thread(gfw_forest.search_datasets, q, limit)


@router.get("/gfw/coastal-vessels")
async def gfw_coastal_vessels(
    lat: float = Query(..., ge=-90, le=90),
    lon: float = Query(..., ge=-180, le=180),
    radius_km: float = Query(20.0, ge=1, le=100),
    start: date | None = None,
    end: date | None = None,
) -> dict[str, Any]:
    try:
        return await asyncio.to_thread(gfw_marine.coastal_vessels, lat, lon, radius_km, start, end)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/gfw/vessels")
async def gfw_vessels(
    q: str = Query(..., min_length=2, max_length=80), limit: int = Query(10, ge=1, le=25)
) -> dict[str, Any]:
    return await asyncio.to_thread(gfw_marine.vessel_search, q, limit)


def _webhook_token(token: str | None, network: str) -> None:
    """Check the webhook token for one LoRaWAN network.

    Each network has its own token so a leak from one can't forge the other. The
    shared telemetry_webhook_token still works for a network with no token of its own.
    """
    settings = get_settings()
    expected = (
        settings.telemetry_ttn_token if network == "ttn" else settings.telemetry_chirpstack_token
    ) or settings.telemetry_webhook_token
    if expected is None:
        raise HTTPException(status_code=503, detail="telemetry webhook token is not configured")
    if token is None or not hmac.compare_digest(token, expected.get_secret_value()):
        raise HTTPException(status_code=401, detail="invalid telemetry token")


def _require_declared_device(device_id: str, caller: Caller | None = None) -> None:
    """Only sensors a farm contract declares may report, so a made-up ID can't write readings.

    The AgroGuard bridge is the one exception: its own sensors ("agroguard:<id>") are
    on no contract, and only the bridge user may report them.
    """
    if _device_farms(device_id):
        return
    settings = get_settings()
    if (
        caller is not None
        and caller.name == settings.bridge_user
        and device_id.startswith(settings.bridge_device_prefix)
    ):
        return
    raise HTTPException(
        status_code=403, detail=f"sensor {device_id} is not declared on any farm contract"
    )


def _ingest(parsed: tuple[str, str, dict[str, Any]], source: str, packet: Any) -> dict[str, Any]:
    _require_declared_device(parsed[0])
    try:
        device, stamp, values = parsed
        identity = [source, device, packet]
        key = hashlib.sha256(json.dumps(identity, sort_keys=True).encode()).hexdigest()
        return telemetry.ingest(device, stamp, values, source, event=key, submission_id=key)
    except telemetry.ReceiptConflict as exc:
        raise HTTPException(
            status_code=409, detail="uplink identity already used with different data"
        ) from exc
    except telemetry.TelemetryError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/telemetry/ttn")
async def telemetry_ttn(
    body: dict[str, Any] = _TASKS_BODY,
    token: str | None = Header(None, alias="X-AgriQuill-Token"),
) -> dict[str, Any]:
    _webhook_token(token, "ttn")
    try:
        parsed = telemetry.parse_ttn(body)
    except telemetry.TelemetryError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    message = body["uplink_message"]
    packet = [
        message.get("session_key_id"),
        message.get("f_cnt"),
        message.get("received_at") or parsed[1],
    ]
    return await asyncio.to_thread(_ingest, parsed, "lorawan:ttn", packet)


@router.post("/telemetry/chirpstack")
async def telemetry_chirpstack(
    body: dict[str, Any] = _TASKS_BODY,
    event: str = Query("up"),
    token: str | None = Header(None, alias="X-AgriQuill-Token"),
) -> dict[str, Any]:
    _webhook_token(token, "chirpstack")
    if event != "up":
        return {"ignored": event}
    try:
        parsed = telemetry.parse_chirpstack(body)
    except telemetry.TelemetryError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    packet = body.get("deduplicationId") or [parsed[1], body.get("fCnt")]
    return await asyncio.to_thread(_ingest, parsed, "lorawan:chirpstack", packet)


class ManualReadingReq(BaseModel):
    submission_id: str | None = Field(default=None, min_length=1, max_length=128)
    photo_pending: bool = False
    device_id: str = Field(min_length=1, max_length=120)
    observed_at: str = Field(min_length=10, max_length=40)
    values: dict[str, float] = Field(min_length=1, max_length=8)
    reporter: str = Field(min_length=1, max_length=80)
    photo_base64: str | None = Field(default=None, max_length=2_700_000)


class PhotoIdentity(BaseModel):
    submission_id: str = Field(min_length=1, max_length=128)
    device_id: str = Field(min_length=1, max_length=120)
    reporter: str = Field(min_length=1, max_length=80)


class FieldPhotoReq(PhotoIdentity):
    photo_base64: str = Field(min_length=1, max_length=2_700_000)


def _reading_event(req: ManualReadingReq | PhotoIdentity, caller: Caller) -> str:
    identity = [caller.account, req.reporter, req.device_id, req.submission_id]
    if caller.revision is not None:
        identity.extend([str(caller.revision), *sorted(caller.farms or ())])
    return hashlib.sha256(json.dumps(identity).encode()).hexdigest()


def _assigned_reporter(req: ManualReadingReq | PhotoIdentity, caller: Caller) -> str:
    if caller.revision is None or not caller.name or not req.submission_id:
        return req.reporter
    names = {
        reporter
        for event, reporter in telemetry.submission_reporters(req.submission_id, req.device_id)
        if reporter.strip().casefold() == caller.name.casefold()
        and _reading_event(req.model_copy(update={"reporter": reporter}), caller) == event
    }
    if len(names) > 1:
        raise telemetry.ReceiptConflict("multiple receipts for this submission, review required")
    return next(iter(names), caller.name)


def _manual_reading(req: ManualReadingReq, caller: Caller) -> dict[str, Any]:
    if req.photo_pending and (not req.submission_id or req.photo_base64):
        raise telemetry.TelemetryError("pending evidence needs a separate submission ID")
    evidence = None
    if req.photo_base64:
        try:
            photo = base64.b64decode(req.photo_base64, validate=True)
        except binascii.Error as exc:
            raise telemetry.TelemetryError("photo_base64 is not valid base64") from exc
        evidence = telemetry.save_photo(photo)
    return telemetry.ingest(
        req.device_id,
        req.observed_at,
        req.values,
        "manual",
        req.reporter,
        evidence,
        event=_reading_event(req, caller) if req.submission_id else None,
        submission_id=req.submission_id,
        photo_pending=req.photo_pending,
        assignment_revision=caller.revision,
    )


@router.post("/telemetry/readings")
async def telemetry_manual(req: ManualReadingReq, caller: Caller = _AS_CREW) -> dict[str, Any]:
    return await _field_submission(req, caller)


@router.put("/telemetry/readings/photo")
async def telemetry_binary_photo(
    request: Request,
    caller: Caller = _AS_CREW,
    submission: str = Header(alias="X-Submission", min_length=1, max_length=128),
    device: str = Header(alias="X-Device", min_length=1, max_length=120),
    digest: str = Header(alias="X-Digest", pattern="^sha256:[0-9a-f]{64}$"),
    total: int = Header(alias="X-Photo-Size", gt=0, le=telemetry.PHOTO_MAX_BYTES),
    offset: int = Header(alias="X-Photo-Offset", ge=0),
) -> dict[str, Any]:
    if caller.revision is None or not caller.name:
        raise HTTPException(403, "farmer assignment required")
    if request.headers.get("content-type") != "application/octet-stream":
        raise HTTPException(415, "binary photo required")
    content = bytearray()
    async for chunk in request.stream():
        if len(content) + len(chunk) > telemetry.CHUNK_BYTES:
            raise HTTPException(413, "photo chunk too large")
        content.extend(chunk)
    identity = PhotoIdentity(submission_id=submission, device_id=device, reporter=caller.name)

    def commit() -> dict[str, Any]:
        with assignments.authorize(caller.account, caller.revision):
            if not _device_farms(device).intersection(caller.farms or ()):
                raise HTTPException(403, "device not assigned")
            identity.reporter = _assigned_reporter(identity, caller)
            return telemetry.upload_photo(
                _reading_event(identity, caller), digest, total, offset, bytes(content)
            )

    try:
        return await asyncio.to_thread(commit)
    except assignments.Changed as exc:
        raise HTTPException(403, str(exc)) from exc
    except telemetry.ReceiptConflict as exc:
        raise HTTPException(409, str(exc)) from exc
    except telemetry.TelemetryError as exc:
        raise HTTPException(422, str(exc)) from exc


@router.post("/telemetry/readings/photo")
async def telemetry_photo(req: FieldPhotoReq, caller: Caller = _AS_CREW) -> dict[str, Any]:
    return await _field_submission(req, caller)


async def _field_submission(
    req: ManualReadingReq | FieldPhotoReq, caller: Caller
) -> dict[str, Any]:
    if not req.reporter.strip():
        raise HTTPException(status_code=422, detail="a named person must report the reading")
    _named(caller, req.reporter)
    await asyncio.to_thread(_require_declared_device, req.device_id, caller)
    if caller.farms is not None and not _device_farms(req.device_id) & caller.farms:
        raise HTTPException(
            status_code=403, detail=f"sensor {req.device_id} is not on a farm this code can use"
        )

    def commit() -> dict[str, Any]:
        with assignments.authorize(caller.account, caller.revision):
            req.reporter = _assigned_reporter(req, caller)
            if isinstance(req, FieldPhotoReq):
                photo = base64.b64decode(req.photo_base64, validate=True)
                return telemetry.attach_photo(_reading_event(req, caller), photo)
            if caller.revision is not None and not req.submission_id:
                raise telemetry.TelemetryError("submission ID required")
            return _manual_reading(req, caller)

    try:
        return await asyncio.to_thread(commit)
    except assignments.Changed as exc:
        raise HTTPException(403, str(exc)) from exc
    except binascii.Error as exc:
        raise HTTPException(status_code=422, detail="invalid photo encoding") from exc
    except telemetry.ReceiptConflict as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except telemetry.TelemetryError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/telemetry/latest")
async def telemetry_latest(
    device_id: str = Query(..., min_length=1, max_length=120),
    metric: str = Query(..., pattern="^[a-z_]{2,40}$"),
    caller: Caller | None = _READER,
) -> dict[str, Any]:
    if metric not in telemetry.METRICS:
        raise HTTPException(status_code=422, detail=f"unknown metric {metric}")
    if not _all_farms(caller):
        owners = await asyncio.to_thread(_device_farms, device_id)
        if not any(visible(caller, f) for f in owners):
            raise HTTPException(
                status_code=401 if caller is None else 403,
                detail=f"sensor {device_id} is not on a farm this code can see",
            )
    found = await asyncio.to_thread(telemetry.latest, device_id, metric)
    return {
        "reading": found,
        "missing": [] if found else [{"field": metric, "reason": "no reading"}],
    }


class ContractReq(BaseModel):
    text: str = Field(min_length=1, max_length=200_000)
    registered_by: str = Field(default="system", min_length=1, max_length=80)


@router.post("/contracts/verify")
async def contracts_verify(req: ContractReq) -> dict[str, Any]:
    return contract.verify(req.text)


@router.put("/contracts/{farm_id}")
async def contracts_put(
    farm_id: str, req: ContractReq, caller: Caller = _AS_MANAGER
) -> dict[str, Any]:
    _named(caller, req.registered_by)
    _own(caller, farm_id)
    try:
        return await asyncio.to_thread(live.register, farm_id, req.text, req.registered_by)
    except live.ContractRejected as exc:
        raise HTTPException(status_code=422, detail=exc.verdict["diagnostics"]) from exc


@router.get("/contracts/{farm_id}")
async def contracts_get(farm_id: str, caller: Caller | None = _READER) -> dict[str, Any]:
    _see(caller, farm_id)
    loaded = await asyncio.to_thread(live.load, farm_id)
    if loaded is None:
        raise HTTPException(status_code=404, detail="no contract for this farm")
    spec = loaded[1]["contract"]
    boundaries = await asyncio.to_thread(onboard.boundary_states, farm_id, spec) if spec else {}
    return {"farm_id": farm_id, "text": loaded[0], **loaded[1], "boundaries": boundaries}


def _live_call(fn: Any, farm_id: str) -> dict[str, Any]:
    try:
        return fn(farm_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="no contract for this farm") from exc
    except live.ContractRejected as exc:
        raise HTTPException(status_code=422, detail=exc.verdict["diagnostics"]) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/contracts/{farm_id}/capture")
async def capture_plots(
    farm_id: str, caller: Caller = _AS_CREW, include_crop: bool = False
) -> dict[str, Any]:
    _own(caller, farm_id)
    return await asyncio.to_thread(
        _live_call, lambda f: live.capture_plots(f, include_crop), farm_id
    )


@router.post("/contracts/{farm_id}/plan")
async def contracts_plan(farm_id: str, caller: Caller | None = _READER) -> dict[str, Any]:
    _see(caller, farm_id)
    out = await asyncio.to_thread(_live_call, live.build_live, farm_id)
    if out.get("status") == "OK":
        out["ledger_commit_hash"] = (
            _ledger()
            .append(
                "ops_plan",
                {
                    "farm_id": farm_id,
                    "contract_sha256": out["contract_sha256"],
                    "tasks": len(out["tasks"]),
                    "schedule": out["schedule"].get("status"),
                },
            )
            .hash
        )
    return out


@router.get("/contracts")
async def contracts_list(caller: Caller | None = _READER) -> dict[str, Any]:
    rows = await asyncio.to_thread(live.listing)
    contracts = [
        dict(
            r,
            scenario_access=caller is not None
            and (caller.farms is None or r["farm_id"] in caller.farms),
        )
        for r in rows
        if visible(caller, r["farm_id"])
    ]
    await _audit_review(caller, "farm directory", len(contracts))
    return {"contracts": contracts}


class SiteContractReq(BaseModel):
    osm: str = Field(pattern=r"^(way|relation)/\d{1,12}$")
    name: str = Field(min_length=1, max_length=80)
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)
    area_ha: float = Field(gt=0, le=10_000)
    country_iso2: str = Field(pattern=r"^[A-Z]{2}$")
    crop_id: str = Field(default="rice_lowland", pattern=r"^[a-z_]{2,40}$")
    created_by: str = Field(min_length=1, max_length=80)


@router.post("/contracts/from-site")
async def contracts_from_site(req: SiteContractReq, caller: Caller = _AS_MANAGER) -> dict[str, Any]:
    _named(caller, req.created_by)
    _own(caller, live.site_farm_id(req.osm))
    try:
        return await asyncio.to_thread(
            live.create_from_site, req.model_dump(exclude={"created_by"}), req.created_by
        )
    except live.ContractRejected as exc:
        raise HTTPException(status_code=422, detail=exc.verdict["diagnostics"]) from exc
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


MAX_UPLOAD_BYTES = 2 * 1024 * 1024
MAX_CSV_LINES = 5000
BOUNDARY_SUFFIXES = (".kml", ".kmz", ".geojson", ".json")


class OnboardBoundaries(BaseModel):
    filename: str = Field(min_length=1, max_length=200)
    text: str | None = None
    base64: str | None = None


class OnboardAsset(BaseModel):
    id: str = Field(pattern=r"^[A-Za-z][A-Za-z0-9-]{0,30}$")
    kind: Literal["pump", "drone", "sluice", "gate"]
    label: str = Field(min_length=1, max_length=60)
    serves: list[str] = Field(default_factory=list, max_length=500)


class OnboardReq(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    country: str = Field(pattern=r"^[A-Z]{2}$")
    registered_by: str = Field(min_length=1, max_length=80)
    utc_offset: str | None = Field(default=None, pattern=r"^[+-]\d{2}:\d{2}$")
    standard: str | None = Field(default=None, pattern=r"^[A-Za-z][A-Za-z0-9_]{1,40}$")
    boundaries: OnboardBoundaries | None = None
    fields_csv: str | None = None
    readings_csv: str | None = None
    inputs_csv: str | None = None
    assets: list[OnboardAsset] = Field(default_factory=list, max_length=100)


class ParcelsReq(BaseModel):
    boundaries: OnboardBoundaries
    registered_by: str = Field(min_length=1, max_length=80)


def _too_big(label: str) -> HTTPException:
    return HTTPException(status_code=413, detail=f"{label} is larger than 2 MB")


def _boundary_bytes(upload: OnboardBoundaries) -> tuple[str, bytes]:
    suffix = Path(upload.filename).suffix.lower()
    if suffix not in BOUNDARY_SUFFIXES:
        raise HTTPException(
            status_code=422, detail="boundaries: the file must end in .kml, .kmz, .geojson or .json"
        )
    if upload.text is not None:
        raw = upload.text.encode("utf-8")
    elif upload.base64 is not None:
        if len(upload.base64) > MAX_UPLOAD_BYTES * 4 // 3 + 4:
            raise _too_big("boundaries")
        try:
            raw = base64.b64decode(upload.base64, validate=True)
        except binascii.Error as exc:
            raise HTTPException(status_code=422, detail="boundaries: base64 is not valid") from exc
    else:
        raise HTTPException(status_code=422, detail="boundaries: send the file as text or base64")
    if len(raw) > MAX_UPLOAD_BYTES:
        raise _too_big("boundaries")
    return suffix, raw


def _sheet_bytes(label: str, text: str) -> bytes:
    raw = text.encode("utf-8")
    if len(raw) > MAX_UPLOAD_BYTES:
        raise _too_big(label)
    if len(text.splitlines()) > MAX_CSV_LINES:
        raise HTTPException(status_code=413, detail=f"{label} has more than {MAX_CSV_LINES} lines")
    return raw


def _onboard_farm(farm_id: str, req: OnboardReq, files: dict[str, bytes]) -> dict[str, Any]:
    with tempfile.TemporaryDirectory() as tmp:
        paths = {name: Path(tmp) / name for name in files}
        for name, raw in files.items():
            paths[name].write_bytes(raw)
        boundary = next((p for n, p in paths.items() if n.startswith("boundaries")), None)
        rings = onboard.read_boundaries(boundary) if boundary else {}
        onboard.check_farm_size(rings)
        fields = onboard.read_fields(paths["fields.csv"]) if "fields.csv" in paths else []
        sources = ", ".join(n for n in files if n.startswith(("boundaries", "fields")))
        assets = [a.model_dump() for a in req.assets]
        text, notes = onboard.build_contract(
            farm_id, req.name, req.country, fields, rings, sources, req.standard, assets
        )
        registered = onboard.register_onboarded(farm_id, text, req.registered_by)
        sheets = {
            "readings": onboard.import_readings,
            "inputs": onboard.import_inputs,
        }
        imported = {
            key: importer(farm_id, paths[f"{key}.csv"], req.utc_offset, req.registered_by)
            if f"{key}.csv" in paths
            else None
            for key, importer in sheets.items()
        }
    diagnostics = registered["diagnostics"]
    flagged = [d["message"] for d in diagnostics] + notes
    return {
        "farm_id": farm_id,
        "verdict": {"is_valid": registered["is_valid"], "diagnostics": diagnostics},
        "to_verify": sum("TO VERIFY" in m for m in flagged),
        "notes": notes,
        **imported,
    }


@router.post("/farms/{farm_id}/onboard")
async def farms_onboard(
    farm_id: str, req: OnboardReq, caller: Caller = _AS_MANAGER
) -> dict[str, Any]:
    if not onboard.FARM_ID.match(farm_id):
        raise HTTPException(
            status_code=422,
            detail="farm id: a letter, then letters, digits, - or _ (2-41 characters)",
        )
    _named(caller, req.registered_by)
    _own(caller, farm_id)
    if req.boundaries is None and not req.fields_csv:
        raise HTTPException(status_code=422, detail="give a boundary file, a field sheet, or both")
    files: dict[str, bytes] = {}
    if req.boundaries is not None:
        suffix, raw = _boundary_bytes(req.boundaries)
        files[f"boundaries{suffix}"] = raw
    for key, text in (
        ("fields", req.fields_csv),
        ("readings", req.readings_csv),
        ("inputs", req.inputs_csv),
    ):
        if text:
            files[f"{key}.csv"] = _sheet_bytes(f"{key}_csv", text)
    try:
        return await asyncio.to_thread(_onboard_farm, farm_id, req, files)
    except live.ContractRejected as exc:
        raise HTTPException(status_code=422, detail=exc.verdict["diagnostics"]) from exc
    except (ValueError, KeyError, IndexError, zipfile.BadZipFile, csv.Error) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/farms/{farm_id}/parcels")
async def farms_add_parcels(
    farm_id: str, req: ParcelsReq, caller: Caller = _AS_MANAGER
) -> dict[str, Any]:
    _named(caller, req.registered_by)
    _own(caller, farm_id)
    suffix, raw = _boundary_bytes(req.boundaries)

    def work() -> dict[str, Any]:
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / f"boundaries{suffix}"
            path.write_bytes(raw)
            return onboard.add_parcels(farm_id, onboard.read_boundaries(path), req.registered_by)

    try:
        return await asyncio.to_thread(work)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=f"no farm {farm_id}") from exc
    except onboard.ParcelExists as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except live.ContractRejected as exc:
        raise HTTPException(status_code=422, detail=exc.verdict["diagnostics"]) from exc
    except (ValueError, IndexError, zipfile.BadZipFile) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


class BoundaryReviewReq(BaseModel):
    boundary_sha256: str = Field(min_length=1, max_length=80)
    reviewed_by: str = Field(min_length=1, max_length=80)


@router.post("/farms/{farm_id}/parcels/{parcel_id}/boundary-review")
async def farms_review_boundary(
    farm_id: str, parcel_id: str, req: BoundaryReviewReq, caller: Caller = _AS_MANAGER
) -> dict[str, Any]:
    _named(caller, req.reviewed_by)
    _own(caller, farm_id)

    def commit() -> dict[str, Any]:
        with assignments.authorize(caller.account, caller.revision):
            return onboard.review_boundary(farm_id, parcel_id, req.boundary_sha256, req.reviewed_by)

    try:
        return await asyncio.to_thread(commit)
    except assignments.Changed as exc:
        raise HTTPException(403, str(exc)) from exc
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=f"not found: {exc.args[0]}") from exc
    except onboard.BoundaryChanged as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


@router.get("/regions/{town}/crop-options")
async def region_crop_options(town: str) -> dict[str, Any]:
    return await asyncio.to_thread(cropvalue.options, town)


class HerdReq(BaseModel):
    id: str = Field(pattern=r"^[A-Za-z][A-Za-z0-9-]{0,30}$")
    kind: str = Field(pattern="^(fish|shrimp|ducks|poultry|buffalo|cattle|goats)$")
    species: str | None = Field(default=None, max_length=60, pattern=r"^[^\"\n{}]*$")
    count: int = Field(ge=0, le=1_000_000)
    paddy: str | None = Field(default=None, pattern=r"^[A-Za-z0-9_-]{1,40}$")
    min_water_cm: float | None = Field(default=None, ge=-40, le=30)
    min_oxygen_mg_l: float | None = Field(default=None, ge=0, le=20)
    added_by: str = Field(min_length=1, max_length=80)


@router.post("/contracts/{farm_id}/herds")
async def contracts_add_herd(
    farm_id: str, req: HerdReq, caller: Caller = _AS_MANAGER
) -> dict[str, Any]:
    _named(caller, req.added_by)
    _own(caller, farm_id)
    herd = req.model_dump(exclude={"added_by"})

    def commit() -> dict[str, Any]:
        with assignments.authorize(caller.account, caller.revision):
            return live.add_herd(farm_id, herd, req.added_by)

    try:
        return await asyncio.to_thread(commit)
    except assignments.Changed as exc:
        raise HTTPException(403, str(exc)) from exc
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="no contract for this farm") from exc
    except live.ContractRejected as exc:
        raise HTTPException(status_code=422, detail=exc.verdict["diagnostics"]) from exc
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


class CertificateReq(BaseModel):
    kind: str = Field(pattern=f"^({'|'.join(certificates.KINDS)})$")
    number: str = Field(min_length=1, max_length=60, pattern=r"^[^\n|]*$")
    issuer: str = Field(min_length=1, max_length=80)
    country: str = Field(pattern=r"^[A-Z]{2}$")
    issued: date
    expires: date
    added_by: str = Field(min_length=1, max_length=80)

    @model_validator(mode="after")
    def _ordered(self) -> CertificateReq:
        if self.expires <= self.issued:
            raise ValueError("expires must be after issued")
        return self


MAX_RECORDS_PAGE = 500


class CorrectReq(BaseModel):
    changes: dict[str, Any] = Field(min_length=1)
    reason: str = Field(min_length=1, max_length=200)
    corrected_by: str = Field(min_length=1, max_length=80)


def _record_call(fn: Any, *args: Any) -> Any:
    try:
        return fn(*args)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=f"not found: {exc.args[0]}") from exc
    except RecordConflict as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


def _checker(model: type[BaseModel], by_field: str, by: str) -> Any:
    """Corrections pass the same rules as a new record."""

    def check(row: dict[str, Any]) -> dict[str, Any]:
        return model.model_validate({**row, by_field: by}).model_dump(
            mode="json", exclude={by_field}
        )

    return check


async def _correct(
    caller: Caller, farm_id: str, rid: str, req: CorrectReq, fn: Any, model: type[BaseModel]
) -> Any:
    _named(caller, req.corrected_by)
    _own(caller, farm_id)
    by_field = next(f for f in ("added_by", "recorded_by") if f in model.model_fields)
    check = _checker(model, by_field, req.corrected_by)
    return await asyncio.to_thread(
        _record_call, fn, farm_id, rid, req.changes, check, req.reason, req.corrected_by
    )


async def _void(caller: Caller, farm_id: str, rid: str, reason: str, by: str, fn: Any) -> Any:
    _named(caller, by)
    _own(caller, farm_id)
    return await asyncio.to_thread(_record_call, fn, farm_id, rid, reason, by)


@router.get("/farms/{farm_id}/certificates")
async def farms_certificates(
    farm_id: str,
    limit: int = Query(100, ge=1, le=MAX_RECORDS_PAGE),
    offset: int = Query(0, ge=0),
    include_voided: bool = False,
    caller: Caller | None = _READER,
) -> dict[str, Any]:
    _see(caller, farm_id)
    out = await asyncio.to_thread(certificates.calendar, farm_id, None, include_voided)
    rows = out["certificates"]
    page = rows[offset : offset + limit]
    return {**out, "certificates": page, "total": len(rows), "offset": offset, "limit": limit}


@router.post("/farms/{farm_id}/certificates")
async def farms_add_certificate(
    farm_id: str, req: CertificateReq, caller: Caller = _AS_MANAGER
) -> dict[str, Any]:
    _named(caller, req.added_by)
    _own(caller, farm_id)
    cert = req.model_dump(mode="json", exclude={"added_by"})
    return await asyncio.to_thread(_record_call, certificates.add, farm_id, cert, req.added_by)


class VaultNoteReq(BaseModel):
    text: str = Field(min_length=1, max_length=vault.NOTE_LIMIT)
    kind: Literal["scouting_notes", "verification_checks"] = "scouting_notes"
    added_by: str = Field(min_length=1, max_length=80)


class CouncilRecordReq(BaseModel):
    evaluation: dict[str, Any]
    sent_by: str = Field(min_length=1, max_length=80)


def _vault_view(farm_id: str) -> dict[str, Any]:
    if vault.read_farm(farm_id) is None:
        vault.write_farm(farm_id)
    path = vault.root() / vault.farm_rel(farm_id)
    loaded = vault.read_farm(farm_id)
    assert loaded is not None
    return {
        "farm_id": farm_id,
        "path": vault.farm_rel(farm_id),
        "markdown": path.read_text(encoding="utf-8"),
        "farm": loaded[0].model_dump(),
        "notes": vault.notes(farm_id),
        "checks": vault.notes(farm_id, "verification_checks"),
        "councils": vault.councils(farm_id),
    }


@router.get("/farms/{farm_id}/vault")
async def farms_vault(farm_id: str, caller: Caller | None = _READER) -> dict[str, Any]:
    _see(caller, farm_id)
    return await asyncio.to_thread(_record_call, _vault_view, farm_id)


@router.post("/farms/{farm_id}/vault/notes")
async def farms_vault_note(
    farm_id: str, req: VaultNoteReq, caller: Caller = _AS_CREW
) -> dict[str, Any]:
    _named(caller, req.added_by)
    _own(caller, farm_id)
    if live.load(farm_id) is None:
        raise HTTPException(status_code=404, detail="no contract for this farm")
    return await asyncio.to_thread(
        _record_call, vault.add_note, farm_id, req.text, req.added_by, req.kind
    )


@router.post("/farms/{farm_id}/vault/council")
async def farms_vault_council(
    farm_id: str, req: CouncilRecordReq, caller: Caller = _AS_CREW
) -> dict[str, Any]:
    _named(caller, req.sent_by)
    _own(caller, farm_id)
    if live.load(farm_id) is None:
        raise HTTPException(status_code=404, detail="no contract for this farm")
    return await asyncio.to_thread(
        _record_call, vault.write_council, farm_id, req.evaluation, req.sent_by
    )


@router.patch("/farms/{farm_id}/certificates/{cert_id}")
async def farms_correct_certificate(
    farm_id: str, cert_id: str, req: CorrectReq, caller: Caller = _AS_MANAGER
) -> dict[str, Any]:
    return await _correct(caller, farm_id, cert_id, req, certificates.correct, CertificateReq)


@router.delete("/farms/{farm_id}/certificates/{cert_id}")
async def farms_void_certificate(
    farm_id: str,
    cert_id: str,
    reason: str = Query(min_length=1, max_length=200),
    voided_by: str = Query(min_length=1, max_length=80),
    caller: Caller = _AS_MANAGER,
) -> dict[str, Any]:
    return await _void(caller, farm_id, cert_id, reason, voided_by, certificates.void)


class FumigationReq(BaseModel):
    store: str = Field(min_length=1, max_length=60, pattern=r"^[^\n|]*$")
    parcels: list[str] = Field(min_length=1, max_length=500)
    product: str = Field(min_length=1, max_length=80, pattern=r"^[^\n|]*$")
    active_ingredient: str | None = Field(default=None, max_length=80)
    method: Literal["synthetic_chemical", "controlled_atmosphere", "hermetic", "heat", "other"]
    applied_at: date
    recorded_by: str = Field(min_length=1, max_length=80)


@router.get("/farms/{farm_id}/fumigations")
async def farms_fumigations(
    farm_id: str,
    response: Response,
    limit: int = Query(100, ge=1, le=MAX_RECORDS_PAGE),
    offset: int = Query(0, ge=0),
    include_voided: bool = False,
    caller: Caller | None = _READER,
) -> list[dict[str, Any]]:
    _see(caller, farm_id)
    rows = await asyncio.to_thread(fumigation.history, farm_id, include_voided)
    response.headers["X-Total-Count"] = str(len(rows))
    return rows[offset : offset + limit]


@router.post("/farms/{farm_id}/fumigations")
async def farms_add_fumigation(
    farm_id: str, req: FumigationReq, caller: Caller = _AS_MANAGER
) -> dict[str, Any]:
    _named(caller, req.recorded_by)
    _own(caller, farm_id)
    event = req.model_dump(mode="json", exclude={"recorded_by"})
    try:
        return await asyncio.to_thread(fumigation.record, farm_id, event, req.recorded_by)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="no contract for this farm") from exc
    except RecordConflict as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.patch("/farms/{farm_id}/fumigations/{fumigation_id}")
async def farms_correct_fumigation(
    farm_id: str, fumigation_id: str, req: CorrectReq, caller: Caller = _AS_MANAGER
) -> dict[str, Any]:
    return await _correct(caller, farm_id, fumigation_id, req, fumigation.correct, FumigationReq)


@router.delete("/farms/{farm_id}/fumigations/{fumigation_id}")
async def farms_void_fumigation(
    farm_id: str,
    fumigation_id: str,
    reason: str = Query(min_length=1, max_length=200),
    voided_by: str = Query(min_length=1, max_length=80),
    caller: Caller = _AS_MANAGER,
) -> dict[str, Any]:
    return await _void(caller, farm_id, fumigation_id, reason, voided_by, fumigation.void)


LotId = Field(pattern=r"^[A-Za-z0-9][A-Za-z0-9_-]{0,40}$")


class LotReq(BaseModel):
    id: str = LotId
    parcels: list[str] = Field(min_length=1, max_length=500)
    harvested_on: date
    mass_kg: float = Field(gt=0, le=10_000_000)
    certifier: str | None = Field(default=None, max_length=80)
    recorded_by: str = Field(min_length=1, max_length=80)


class MoistureReq(BaseModel):
    measured_at: datetime
    moisture_pct: float = Field(ge=5, le=40)
    drying_method: Literal["sun", "flatbed", "recirculating", "none", "other"] = "none"
    storage: Literal["hermetic", "sack", "bin", "silo", "other"] | None = None
    recorded_by: str = Field(min_length=1, max_length=80)


class MillReq(BaseModel):
    broken_pct: float = Field(ge=0, le=100)
    grade: str | None = Field(default=None, max_length=60)
    moisture_pct: float | None = Field(default=None, ge=5, le=40)
    buyer_max_broken_pct: float | None = Field(default=None, ge=0, le=100)
    buyer_max_moisture_pct: float | None = Field(default=None, ge=5, le=40)
    recorded_by: str = Field(min_length=1, max_length=80)


@router.get("/contracts/{farm_id}/evidence-pack")
async def contracts_evidence_pack(
    farm_id: str,
    parcel: str = Query(min_length=1, max_length=60),
    start: date | None = None,
    end: date | None = None,
    format: Literal["json", "csv", "html"] = "json",
    caller: Caller | None = _READER,
) -> Any:
    _see(caller, farm_id)
    try:
        pack = await asyncio.to_thread(evidence_pack.build, farm_id, parcel, start, end)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=f"not found: {exc.args[0]}") from exc
    if format == "csv":
        return Response(evidence_pack.to_csv(pack), media_type="text/csv")
    if format == "html":
        return Response(evidence_pack.to_html(pack), media_type="text/html")
    return pack


@router.get("/roadmap")
async def roadmap() -> dict[str, Any]:
    return pending.roadmap()


@router.get("/farms/{farm_id}/lots")
async def farms_lots(
    farm_id: str,
    limit: int = Query(100, ge=1, le=MAX_RECORDS_PAGE),
    offset: int = Query(0, ge=0),
    include_voided: bool = False,
    caller: Caller | None = _READER,
) -> dict[str, Any]:
    _see(caller, farm_id)
    out = await asyncio.to_thread(lots.farm_lots, farm_id, include_voided)
    rows = out["lots"]
    page = rows[offset : offset + limit]
    return {**out, "lots": page, "total": len(rows), "offset": offset, "limit": limit}


@router.post("/farms/{farm_id}/lots")
async def farms_add_lot(farm_id: str, req: LotReq, caller: Caller = _AS_MANAGER) -> dict[str, Any]:
    _named(caller, req.recorded_by)
    _own(caller, farm_id)
    body = req.model_dump(mode="json", exclude={"recorded_by"})
    return await asyncio.to_thread(_record_call, lots.record, farm_id, body, req.recorded_by)


class SitesReq(BaseModel):
    collection: dict[str, Any]
    uploaded_by: str = Field(min_length=1, max_length=80)


class ParcelLinkReq(BaseModel):
    site_id: str | None = Field(default=None, max_length=80)
    linked_by: str = Field(min_length=1, max_length=80)


@router.get("/sites")
async def sites_list(caller: Caller | None = _READER) -> dict[str, Any]:
    rows = await asyncio.to_thread(sites.listing)
    await _audit_review(caller, "site directory", len(rows))
    return {"sites": rows}


@router.post("/sites")
async def sites_upload(req: SitesReq, caller: Caller = _AS_MANAGER) -> dict[str, Any]:
    _named(caller, req.uploaded_by)
    return await asyncio.to_thread(_record_call, sites.upload, req.collection, req.uploaded_by)


@router.patch("/farms/{farm_id}/parcels/{parcel_id}/delivers-to")
async def parcel_delivers_to(
    farm_id: str, parcel_id: str, req: ParcelLinkReq, caller: Caller = _AS_MANAGER
) -> dict[str, Any]:
    _named(caller, req.linked_by)
    _own(caller, farm_id)
    return await asyncio.to_thread(
        _record_call, sites.link, farm_id, parcel_id, req.site_id, req.linked_by
    )


@router.patch("/farms/{farm_id}/lots/{lot_id}")
async def farms_correct_lot(
    farm_id: str, lot_id: str, req: CorrectReq, caller: Caller = _AS_MANAGER
) -> dict[str, Any]:
    return await _correct(caller, farm_id, lot_id, req, lots.correct, LotReq)


@router.delete("/farms/{farm_id}/lots/{lot_id}")
async def farms_void_lot(
    farm_id: str,
    lot_id: str,
    reason: str = Query(min_length=1, max_length=200),
    voided_by: str = Query(min_length=1, max_length=80),
    caller: Caller = _AS_MANAGER,
) -> dict[str, Any]:
    return await _void(caller, farm_id, lot_id, reason, voided_by, lots.void)


@router.post("/farms/{farm_id}/lots/{lot_id}/moisture")
async def farms_lot_moisture(
    farm_id: str, lot_id: str, req: MoistureReq, caller: Caller = _AS_CREW
) -> dict[str, Any]:
    _named(caller, req.recorded_by)
    _own(caller, farm_id)
    body = req.model_dump(mode="json", exclude={"recorded_by"})
    return await asyncio.to_thread(
        _record_call, lots.add_moisture, farm_id, lot_id, body, req.recorded_by
    )


@router.post("/farms/{farm_id}/lots/{lot_id}/mill")
async def farms_lot_mill(
    farm_id: str, lot_id: str, req: MillReq, caller: Caller = _AS_MANAGER
) -> dict[str, Any]:
    _named(caller, req.recorded_by)
    _own(caller, farm_id)
    body = req.model_dump(mode="json", exclude={"recorded_by"})
    return await asyncio.to_thread(
        _record_call, lots.add_mill, farm_id, lot_id, body, req.recorded_by
    )


@router.get("/contracts/{farm_id}/monitoring")
async def contracts_monitoring(farm_id: str, caller: Caller | None = _READER) -> dict[str, Any]:
    _see(caller, farm_id)
    return await asyncio.to_thread(_live_call, live.monitoring, farm_id)


@router.get("/contracts/{farm_id}/satellite")
async def contracts_satellite(
    farm_id: str, days: int = Query(60, ge=10, le=120), caller: Caller | None = _READER
) -> dict[str, Any]:
    _see(caller, farm_id)
    return await asyncio.to_thread(_live_call, lambda f: live.satellite(f, days), farm_id)


@router.get("/contracts/{farm_id}/risk")
async def contracts_risk(farm_id: str, caller: Caller | None = _READER) -> dict[str, Any]:
    _see(caller, farm_id)
    risk = await asyncio.to_thread(_live_call, live.risk, farm_id)
    return {**risk, "ready": await asyncio.to_thread(floods.ready, farm_id)}


@router.get("/contracts/{farm_id}/weather")
def contracts_weather(farm_id: str, caller: Caller | None = _READER) -> dict[str, Any]:
    _see(caller, farm_id)
    loaded = live.load(farm_id)
    location = ((loaded[1]["contract"] if loaded else None) or {}).get("farm", {}).get("location")
    if not location:
        raise HTTPException(404, "this farm has no location")
    return fetch_current(*location)


class FloodReady(BaseModel):
    done: list[Literal[floods.STEPS]] = Field(max_length=10)


@router.put("/contracts/{farm_id}/flood-ready", response_model=floods.Ready)
def contracts_flood_ready(
    farm_id: str, req: FloodReady, caller: Caller = _AS_CREW
) -> dict[str, Any]:
    _followup_farm(caller, farm_id)
    return floods.mark(farm_id, req.done, caller.name or "unnamed account")


JobKind = Literal["irrigate", "drain", "scout", "spray", "harvest"]


class PersonaVariation(BaseModel):
    label: str | None = Field(default=None, max_length=40)
    persona: Literal["manual", "tech"]
    crew: int = Field(ge=1, le=500)
    machines: list[str] | None = Field(default=None, max_length=200)
    budget: float | None = Field(default=None, ge=0)
    unit_prices: dict[JobKind, float] = Field(default_factory=dict)
    inflation_pct: float = Field(default=0.0, ge=-50, le=200)
    durations_h: dict[JobKind, float] = Field(default_factory=dict)

    @model_validator(mode="after")
    def _prices(self) -> PersonaVariation:
        if any(v < 0 for v in self.unit_prices.values()):
            raise ValueError("prices must be zero or more")
        if any(not 0.5 <= v <= 240 for v in self.durations_h.values()):
            raise ValueError("job hours must be from 0.5 to 240")
        return self


class PersonaReq(BaseModel):
    variations: list[PersonaVariation] = Field(min_length=1, max_length=5)


@router.post("/contracts/{farm_id}/persona-plan")
async def contracts_persona_plan(
    farm_id: str, req: PersonaReq, caller: Caller | None = _READER
) -> dict[str, Any]:
    _see(caller, farm_id)
    variations = [v.model_dump() for v in req.variations]
    return await asyncio.to_thread(_live_call, lambda f: personas.run(f, variations), farm_id)


def _harvest(farm_id: str) -> dict[str, Any]:
    loaded = live.load(farm_id)
    if loaded is None or loaded[1]["contract"] is None:
        raise KeyError(farm_id)
    return {"farm_id": farm_id, **cropvalue.harvest_reference(loaded[1]["contract"])}


def _seasons(farm_id: str) -> dict[str, Any]:
    loaded = live.load(farm_id)
    if loaded is None or loaded[1]["contract"] is None:
        raise KeyError(farm_id)
    location = loaded[1]["contract"]["farm"].get("location")
    if not location or len(location) != 2:
        raise ValueError("contract farm block needs location: [lat, lon]")
    month = datetime.now(UTC).month
    return {"farm_id": farm_id, **seasons.for_location(location[0], location[1], month)}


@router.get("/contracts/{farm_id}/seasons")
async def contracts_seasons(farm_id: str, caller: Caller | None = _READER) -> dict[str, Any]:
    _see(caller, farm_id)
    return await asyncio.to_thread(_live_call, _seasons, farm_id)


class PidSettings(BaseModel):
    setpoint_cm: float = Field(ge=1, le=30)
    kp: float = Field(ge=0, le=5)
    ki: float = Field(ge=0, le=1)
    kd: float = Field(ge=0, le=5)
    max_mm_day: float = Field(gt=0, le=300)


class SeasonWater(BaseModel):
    regime: Literal["continuous", "awd", "pid"] = "continuous"
    awd_threshold_cm: float | None = Field(default=None, ge=-40, le=0)
    reflood_cm: float | None = Field(default=None, ge=0, le=30)
    pid: PidSettings | None = None


class SeasonTrench(BaseModel):
    depth_cm: float = Field(ge=10, le=200)
    width_cm: float = Field(ge=20, le=500)
    share_pct: float = Field(ge=1, le=30)


class IrrigateEvent(BaseModel):
    kind: Literal["irrigate"]
    date: date
    mm: float = Field(gt=0, le=300)


class FertiliserEvent(BaseModel):
    kind: Literal["fertiliser"]
    date: date
    product: str = Field(min_length=1, max_length=80)
    rate_kg_ha: float = Field(gt=0, le=1000)
    n_pct: float = Field(ge=0, le=100)


class SprayEvent(BaseModel):
    kind: Literal["spray"]
    date: date
    product: str = Field(min_length=1, max_length=80)
    rate_g_ai_ha: float = Field(gt=0, le=10000)
    dt50_days: float = Field(gt=0, le=1000)
    phi_days: int | None = Field(default=None, ge=0, le=365)
    fish_toxic: bool = False


class WeedEvent(BaseModel):
    kind: Literal["weed"]
    date: date
    method: Literal["hand", "mechanical", "herbicide", "other"] = "hand"
    removed_pct: float = Field(ge=0, le=100)


class WeedEmergenceEvent(BaseModel):
    kind: Literal["weed_emergence"]
    date: date
    density_m2: float = Field(ge=0, le=5000)
    cousens_i: float | None = Field(default=None, ge=0, le=100)
    cousens_a: float | None = Field(default=None, gt=0, le=100)


SeasonEvent = IrrigateEvent | FertiliserEvent | SprayEvent | WeedEvent | WeedEmergenceEvent


class SeasonPlanReq(BaseModel):
    model_config = {"extra": "forbid"}
    transplant_date: date
    duration_days: int = Field(ge=60, le=200)
    seedbed_days: int = Field(default=0, ge=0, le=60)
    hills_per_m2: float | None = Field(default=None, gt=0, le=100)
    plants_per_hill: float | None = Field(default=None, gt=0, le=20)
    water: SeasonWater = Field(default_factory=SeasonWater)
    bund_height_cm: float = Field(ge=5, le=150)
    trench: SeasonTrench | None = None
    fish: bool = False
    percolation_mm_day: float | None = Field(default=None, ge=0, le=50)
    soil_n_kg_ha: float | None = Field(default=None, ge=0, le=500)
    events: list[SeasonEvent] = Field(default_factory=list, max_length=200)
    weather_years: list[int] = Field(min_length=1, max_length=5)

    @model_validator(mode="after")
    def _consistent(self) -> SeasonPlanReq:
        reflood = self.water.reflood_cm
        if reflood is not None and self.bund_height_cm <= reflood:
            raise ValueError("bund_height_cm must exceed reflood_cm")
        if self.water.regime == "pid":
            if self.water.pid is None:
                raise ValueError("the pid water regime needs the pid settings")
            if self.water.pid.setpoint_cm >= self.bund_height_cm:
                raise ValueError("setpoint_cm must be below bund_height_cm")
        first = self.transplant_date - timedelta(days=self.seedbed_days)
        last = self.transplant_date + timedelta(days=self.duration_days)
        for e in self.events:
            if not first <= e.date < last:
                raise ValueError(f"{e.kind} on {e.date} is outside the season {first} to {last}")
        newest = datetime.now(UTC).date() - timedelta(days=6)
        for year in self.weather_years:
            try:
                end = last.replace(year=last.year + year - self.transplant_date.year)
            except ValueError:
                end = last.replace(year=last.year + year - self.transplant_date.year, day=28)
            if year < 1990 or end > newest:
                raise ValueError(f"weather year {year}: the replay must end before {newest}")
        return self


@router.post("/farms/{farm_id}/parcels/{parcel_id}/season-run")
async def parcel_season_run(
    farm_id: str, parcel_id: str, req: SeasonPlanReq, caller: Caller = _CALLER
) -> dict[str, Any]:
    _see(caller, farm_id)
    plan = req.model_dump(mode="json")
    return await asyncio.to_thread(_record_call, season_run.run, farm_id, parcel_id, plan)


class HarvestReq(BaseModel):
    parcel: str = Field(min_length=1, max_length=60)
    harvested_on: date
    transplant_date: date | None = None
    method: Literal["whole_field_weighed", "crop_cut", "mill_receipt"]
    fresh_kg: float = Field(gt=0, le=10_000_000)
    moisture_pct: float | None = Field(default=None, ge=5, le=40)
    cut_area_m2: float | None = Field(default=None, gt=0, le=1_000_000)
    variety: str | None = Field(default=None, max_length=80)
    plan: SeasonPlanReq | None = None
    recorded_by: str = Field(min_length=1, max_length=80)

    @model_validator(mode="after")
    def _consistent(self) -> HarvestReq:
        if self.harvested_on > latest_local_date():
            raise ValueError("harvested_on is in the future")
        if self.method == "crop_cut" and self.cut_area_m2 is None:
            raise ValueError("a crop cut needs cut_area_m2, the area that was cut")
        return self


@router.get("/farms/{farm_id}/harvests")
async def farms_harvests(
    farm_id: str,
    limit: int = Query(100, ge=1, le=MAX_RECORDS_PAGE),
    offset: int = Query(0, ge=0),
    include_voided: bool = False,
    caller: Caller | None = _READER,
) -> dict[str, Any]:
    _see(caller, farm_id)
    rows = await asyncio.to_thread(harvests.farm_harvests, farm_id, include_voided)
    return {
        "farm_id": farm_id,
        "harvests": rows[offset : offset + limit],
        "total": len(rows),
        "offset": offset,
        "limit": limit,
    }


@router.get("/farms/{farm_id}/harvests/score")
async def farms_harvest_score(farm_id: str, caller: Caller | None = _READER) -> dict[str, Any]:
    _see(caller, farm_id)
    return await asyncio.to_thread(_record_call, harvest_score.score, farm_id)


@router.post("/farms/{farm_id}/harvests")
async def farms_add_harvest(
    farm_id: str, req: HarvestReq, caller: Caller = _AS_MANAGER
) -> dict[str, Any]:
    _named(caller, req.recorded_by)
    _own(caller, farm_id)
    body = req.model_dump(mode="json", exclude={"recorded_by"})
    return await asyncio.to_thread(_record_call, harvests.record, farm_id, body, req.recorded_by)


@router.patch("/farms/{farm_id}/harvests/{harvest_id}")
async def farms_correct_harvest(
    farm_id: str, harvest_id: str, req: CorrectReq, caller: Caller = _AS_MANAGER
) -> dict[str, Any]:
    return await _correct(caller, farm_id, harvest_id, req, harvests.correct, HarvestReq)


@router.delete("/farms/{farm_id}/harvests/{harvest_id}")
async def farms_void_harvest(
    farm_id: str,
    harvest_id: str,
    reason: str = Query(min_length=1, max_length=200),
    voided_by: str = Query(min_length=1, max_length=80),
    caller: Caller = _AS_MANAGER,
) -> dict[str, Any]:
    return await _void(caller, farm_id, harvest_id, reason, voided_by, harvests.void)


@router.get("/contracts/{farm_id}/site-context")
@router.get("/farms/{farm_id}/site-context")
async def contracts_site_context(farm_id: str, caller: Caller | None = _READER) -> dict[str, Any]:
    _see(caller, farm_id)
    return await asyncio.to_thread(_live_call, sitecontext.build, farm_id)


@router.get("/contracts/{farm_id}/model-card")
async def contracts_model_card(
    farm_id: str, format: Literal["json", "csv"] = "json", caller: Caller | None = _READER
) -> Any:
    _see(caller, farm_id)
    card = await asyncio.to_thread(_live_call, modelcard.build, farm_id)
    if format == "csv":
        return Response(modelcard.to_csv(card), media_type="text/csv")
    return card


@router.get("/contracts/{farm_id}/flows")
async def contracts_flows(farm_id: str, caller: Caller | None = _READER) -> dict[str, Any]:
    _see(caller, farm_id)
    return await asyncio.to_thread(_live_call, flows.farm_flows, farm_id)


@router.get("/contracts/{farm_id}/harvest-reference")
async def contracts_harvest(farm_id: str, caller: Caller | None = _READER) -> dict[str, Any]:
    _see(caller, farm_id)
    return await asyncio.to_thread(_live_call, _harvest, farm_id)


@router.get("/contracts/{farm_id}/radar")
async def contracts_radar(
    farm_id: str, days: int = Query(60, ge=24, le=120), caller: Caller | None = _READER
) -> dict[str, Any]:
    _see(caller, farm_id)
    return await asyncio.to_thread(_live_call, lambda f: live.radar(f, days), farm_id)


@router.get("/contracts/{farm_id}/summary")
async def contracts_summary(farm_id: str, caller: Caller | None = _READER) -> dict[str, Any]:
    _see(caller, farm_id)
    return await asyncio.to_thread(_live_call, live.summary, farm_id)


@router.get("/contracts/{farm_id}/check")
async def contracts_check(farm_id: str, caller: Caller = _CALLER) -> dict[str, Any]:
    _see(caller, farm_id)
    return await asyncio.to_thread(_live_call, onboard.records_check, farm_id)


def _proposal_view(row: dict[str, Any], caller: Caller | None) -> dict[str, Any]:
    if caller and caller.roles.intersection({"farmer", "it"}):
        return {key: value for key, value in row.items() if key != "patched_text"}
    return row


@router.post("/contracts/{farm_id}/watch")
async def contracts_watch(farm_id: str, caller: Caller = _AS_MANAGER) -> dict[str, Any]:
    _own(caller, farm_id)
    out = await asyncio.to_thread(_live_call, live.watch, farm_id)
    return {
        "farm_id": farm_id,
        "proposals": [_proposal_view(row, caller) for row in out["proposals"]],
        "status": out["live"]["status"],
    }


@router.get("/proposals")
async def proposals_list(
    farm_id: str | None = Query(None, max_length=60), caller: Caller | None = _READER
) -> dict[str, Any]:
    if farm_id is not None:
        _see(caller, farm_id)
    rows = await asyncio.to_thread(live.proposals, farm_id)
    proposals = [_proposal_view(r, caller) for r in rows if visible(caller, r["farm_id"])]
    await _audit_review(caller, "proposal review", len(proposals), farm_id)
    return {"proposals": proposals}


class ProposalDecisionReq(BaseModel):
    decision: str = Field(pattern="^(approved|rejected)$")
    decided_by: str = Field(min_length=1, max_length=80)


@router.post("/proposals/{proposal_id}/decision")
async def proposals_decide(
    proposal_id: str, req: ProposalDecisionReq, caller: Caller = _AS_MANAGER
) -> dict[str, Any]:
    if not req.decided_by.strip():
        raise HTTPException(status_code=422, detail="a named person must decide")
    _named(caller, req.decided_by)
    farm_id = await asyncio.to_thread(live.proposal_farm, proposal_id)
    if farm_id is not None:
        _own(caller, farm_id)

    def commit() -> dict[str, Any]:
        with assignments.authorize(caller.account, caller.revision):
            return _proposal_view(live.decide(proposal_id, req.decision, req.decided_by), caller)

    try:
        return await asyncio.to_thread(commit)
    except assignments.Changed as exc:
        raise HTTPException(403, str(exc)) from exc
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="unknown proposal") from exc
    except live.ProposalConflict as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


class FollowupReq(BaseModel):
    id: str = Field(min_length=1, max_length=64)
    title: str = Field(min_length=1, max_length=200)
    paddy_id: str | None = Field(default=None, min_length=1, max_length=64)
    reason: Literal[followups.REASONS]
    note: str = Field(default="", max_length=500)
    reported_at: AwareDatetime


class FollowupDone(BaseModel):
    evidence: str = Field(min_length=1, max_length=500)


def _followup_farm(caller: Caller, farm_id: str) -> None:
    _own(caller, farm_id)
    if live.load(farm_id) is None:
        raise HTTPException(404, f"farm {farm_id} was not found")


@router.get("/contracts/{farm_id}/followups")
def followups_list(farm_id: str, caller: Caller = _CALLER) -> dict[str, Any]:
    if "it" in caller.roles:
        _it(caller)
    else:
        _crew(caller)
    _followup_farm(caller, farm_id)
    return {"followups": followups.listing(farm_id)}


@router.post("/contracts/{farm_id}/followups")
def followups_report(farm_id: str, req: FollowupReq, caller: Caller = _AS_CREW) -> dict[str, Any]:
    _followup_farm(caller, farm_id)
    return followups.report(farm_id, req.model_dump(mode="json"), caller.name or "unnamed account")


@router.post("/contracts/{farm_id}/followups/{followup_id}/resolve")
def followups_resolve(
    farm_id: str, followup_id: str, req: FollowupDone, caller: Caller = _AS_MANAGER
) -> dict[str, Any]:
    _followup_farm(caller, farm_id)
    try:
        return followups.resolve(
            farm_id, followup_id, req.evidence, caller.name or "unnamed account"
        )
    except KeyError as exc:
        raise HTTPException(404, "follow-up not found") from exc
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc


@router.get("/market/benchmarks")
async def market_benchmarks() -> dict[str, Any]:
    return await asyncio.to_thread(pinksheet.benchmarks)


@router.get("/knowledge/search")
async def knowledge_search(
    q: str = Query(..., min_length=1, max_length=200), limit: int = Query(8, ge=1, le=25)
) -> dict[str, Any]:
    return await asyncio.to_thread(knowledge.search, q, limit)


async def _audit_worker() -> None:
    while True:
        await asyncio.sleep(15)
        try:
            failures = await asyncio.to_thread(telemetry.recover_audits)
            if failures:
                logging.getLogger(__name__).warning("%s field audits deferred", failures)
        except Exception:
            logging.getLogger(__name__).exception("field audit recovery failed")


@asynccontextmanager
async def _lifespan(_: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()
    require_sign_in_configured(settings)
    await asyncio.to_thread(telemetry.recover_audits)
    if settings.is_development and settings.farm_market_enabled:
        await asyncio.to_thread(market.seed_demo)
    async with jobs.background():
        worker = asyncio.create_task(_audit_worker())
        try:
            yield
        finally:
            worker.cancel()
            await asyncio.gather(worker, return_exceptions=True)


ERROR_CODES = {
    400: "BAD_REQUEST",
    401: "SIGN_IN_REQUIRED",
    403: "FORBIDDEN",
    404: "NOT_FOUND",
    405: "METHOD_NOT_ALLOWED",
    409: "CONFLICT",
    413: "TOO_LARGE",
    422: "VALIDATION_FAILED",
    429: "RATE_LIMITED",
    500: "INTERNAL_ERROR",
    502: "UPSTREAM_FAILED",
    503: "UNAVAILABLE",
}
_REQUEST_ID = re.compile(r"^[A-Za-z0-9._-]{8,64}$")
_LOG = logging.getLogger("agriquill.api")


def error_body(status: int, detail: Any, request_id: str) -> dict[str, Any]:
    code, message = ERROR_CODES.get(status, f"HTTP_{status}"), str(detail)
    if isinstance(detail, list):
        diag = next((d for d in detail if isinstance(d, dict)), {})
        if str(diag.get("code", "")).startswith("AGRI-"):
            code = diag["code"]
        message = str(diag.get("message") or diag.get("msg") or "the request was refused")
    return {
        "code": code,
        "message": message,
        "status": status,
        "timestamp": datetime.now(UTC).isoformat(timespec="seconds"),
        "request_id": request_id,
        "detail": detail,
    }


def _install_error_contract(app: FastAPI) -> None:
    def rid(request: Request) -> str:
        return str(getattr(request.state, "request_id", "")) or uuid.uuid4().hex

    @app.middleware("http")
    async def request_id(request: Request, call_next: Any) -> Response:
        given = request.headers.get("x-request-id", "")
        request.state.request_id = given if _REQUEST_ID.match(given) else uuid.uuid4().hex
        started, status = time.perf_counter(), 500
        try:
            response: Response = await call_next(request)
            status = response.status_code
            response.headers["X-Request-ID"] = request.state.request_id
            if any(
                key in request.headers
                for key in (
                    "authorization",
                    "x-agriquill-write-token",
                    "x-agriquill-producer-token",
                )
            ):
                response.headers["Cache-Control"] = "private, no-store"
            return response
        finally:
            route = request.scope.get("route")
            obs.record_request(
                request.method,
                getattr(route, "path", obs.UNMATCHED),
                status,
                (time.perf_counter() - started) * 1000,
                request.state.request_id,
                request.scope.get("path_params", {}).get("farm_id"),
            )

    @app.exception_handler(StarletteHTTPException)
    async def http_error(request: Request, exc: StarletteHTTPException) -> JSONResponse:
        body = error_body(exc.status_code, exc.detail, rid(request))
        headers = {**(exc.headers or {}), "X-Request-ID": body["request_id"]}
        return JSONResponse(body, status_code=exc.status_code, headers=headers)

    @app.exception_handler(RequestValidationError)
    async def invalid(request: Request, exc: RequestValidationError) -> JSONResponse:
        detail = jsonable_encoder(exc.errors())
        body = error_body(422, detail, rid(request))
        return JSONResponse(body, status_code=422, headers={"X-Request-ID": body["request_id"]})

    @app.exception_handler(Exception)
    async def crashed(request: Request, exc: Exception) -> JSONResponse:
        body = error_body(500, "internal error", rid(request))
        _LOG.exception("unhandled error, request %s", body["request_id"])
        return JSONResponse(body, status_code=500, headers={"X-Request-ID": body["request_id"]})


router.include_router(benchmarks.router, dependencies=[_CALLER])
router.include_router(comparison.build(_CALLER))
router.include_router(water_replay.build(_CALLER))
router.include_router(admin.build(_IT, _people, _reviewers, _BREAKERS))


_PROCUREMENT = frozenset(
    {
        "outlook",
        "outlook_towns",
        "my_preorders",
        "post_preorder",
        "supply_search",
        "save_search",
        "buyer_cues",
        "surplus",
        "candidates",
        "select",
        "post_season_order",
        "my_season_orders",
        "buyer_record",
        "delivery",
        "cancel_offer",
        "freight_quote",
        "offer_statement",
        "record_settlement",
    }
)


def _workspace_access(request: Request, caller: Caller | None = _READER) -> None:
    path = request.url.path.split("/agriquill/", 1)[-1]
    path = "/" + path
    if path in {"/health", "/market/enabled"}:
        return
    endpoint = request.scope["endpoint"]
    if not caller:
        if endpoint in {telemetry_ttn, telemetry_chirpstack} or (
            endpoint.__module__ == market_api.__name__ and endpoint.__name__ == "claim"
        ):
            return
        if not get_settings().is_development and (endpoint is sites_list or not _public_farms()):
            raise HTTPException(401, "sign in to access this workspace")
        return
    if path == "/auth/me":
        return
    if _seller_phone(caller) and not path.startswith("/market/"):
        raise HTTPException(403, "selling access only")
    stamp = request.headers.get("X-AgriQuill-Assignment")
    check = stamp or (caller.revision is not None and request.method != "GET")
    if check and (caller.revision is None or stamp != f"{caller.account}@{caller.revision}"):
        raise HTTPException(403, "assignment changed, sign in again")
    if not get_settings().is_development and (
        endpoint is sites_list
        or (_all_farms(caller) and endpoint in {contracts_list, ledger, proposals_list})
    ):
        _it(caller)
    if "it" in caller.roles and endpoint not in {
        contracts_list,
        ledger,
        proposals_list,
        sites_list,
    }:
        _audit_it_request(request, caller)
    if "it" in caller.roles and path.startswith("/market/"):
        if request.method == "GET" and path in {
            "/market/benchmarks",
            "/market/status",
            "/market/outlook",
            "/market/outlook/towns",
            "/market/preorders",
        }:
            return
        raise HTTPException(403, "IT access does not grant trading authority")
    if caller.roles == {"buyer"}:
        if path == "/market/benchmarks" and request.method == "GET":
            return
        if endpoint.__module__ == market_api.__name__ and endpoint.__name__ in _PROCUREMENT:
            return
        if (
            caller.buyer_kind == "cooperative"
            and (caller.account or "").startswith("ag:")
            and path.startswith("/market/producers")
        ):
            return
        raise HTTPException(status_code=403, detail="procurement access only")
    if "farmer" in caller.roles:
        if not caller.farms or len(caller.farms) != 1:
            raise HTTPException(status_code=403, detail="one farm assignment required")
        if (
            path
            in {
                "/telemetry/readings",
                "/telemetry/readings/photo",
                "/telemetry/latest",
                "/proposals",
            }
            or request.scope["endpoint"] is proposals_decide
        ):
            return
        if request.scope["endpoint"] in {
            capture_plots,
            contracts_plan,
            contracts_monitoring,
            contracts_watch,
            contracts_risk,
            contracts_flood_ready,
            contracts_weather,
            contracts_add_herd,
            followups_list,
            followups_report,
            followups_resolve,
        }:
            _own(caller, request.path_params["farm_id"])
            return
        raise HTTPException(status_code=403, detail="assigned farm access only")


router.include_router(market_api.public)
router.include_router(market_api.build(_CALLER, _READER))
router.include_router(planner_api.build(_CALLER))


def create_app() -> FastAPI:
    app = FastAPI(title="AgriQill API", version="0.1.0", lifespan=_lifespan)
    app.include_router(router, prefix="/api/v1", dependencies=[Depends(_workspace_access)])
    _install_error_contract(app)

    @app.get("/health")
    async def liveness() -> dict[str, str]:
        return {"status": "ok"}

    return app


app = create_app()
