from __future__ import annotations

from collections.abc import Callable
from datetime import date
from typing import Annotated, Any, Literal

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import Response
from pydantic import BaseModel, Field

from .. import floods, incidents, jobs, reports
from ..store import RecordConflict

Period = Annotated[str, Query(min_length=4, max_length=15, pattern=r"^\d{4}(-\d{2}/\d{4}-\d{2})?$")]


class RegionReview(BaseModel):
    region: str = Field(min_length=1, max_length=40)
    reason: str = Field(min_length=1, max_length=300)


class OfficialRelease(BaseModel):
    series: str = Field(min_length=1, max_length=120)
    sector: str = Field(min_length=1, max_length=200)
    country: Literal["MM"]
    period: str = Field(pattern=r"^\d{4}(-\d{2}/\d{4}-\d{2})?$")
    price_basis: Literal["current", "constant"]
    unit: Literal["MMK", "million MMK", "billion MMK"]
    value: float = Field(gt=0, allow_inf_nan=False)
    edition: str = Field(min_length=1, max_length=120)
    published_on: date
    source_url: str = Field(pattern=r"^https://", max_length=500)


class FarmReturn(BaseModel):
    farm_id: str = Field(min_length=1, max_length=100)
    kind: Literal["farm", "resale"]
    period: str = Field(pattern=r"^\d{4}(-\d{2}/\d{4}-\d{2})?$")
    price_basis: Literal["current", "constant"]
    output_mmk: float | None = Field(default=None, ge=0, allow_inf_nan=False)
    intermediate_mmk: float | None = Field(default=None, ge=0, allow_inf_nan=False)
    source: str = Field(min_length=1, max_length=200)


class ParcelPlan(BaseModel):
    farm_id: str = Field(min_length=1, max_length=100)
    parcel: str = Field(min_length=1, max_length=60)
    area_ha: float = Field(gt=0, le=10_000, allow_inf_nan=False)
    yield_t_ha: float = Field(gt=0, le=100, allow_inf_nan=False)


class OutlookIssue(BaseModel):
    window_from: date
    window_to: date
    capacity_t: float | None = Field(default=None, ge=0, allow_inf_nan=False)
    capacity_source: str | None = Field(default=None, max_length=200)
    plans: list[ParcelPlan] = Field(min_length=1, max_length=500)


class CaseOpen(BaseModel):
    signal_id: str = Field(min_length=1, max_length=64)
    reviewer: str = Field(min_length=1, max_length=120)


class CaseReviewer(BaseModel):
    reviewer: str = Field(min_length=1, max_length=120)
    expected_revision: int = Field(ge=1)
    reason: str = Field(min_length=1, max_length=300)


class CaseNote(BaseModel):
    note: str = Field(min_length=1, max_length=300)


def _call(fn: Callable[..., Any], *args: Any) -> Any:
    try:
        return fn(*args)
    except reports.UnknownFarm as exc:
        raise HTTPException(404, f"{exc.args[0]} was not found") from exc
    except reports.ReportBusy as exc:
        raise HTTPException(503, str(exc), headers={"Retry-After": "5"}) from exc
    except incidents.UnknownCase as exc:
        raise HTTPException(404, str(exc)) from exc
    except incidents.NotReviewer as exc:
        raise HTTPException(403, str(exc)) from exc
    except RecordConflict as exc:
        raise HTTPException(409, str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc


def build(
    it: Any,
    people: Callable[[], list[dict[str, Any]]],
    reviewers: Callable[[], set[str]],
    breakers: tuple[Any, ...],
) -> APIRouter:
    router = APIRouter()

    @router.get("/admin/report")
    def report(
        since: date | None = None, until: date | None = None, caller: Any = it
    ) -> dict[str, Any]:
        return _call(reports.country_report, people(), _day(since), _day(until))

    @router.get("/admin/report/export")
    def export(since: date | None = None, until: date | None = None, caller: Any = it) -> Response:
        return Response(
            _call(reports.export_csv, people(), _day(since), _day(until)),
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": 'attachment; filename="farm-report.csv"'},
        )

    @router.get("/admin/report/farms/{farm_id}")
    def farm(farm_id: str, caller: Any = it) -> dict[str, Any]:
        return _call(reports.farm_detail, farm_id, people())

    @router.put("/admin/report/farms/{farm_id}/region")
    def region(farm_id: str, req: RegionReview, caller: Any = it) -> dict[str, Any]:
        return _call(reports.review_region, farm_id, req.region, str(caller.account), req.reason)

    @router.get("/admin/national-accounts")
    def national(
        period: Period,
        price_basis: Literal["current", "constant"] = "current",
        series: str | None = Query(None, max_length=120),
        as_of: date | None = None,
        caller: Any = it,
    ) -> dict[str, Any]:
        return reports.national_accounts(
            period, reports.returns(), reports.enrolled(), price_basis, series, _day(as_of)
        )

    @router.post("/admin/national-accounts/releases")
    def release(req: OfficialRelease, caller: Any = it) -> dict[str, Any]:
        return _call(reports.import_release, req.model_dump(mode="json"), str(caller.account))

    @router.post("/admin/national-accounts/returns")
    def farm_return(req: FarmReturn, caller: Any = it) -> dict[str, Any]:
        return _call(reports.record_return, req.model_dump(), str(caller.account))

    @router.get("/admin/harvest-outlook")
    def outlook_list(caller: Any = it) -> dict[str, Any]:
        return reports.outlooks()

    @router.post("/admin/harvest-outlook")
    def outlook_issue(req: OutlookIssue, caller: Any = it) -> dict[str, Any]:
        return _call(reports.issue_outlook, req.model_dump(mode="json"), str(caller.account))

    @router.get("/admin/recovery")
    def recovery(caller: Any = it) -> dict[str, Any]:
        return incidents.recovery(breakers)

    @router.post("/admin/recovery/jobs/{run_id}/retry", status_code=202)
    async def retry(run_id: str, caller: Any = it) -> dict[str, Any]:
        try:
            run = jobs.retry(run_id)
        except KeyError as exc:
            raise HTTPException(404, "job run not found") from exc
        except ValueError as exc:
            raise HTTPException(409, str(exc)) from exc
        return {k: run.get(k) for k in ("run_id", "job", "status", "retry_of")}

    @router.get("/admin/floods", response_model=floods.Board)
    def flood_board(caller: Any = it) -> dict[str, Any]:
        return floods.board()

    @router.get("/admin/incidents")
    def incident_list(caller: Any = it) -> dict[str, Any]:
        return {
            "signals": incidents.signals(),
            "cases": incidents.cases(),
            "reviewers": sorted(reviewers()),
            "me": caller.account,
        }

    @router.post("/admin/incidents")
    def incident_open(req: CaseOpen, caller: Any = it) -> dict[str, Any]:
        return _call(
            incidents.open_case, req.signal_id, req.reviewer, str(caller.account), reviewers()
        )

    @router.put("/admin/incidents/{case_id}/reviewer")
    def incident_reviewer(case_id: str, req: CaseReviewer, caller: Any = it) -> dict[str, Any]:
        return _call(
            incidents.assign_reviewer,
            case_id,
            req.reviewer,
            req.expected_revision,
            str(caller.account),
            req.reason,
            reviewers(),
        )

    @router.post("/admin/incidents/{case_id}/resolve")
    def incident_resolve(case_id: str, req: CaseNote, caller: Any = it) -> dict[str, Any]:
        return _call(incidents.resolve, case_id, str(caller.account), req.note)

    return router


def _day(value: date | None) -> str | None:
    return value.isoformat() if value else None
