from datetime import date
from typing import Literal

from fastapi import APIRouter, HTTPException
from pydantic import Field

from ..comparison import Amount, Inputs, Worksheet, calculate
from .scenario import ScenarioContext, verify_context


class Transfer(Inputs):
    benchmark_id: str
    version: str
    target: Literal["aggregate_paddy_t_ha"]
    override: Amount | None = None


class Compare(Inputs):
    context: ScenarioContext
    revision: int = Field(ge=0, strict=True)
    worksheet: Worksheet
    independent_yield: Amount
    benchmark: Transfer | None = None


def evaluate(body: Compare):
    if body.context.crop_id != "paddy":
        raise HTTPException(422, "Choose a paddy field for the rice comparison")
    value = body.independent_yield
    row = None
    transfer = body.benchmark
    if transfer:
        from .benchmarks import resolve

        row = resolve(transfer.benchmark_id, transfer.version)
        if (
            not body.context.region_id
            or row["region_id"] != body.context.region_id
            or row["crop_id"] != "paddy"
            or body.context.crop_id != "paddy"
            or row["season"] != "unspecified"
            or row["yield_tonnes_per_ha"] is None
            or not row.get("available_on")
            or date.fromisoformat(row["available_on"]) > min(body.worksheet.start, date.today())
        ):
            raise HTTPException(422, "Incompatible region, crop, season or catalogue date")
        value = row["yield_tonnes_per_ha"] if transfer.override is None else transfer.override
    return {
        **calculate(body.worksheet, value),
        "revision": body.revision,
        "inputs": body,
        "benchmark": row,
    }


def build(caller_dep) -> APIRouter:
    router = APIRouter()

    @router.post("/simulations/compare")
    def compare(body: Compare, caller=caller_dep):
        verify_context(body.context, caller)
        return evaluate(body)

    return router
