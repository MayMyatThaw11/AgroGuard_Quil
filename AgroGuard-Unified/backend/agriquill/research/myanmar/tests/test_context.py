from pipeline.context import extract_context


def test_disaster_rows_preserve_damage_and_loss():
    page = """POST-DISASTER NEEDS ASSESSMENT
Table 6. Geographic distribution of damages and losses
Damage Losses Total effects
Ayeyarwady 7,808.4 0.1 7,808.3 158,348.8 0.0 158,348.8 166,157.3 0.1 166,157.1
"""
    result = extract_context([page], "floods")
    row = result["events"][0]
    assert row["damage_mmk"] == 7808400000
    assert row["loss_mmk"] == 158348800000
    assert row["total_effects_mmk"] == 166157300000
    assert row["source_page"] == 1
    assert row["region_id"] == "Ayeyarwady"
    assert result["rejected"]


def test_disaster_inconsistent_components_quarantined():
    page = """POST-DISASTER NEEDS ASSESSMENT
Table 6. Geographic distribution of damages and losses
Damage Losses Total effects
Bago 10.0 0.0 10.0 20.0 0.0 20.0 99.0 0.0 99.0
"""
    result = extract_context([page], "floods")
    assert not result["events"]
    assert any(r["reason"] == "Components do not reconcile" for r in result["rejected"])


def test_gdp_base_and_partial_period():
    page = """Table 4.02 (At Constant Producers' Prices)
1 2017-2018 *
100.0 20.0 5.0 1.0 26.0 20.0 5.0 1.0 26.0
2 2021-2022**
(Oct-Mar)
100.0 *** 20.0 *** 5.0 *** 1.0 *** 26.0 *** 20.0 *** 5.0 *** 1.0 *** 26.0 ***
"""
    rows = extract_context([page], "annual")["economy"]
    assert len(rows) == 2
    assert rows[0]["base_year"] == "2010-2011"
    assert rows[1]["base_year"] == "2015-2016"
    assert rows[1]["period"] == "six months"


def test_earliest_constant_gdp_base():
    page = """Table 4.02 (At Constant Producers' Prices)
1 2013-2014 *
48879158.5 10959270.5 4217589.2 169246.2 15346105.9 22.4 8.6 0.4 31.4
"""
    row = extract_context([page], "2351")["economy"][0]
    assert row["base_year"] == "2010-2011"
    assert row["gdp_mmk"] == 48879158500000


def test_weather_trace_and_missing_values():
    page = """Table 1.02 Monthly Temperature and Rainfall at Reporting Stations ( 2025 )
1. Kachin State
Myitkyina 27.2 7.9 Trace 2 28.4 8.7 1 0 32.2 12.3 6 2
Mohnyin * * * * * * * * * * * *
"""
    rows = extract_context([page], "annual")["weather"]
    assert len(rows) == 3
    assert rows[0]["rainfall_mm"] is None
    assert rows[0]["rainfall_note"]
    assert rows[1]["rainfall_mm"] == 1
    assert rows[2]["month"] == 3


def test_paddy_price_units_and_years():
    page = """Prices of Selected Crops at Harvest Time
S.N Crop Unit 2019-2020 2020-2021 2021-2022
(Apr-Mar)
2022-2023 (1) (2) (3) (4) (5) (6)
Summer 100 Basket 520,000 700,000 650,000 951,000
"""
    rows = extract_context([page], "annual")["prices"]
    assert len(rows) == 4
    assert rows[2]["year"] == "2021-2022"
    assert rows[2]["period"] == "annual"
    assert rows[-1]["year"] == "2022-2023"
    assert rows[-1]["price_kyat"] == 951000
    assert rows[-1]["unit"] == "Kyat per 100 Basket"


def test_ambiguous_and_explicit_price_periods():
    page = """Prices of Selected Crops at Harvest Time
S.N Crop Unit 2018 (Apr-Sep) 2021-2022 (Oct-Mar) 2022-2023 (1)
Monsoon 100 Basket 750,400 810,000 910,000
"""
    rows = extract_context([page], "annual")["prices"]
    assert [row["period"] for row in rows] == ["Apr-Sep", "Oct-Mar", "annual"]
    page = page.replace(" (Oct-Mar)", "")
    assert extract_context([page], "annual")["prices"][1]["period"] is None


def test_gdp_uses_explicit_period_annotations():
    page = """Table 4.02 (At Constant Producers' Prices)
1 2021-2022** (Apr-Mar)
100.0 20.0 5.0 1.0 26.0 20.0 5.0 1.0 26.0
2 2018 *
100.0 20.0 5.0 1.0 26.0 20.0 5.0 1.0 26.0
"""
    rows = extract_context([page], "annual")["economy"]
    assert [row["period"] for row in rows] == ["annual", None]


def test_crop_damage_uses_total_columns_and_deduplicates():
    page = """Crops Affected by States and Regions
2019-2020
End of September, 2020
6 Sagaing 24498 12773 6072 165176 44777 219 32 12 2285 477 192178 58059 6084
3 Kayah 1122 594 1122 594
"""
    rows = extract_context([page, page], "moali15")["events"]
    assert len(rows) == 2
    assert rows[0]["affected_area_acres"] == 192178
    assert rows[0]["replanted_area_acres"] == 6084
    assert rows[1]["replanted_area_acres"] is None
