import pandas as pd
import pytest
from pipeline.training import metrics, pairs, snapshot


def row(year, entered, value, source):
    return dict(
        region_id="Kayin",
        crop_id="maize",
        season="unspecified",
        year=year,
        entered_date=entered,
        source_id=source,
        sha256="fixture",
        source_table="test",
        source_page=1,
        yield_tonnes_per_ha=value,
        harvested_area_ha=10 * value,
    )


def test_revision_and_target_measurements_cannot_enter_features():
    table = pd.DataFrame(
        [
            row(2019, "2023-04-01", 1, "old"),
            row(2021, "2023-04-01", 3, "old"),
            row(2021, "2026-06-01", 9, "revision"),
            row(2021, None, 11, "unknown"),
            row(2023, "2026-06-01", 8, "label"),
        ]
    )
    history = snapshot(table, "2023-04-30")
    assert set(history.source_id) == {"old"}
    case = pairs(history, table[table.year == 2023]).iloc[0]
    assert case["last"] == 3 and case["mean"] == 2 and case.lag_ha == 30
    assert case.actual == 8 and case.lag_source_id == "old"
    assert pairs(history, table[table.year == 2023].assign(season="winter")).empty


def test_zero_denominators_and_mae():
    result = metrics(pd.Series([0.0, 0.0]), pd.Series([1.0, 2.0]))
    assert result["wape_pct"] is None and result["r2"] is None
    assert result["mae"] == pytest.approx(1.5)
