from pipeline.crops import extract_crops

CEREALS = """Groun- Groun- Sesa- Sesa- Sesa
(Rain) (Winter) (Early) (Late) (Summer)
Kachin State 2019-2020* Sown Acre 477,017 73 68,197 1,405 26,686 4,070 16,881 - 508
Harvested Acre 476,849 73 59,105 1,405 26,686 4,059 16,881 - 508
Production Ton 676,696 36 89,144 626 16,886 1,000 5,107 - 201
Sunflower
Table 3.03 Sown Acreage, Harvested Acreage and Production of Selected Crops
"""

PULSES = """Pegya Peyazar Panauk Butter Pelun PesingonSadawpe Gram Peboke Other
(Lima (Lentil (Krishna Bean (Pigeon (Garden (Chick (Soy Pulses
bean) bean) mung) pea) pea) pea) bean)
2019-2020* Sown Acre 28,267 2,678 189,293 177,767 295,716 1,091,705 112,321 938,171 339,727 639,724
Harvested Acre 28,265 2,678 189,293 177,734 295,716 1,091,685 112,302 938,029 339,706 639,698
Production Ton 12,207 732 45,587 80,132 104,766 347,535 40,510 499,438 141,939 248,449
Table 3.02 Sown Acreage, Harvested Acreage and Production of Selected Crops(Union)
"""


def test_cereals_conversion_and_missing():
    rows, rejected = extract_crops([CEREALS], "2371")
    paddy = next(r for r in rows if r["crop_id"] == "paddy")
    assert paddy["region_id"] == "Kachin"
    assert paddy["region_name"] == "Kachin State"
    assert paddy["source_page"] == 1
    assert paddy["period_start"] == "2019-07-01"
    assert paddy["production_tonnes"] == 676696 * 1.016
    assert paddy["yield_tonnes_per_ha"] == (676696 * 1.016) / (476849 * 0.4047)
    assert any(
        r["crop_id"] == "sesame" and r["reason"] == "nil or negligible measurement"
        for r in rejected
    )


def test_union_pulse_columns_and_duplicate_pages():
    rows, rejected = extract_crops([PULSES, PULSES], "2371")
    assert len(rows) == 10
    assert not rejected
    assert all(r["region_id"] == "Union" for r in rows)
    assert next(r for r in rows if r["crop_id"] == "pigeon_pea")["raw_sown_acres"] == 1091705
    assert next(r for r in rows if r["crop_id"] == "soybean")["raw_sown_acres"] == 339727


def test_invalid_columns_rejected():
    rows, rejected = extract_crops([CEREALS.replace("476,849 73", "476,849")], "2371")
    assert not rows
    assert rejected[0]["reason"] == "invalid numeric columns"


def test_short_period_excluded():
    rows, _ = extract_crops([CEREALS.replace("2019-2020*", "2018(Apr-Sep)")], "2361")
    assert not rows
