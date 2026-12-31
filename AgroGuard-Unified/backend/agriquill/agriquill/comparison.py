from datetime import date
from math import isfinite
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

Amount = Annotated[float, Field(ge=0, le=1e15, strict=True, allow_inf_nan=False)]
Positive = Annotated[Amount, Field(gt=0)]
Days = Annotated[int, Field(gt=0, le=3660, strict=True)]


class Inputs(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Costs(Inputs):
    seed: Amount | None = None
    field_inputs: Amount | None = None
    labor: Amount | None = None
    water: Amount | None = None
    energy: Amount | None = None
    transport: Amount | None = None
    shared: Amount | None = None


class Enterprise(Inputs):
    kind: Literal["fish", "shrimp", "poultry"]
    species: str = Field(min_length=1, max_length=80, pattern=r"\S")
    exclusive_ha: Amount
    cycle_days: Days
    cycles: int = Field(ge=1, le=100, strict=True)
    stocked_per_cycle: int = Field(ge=0, le=10**9, strict=True)
    survival_pct: float = Field(ge=0, le=100, strict=True, allow_inf_nan=False)
    harvest_kg: Positive | None = None
    salinity_ppt: float | None = Field(default=None, ge=0, le=100, strict=True, allow_inf_nan=False)
    price_mmk_per_unit: Amount | None = None
    stock_mmk: Amount | None = None
    feed_mmk: Amount | None = None
    extra_mmk: Amount | None = None

    @model_validator(mode="after")
    def check_units(self):
        if self.kind == "poultry":
            if self.harvest_kg is not None or self.salinity_ppt is not None:
                raise ValueError("Poultry sales use birds, without aquatic inputs")
        elif self.harvest_kg is None:
            raise ValueError("harvest_kg required for aquatic sales")
        if self.kind != "fish" and not self.exclusive_ha:
            raise ValueError("exclusive_ha required for a separate pond or flock")
        return self


class Worksheet(Inputs):
    start: date
    end: date
    usable_ha: Positive
    area_source: Literal["simulated"]
    rice_days: Days
    rice_cycles: int = Field(ge=1, le=100, strict=True)
    paddy_price_mmk_kg: Amount | None = None
    costs_mmk: Costs
    enterprise: Enterprise

    @model_validator(mode="after")
    def check_interval(self):
        days = (self.end - self.start).days + 1
        other = self.enterprise
        if self.rice_days * self.rice_cycles > days or other.cycle_days * other.cycles > days:
            raise ValueError("Cycles must fit the same inclusive accounting interval")
        if other.exclusive_ha >= self.usable_ha:
            raise ValueError("exclusive_ha must leave land for paddy")
        return self


def assumptions(sheet: Worksheet, basis: dict) -> list[dict]:
    animal = sheet.enterprise
    per = "MMK/bird" if animal.kind == "poultry" else "MMK/kg"
    rows = [
        ("usable_ha", sheet.usable_ha, "ha"),
        ("rice_cycles", sheet.rice_cycles, "cycles"),
        ("paddy_price", sheet.paddy_price_mmk_kg, "MMK/kg"),
        *((name, value, "MMK") for name, value in sheet.costs_mmk.model_dump().items()),
        ("exclusive_ha", animal.exclusive_ha, "ha"),
        ("cycles", animal.cycles, "cycles"),
        ("stocked_per_cycle", animal.stocked_per_cycle, "animals"),
        ("survival_pct", animal.survival_pct, "%"),
        ("enterprise_price", animal.price_mmk_per_unit, per),
        ("stock", animal.stock_mmk, "MMK"),
        ("feed", animal.feed_mmk, "MMK"),
        ("extra", animal.extra_mmk, "MMK"),
    ]
    if animal.kind != "poultry":
        rows.append(("harvest_kg", animal.harvest_kg, "kg"))
        rows.append(("salinity_ppt", animal.salinity_ppt, "ppt"))
    return [{"key": "yield", **basis, "uncertainty": None}] + [
        {
            "key": key,
            "value": value,
            "unit": unit,
            "source": "not_entered" if value is None else "entered",
            "period": f"{sheet.start}/{sheet.end}",
            "estimated": True,
            "uncertainty": None,
        }
        for key, value, unit in rows
    ]


def calculate(sheet: Worksheet, yield_t_ha: float):
    enterprise = sheet.enterprise
    unit = "bird" if enterprise.kind == "poultry" else "kg"
    quantity = (
        enterprise.stocked_per_cycle
        * enterprise.cycles
        * enterprise.survival_pct
        / 100
        * (enterprise.harvest_kg or 1)
    )
    base_costs = sheet.costs_mmk.model_dump()

    def option(mixed: bool):
        area = sheet.usable_ha - (enterprise.exclusive_ha if mixed else 0)
        paddy = area * sheet.rice_cycles * yield_t_ha
        costs = base_costs.copy()
        if mixed:
            costs.update(
                stock=enterprise.stock_mmk, feed=enterprise.feed_mmk, extra=enterprise.extra_mmk
            )
        missing = [name for name, value in costs.items() if value is None]
        total = None if missing else sum(costs.values())
        rice_sales = other_sales = None
        if sheet.paddy_price_mmk_kg is None:
            missing.append("paddy_price")
        else:
            rice_sales = paddy * 1000 * sheet.paddy_price_mmk_kg
        if mixed and enterprise.price_mmk_per_unit is None:
            missing.append("enterprise_price")
        else:
            other_sales = quantity * enterprise.price_mmk_per_unit if mixed else 0
        sales = None if rice_sales is None or other_sales is None else rice_sales + other_sales
        margin = None if total is None or sales is None else sales - total
        units = quantity if mixed else paddy * 1000
        offset = rice_sales if mixed else 0
        gap = None if total is None or offset is None else total - offset
        price = None if not units or gap is None else max(0, gap) / units
        if price is not None and not isfinite(price):
            price = None
            missing.append("break_even_out_of_range")
        return dict(
            paddy_ha_per_cycle=area,
            paddy_tonnes=paddy,
            quantity=units,
            unit=unit if mixed else "kg",
            costs_mmk=costs,
            total_mmk=total,
            sales_mmk=sales,
            margin_mmk=margin,
            missing=missing,
            break_even_mmk=price,
            covered=gap is not None and gap <= 0 and mixed,
            sensitivity_per_mmk=units,
        )

    rice, mixed = option(False), option(True)
    delta = None
    if rice["margin_mmk"] is not None and mixed["margin_mmk"] is not None:
        delta = mixed["margin_mmk"] - rice["margin_mmk"]
    return dict(
        rice=rice,
        mixed=mixed,
        difference_mmk=delta,
        yield_t_ha=yield_t_ha,
        simulated=True,
        calculation_version="shared-costs-v1",
        warnings=["TO VERIFY species, water and cycles", "Capital costs excluded"],
    )
