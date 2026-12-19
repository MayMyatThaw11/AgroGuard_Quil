import pytest

from scripts.regional_loss import evaluate


def series():
    return [
        {
            "region": "Shan",
            "month": f"{2019 + i // 12}-{i % 12 + 1:02d}",
            "source": "test",
            "cohort": "fixed",
            "observed_ha": 100,
            "lost_ha": 2 + i % 12,
        }
        for i in range(49)
    ]


def test_declines_incomplete_or_changed_samples():
    assert evaluate([])["status"] == "insufficient"
    assert evaluate(series()[:24])["status"] == "insufficient"
    for change in [
        {"region": "Mon"},
        {"cohort": "different"},
        {"month": "2019-01"},
        {"lost_ha": -1},
        {"lost_ha": None},
        {"lost_ha": 101},
        {"observed_ha": 0},
        {"source": ""},
        {"lost_ha": float("nan")},
    ]:
        rows = series()
        rows[3].update(change)
        with pytest.raises(ValueError):
            evaluate(rows)
    with pytest.raises(ValueError):
        evaluate(series()[1:25] + series()[26:])


def test_next_month_never_trains_or_selects_on_target():
    rows = series()
    out = evaluate(rows)
    assert out["status"] == "offline"
    assert out["mae_pp"]["seasonal"] == 0
    assert out["gdp_loss"] is None
    assert out["folds"][-1]["prediction"] == out["folds"][-1]["seasonal"]
    rows[-1]["lost_ha"] = 88
    again = evaluate(rows)
    for key in ("prediction", "ridge", "trees", "weight_ridge"):
        assert again["folds"][-1][key] == out["folds"][-1][key]
    assert again["mae_pp"]["seasonal"] > 0
