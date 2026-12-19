import pytest
from pipeline.outcomes import summarize


def test_overlap_and_missing_are_separate():
    common = dict(
        region_id="Mon",
        period_start="2024-01-01",
        period_end="2024-12-31",
        source_id="fixture",
        loss_observed_on="2024-10-01",
    )
    rows = [
        dict(common, farm_id="A", lost_ha=1, margin_mmk=-3),
        dict(common, farm_id="B", lost_ha=0, margin_mmk=-2),
        dict(common, farm_id="C"),
    ]
    result = list(summarize(rows))[0]
    assert result["both_farms"] == 1 and result["observed_either_farms"] == 2
    assert result["unresolved"] == 1
    assert list(summarize(rows[-1:]))[0]["reported_lost_ha"] is None
    with pytest.raises(ValueError):
        list(summarize(rows + rows))
    with pytest.raises(ValueError):
        list(summarize([dict(rows[0], loss_observed_on="2023-10-01")]))
