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
        reporting_period="2019-2020",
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
    assert evaluate(body)["yield_basis"] == {
        "value": 4.5,
        "unit": "t/ha",
        "source": "regional_record",
        "period": "2019-2020",
        "estimated": True,
    }
    body.benchmark.override = 0
    assert evaluate(body)["yield_basis"]["source"] == "edited_regional_record"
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
    undone = evaluate(body)
    assert undone["yield_t_ha"] == 3
    assert undone["yield_basis"] == {
        "value": 3,
        "unit": "t/ha",
        "source": "entered",
        "period": None,
        "estimated": True,
    }


def test_rice_and_fish_match_the_worked_case():
    fish = sheet(stocked_per_cycle=100, survival_pct=80, harvest_kg=0.5)
    result = calculate(fish, 4)
    assert result["mixed"]["paddy_tonnes"] == pytest.approx(3.6)
    assert result["mixed"]["quantity"] == pytest.approx(40)
    assert result["mixed"]["unit"] == "kg"
    displaced = result["rice"]["paddy_tonnes"] - result["mixed"]["paddy_tonnes"]
    assert displaced * 1000 == pytest.approx(400)


@pytest.mark.parametrize(
    "name", ["seed", "field_inputs", "labor", "water", "energy", "transport", "shared"]
)
def test_any_missing_shared_cost_keeps_both_margins_unknown(name):
    body = sheet().model_dump()
    body["costs_mmk"][name] = None
    result = calculate(Worksheet(**body), 4)
    for option in (result["rice"], result["mixed"]):
        assert option["margin_mmk"] is None and option["total_mmk"] is None
        assert name in option["missing"]
    assert result["difference_mmk"] is None


def test_a_missing_release_blocks_the_transfer_only(monkeypatch, tmp_path):
    from fastapi import HTTPException

    from agriquill.api import benchmarks
    from agriquill.api.comparison import Compare, evaluate

    monkeypatch.setattr(benchmarks, "SNAPSHOT", tmp_path / "absent.json")
    request = dict(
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
        independent_yield=4,
    )
    assert evaluate(Compare(**request))["mixed"]["paddy_tonnes"] == pytest.approx(3.6)
    transfer = dict(benchmark_id="x", version="y", target="aggregate_paddy_t_ha")
    with pytest.raises(HTTPException) as exc:
        evaluate(Compare(**request, benchmark=transfer))
    assert exc.value.status_code == 503


def test_every_assumption_keeps_its_source_unit_and_period_through_margin_and_undo(monkeypatch):
    from agriquill.api import benchmarks
    from agriquill.api.comparison import Compare, evaluate

    row = dict(
        region_id="Ayeyarwady",
        crop_id="paddy",
        season="unspecified",
        available_on="2020-01-01",
        yield_tonnes_per_ha=4.5,
        reporting_period="2019-2020",
    )
    monkeypatch.setattr(benchmarks, "resolve", lambda key, version: row)
    costs = dict(seed=0, field_inputs=5, labor=None, water=0, energy=0, transport=0, shared=0)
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
        worksheet=Worksheet(**{**sheet().model_dump(), "costs_mmk": costs}),
        independent_yield=3,
    )

    def lineage() -> dict:
        return {a["key"]: a for a in evaluate(body)["assumptions"]}

    before = lineage()
    assert before["yield"] == {
        "key": "yield",
        "value": 3,
        "unit": "t/ha",
        "source": "entered",
        "period": None,
        "uncertainty": None,
        "estimated": True,
    }
    assert before["seed"]["value"] == 0 and before["seed"]["source"] == "entered"
    assert before["labor"]["value"] is None and before["labor"]["source"] == "not_entered"
    assert before["paddy_price"]["unit"] == "MMK/kg"
    assert before["usable_ha"]["unit"] == "ha" and before["survival_pct"]["unit"] == "%"
    assert before["seed"]["period"] == "2027-01-01/2027-12-31"
    assert all(a["estimated"] and a["uncertainty"] is None for a in before.values())
    assert evaluate(body)["difference_mmk"] is None

    body.benchmark = dict(benchmark_id="f", version="t", target="aggregate_paddy_t_ha")
    body = Compare(**body.model_dump())
    applied = lineage()
    assert applied["yield"]["source"] == "regional_record"
    assert applied["yield"]["period"] == "2019-2020" and applied["yield"]["value"] == 4.5
    assert {k: v for k, v in applied.items() if k != "yield"} == {
        k: v for k, v in before.items() if k != "yield"
    }
    body.benchmark = None
    assert lineage() == before
