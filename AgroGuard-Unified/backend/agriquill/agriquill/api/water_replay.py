from datetime import date, timedelta
from typing import Annotated, Literal, Self

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, Field, model_validator

from ..rehearse import rehearse
from .scenario import ScenarioContext, verify_context

Depth = Annotated[float, Field(strict=True, ge=-500, le=500)]


class Projection(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    date: date
    p10_cm: Depth
    p50_cm: Depth
    p90_cm: Depth
    rain_mm: float = Field(strict=True, ge=0, le=2000)

    @model_validator(mode="after")
    def check_band(self) -> Self:
        if not self.p10_cm <= self.p50_cm <= self.p90_cm:
            raise ValueError("Depth quantiles must be ordered")
        if abs(self.p10_cm + self.p90_cm - 2 * self.p50_cm) > 0.015:
            raise ValueError("This rehearsal requires a symmetric depth band")
        return self


class WaterReplay(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    context: ScenarioContext
    revision: int = Field(strict=True, ge=0)
    origin: Literal["replay"]
    days: list[Projection] = Field(min_length=1, max_length=31)
    action_day: int = Field(strict=True, ge=0, le=0)
    target_cm: Depth
    floor_cm: Depth
    area_ha: float = Field(strict=True, gt=0, le=1_000_000)

    @model_validator(mode="after")
    def check_projection(self) -> Self:
        if self.context.crop_id != "paddy":
            raise ValueError("The water replay requires a paddy field")
        for previous, current in zip(self.days, self.days[1:], strict=False):
            if current.date - previous.date != timedelta(days=1):
                raise ValueError("Projection requires consecutive dates")
        if self.target_cm <= self.floor_cm or self.target_cm < self.days[self.action_day].p50_cm:
            raise ValueError("Target must exceed floor and must not imply drainage")
        return self


def build(caller_dep) -> APIRouter:
    router = APIRouter()

    @router.post("/simulations/water")
    def simulate(body: WaterReplay, caller=caller_dep):
        verify_context(body.context, caller)
        result = rehearse(
            {
                "p50": [day.p50_cm for day in body.days],
                "p90": [day.p90_cm for day in body.days],
            },
            [{"date": day.date.isoformat(), "rain_mm": day.rain_mm} for day in body.days],
            body.action_day,
            body.target_cm,
            body.floor_cm,
            body.area_ha,
        )
        return {
            **result,
            "next_day_forecasts": {
                choice: {
                    "date": body.days[1].date.isoformat(),
                    "sequence": 2,
                    "p50_cm": result["branches"][choice]["p50"][1],
                    "source": "replay-preset-v1",
                }
                for choice in ("hold", "act")
            }
            if len(body.days) > 1
            else None,
            "revision": body.revision,
            "simulated": True,
            "actuated": False,
            "origin": body.origin,
            "horizon_days": len(body.days),
            "model_version": "rehearse-v1",
            "missing": [],
            "area_ha": body.area_ha,
        }

    return router
