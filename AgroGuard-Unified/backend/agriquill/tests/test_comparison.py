import pytest
from pydantic import ValidationError

from agriquill.comparison import Worksheet, calculate


def sheet(**extra):
    return Worksheet(
        start="2027-01-01",
        end="2027-12-31",
        usable_ha=1,
        area_source="simulated",
        rice_days=130,
        rice_cycles=1,
        paddy_price_mmk_kg=1 / 9,
        costs_mmk=dict(seed=0, field_inputs=0, labor=0, water=0, energy=0, transport=0, shared=0),
        enterprise=dict(
            dict(
                kind="fish",
                species="Rohu",
                exclusive_ha=0.1,
                cycle_days=90,
                cycles=1,
                stocked_per_cycle=10,
                survival_pct=60,
                harvest_kg=0.5,
                price_mmk_per_unit=300,
                stock_mmk=1000,
                extra_mmk=0,
                feed_mmk=0,
            ),
            **extra,
        ),
    )


def test_area_and_sales():
    tiny = calculate(sheet(harvest_kg=5e-324), 4)
    assert tiny["mixed"]["break_even_mmk"] is None
    assert "break_even_out_of_range" in tiny["mixed"]["missing"]
    result = calculate(sheet(), 4)
    assert result["mixed"]["paddy_tonnes"] == 3.6
    assert result["mixed"]["break_even_mmk"] == 200
    assert result["mixed"]["margin_mmk"] == 300
    assert result["difference_mmk"] == pytest.approx(300 - 4000 / 9)
    assert calculate(sheet(survival_pct=0), 4)["mixed"]["break_even_mmk"] is None
    assert calculate(sheet(feed_mmk=None), 4)["difference_mmk"] is None
    assert calculate(sheet(kind="poultry", harvest_kg=None), 4)["mixed"]["quantity"] == 6


@pytest.mark.parametrize(
    "changes",
    [
        {"exclusive_ha": 1},
        {"survival_pct": 101},
        {"cycles": 5},
        {"feed_mmk": -1},
        {"kind": "poultry"},
        {"stock_mmk": float("nan")},
        {"kind": "shrimp", "exclusive_ha": 0},
    ],
)
def test_invalid(changes):
    with pytest.raises(ValidationError):
        sheet(**changes)


def test_transfer_and_undo(monkeypatch):
    from fastapi import HTTPException

    from agriquill.api import benchmarks
    from agriquill.api.comparison import Compare, evaluate

    row = dict(
        region_id="Ayeyarwady",
        crop_id="paddy",
        season="unspecified",
        available_on="2020-01-01",
        yield_tonnes_per_ha=4.5,
    )
    monkeypatch.setattr(benchmarks, "resolve", lambda key, version: row)
    body = Compare(
        context=dict(
            mode="example",
            farm_id="demo-delta",
            parcel_id="P1",
            contract_hash=None,
            region_id="Ayeyarwady",
            crop_id="paddy",
            scenario_id="demo",
        ),
        revision=1,
        worksheet=sheet(),
        independent_yield=3,
        benchmark=dict(benchmark_id="fixture", version="test", target="aggregate_paddy_t_ha"),
    )
    assert evaluate(body)["yield_t_ha"] == 4.5
    body.benchmark.override = 0
    assert evaluate(body)["yield_t_ha"] == 0
    assert evaluate(body)["benchmark"]["yield_tonnes_per_ha"] == 4.5
    for key, invalid in dict(
        region_id="Mon", crop_id="maize", season="summer", available_on="2099-01-01"
    ).items():
        original = row[key]
        row[key] = invalid
        with pytest.raises(HTTPException) as exc:
            evaluate(body)
        assert exc.value.status_code == 422
        row[key] = original
    body.benchmark = None
    assert evaluate(body)["yield_t_ha"] == 3
