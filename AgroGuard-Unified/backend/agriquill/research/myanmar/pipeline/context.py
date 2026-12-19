import re

REGIONS = (
    "Ayeyarwady",
    "Bago",
    "Chin",
    "Kachin",
    "Kayah",
    "Kayin",
    "Magway",
    "Mandalay",
    "Mon",
    "Nay Pyi Taw",
    "Rakhine",
    "Sagaing",
    "Shan",
    "Yangon",
)
NUMBER = r"\d[\d,]*(?:\.\d+)?"
WEATHER_REGIONS = {
    "Kachin State": "Kachin",
    "Kayah State": "Kayah",
    "Kayin State": "Kayin",
    "Chin State": "Chin",
    "Sagaing Region": "Sagaing",
    "Taninthayi Region": "Tanintharyi",
    "Bago Region": "Bago",
    "Magway Region": "Magway",
    "Mandalay Region": "Mandalay",
    "Mon State": "Mon",
    "Rakhine State": "Rakhine",
    "Yangon Region": "Yangon",
    "Shan State": "Shan",
    "Ayeyawady Region": "Ayeyarwady",
    "Nay Pyi Taw": "Naypyidaw",
}


def _weather_pages(pages, source_id, result):
    for index, text in enumerate(pages):
        if "Table 1.02 Monthly Temperature and Rainfall at Reporting Stations ( 2025 )" not in text:
            continue
        for offset in range(min(4, len(pages) - index)):
            region = None
            region_name = None
            for line in re.split(r"[\r\n]+", pages[index + offset]):
                line = line.strip()
                header = re.fullmatch(r"\d+\.\s*(.+)", line)
                if header:
                    region_name = header.group(1)
                    region = WEATHER_REGIONS.get(region_name)
                    continue
                row = re.fullmatch(
                    r"([A-Za-z][A-Za-z -]*?)\s+((?:(?:-?\d+(?:\.\d+)?|Trace|\*)\s+){11}"
                    r"(?:-?\d+(?:\.\d+)?|Trace|\*))",
                    line,
                )
                if not region or not row:
                    continue
                values = row.group(2).split()
                for quarter in range(3):
                    high, low, rain, days = values[quarter * 4 : quarter * 4 + 4]
                    if "*" in (high, low, rain, days):
                        continue
                    result["weather"].append(
                        {
                            **_base(source_id, "1.02", index + offset + 1, region, region_name),
                            "station": row.group(1),
                            "year": 2025,
                            "month": offset * 3 + quarter + 1,
                            "temperature_max_c": float(high),
                            "temperature_min_c": float(low),
                            "rainfall_mm": None if rain == "Trace" else float(rain),
                            "rainfall_note": "Trace, unmeasurable" if rain == "Trace" else None,
                            "rainy_days": int(days),
                            "evidence": "official statistics",
                        }
                    )
        break


def _number(value):
    return float(value.replace(",", ""))


def _period_label(annotation, year):
    compact = re.sub(r"\s+", "", annotation).lower()
    if "apr-sep" in compact:
        return "Apr-Sep"
    if "oct-mar" in compact:
        return "Oct-Mar"
    if "apr-mar" in compact:
        return "annual"
    return None if year in ("2018", "2021-2022") else "annual"


def _base(source_id, table, page, region="Union", name=None):
    return {
        "source_id": source_id,
        "source_table": table,
        "source_page": page,
        "region_id": region,
        "region_name": name or region,
    }


def _crop_damage(text, source_id, page, result):
    names = {
        "Nay Pyi Taw": "Naypyidaw",
        "Kachin": "Kachin",
        "Kayah": "Kayah",
        "Kayin": "Kayin",
        "Chin": "Chin",
        "Sagaing": "Sagaing",
        "Bogo": "Bago",
        "Magwe": "Magway",
        "Mandalay": "Mandalay",
        "Rakhine": "Rakhine",
        "Yangon": "Yangon",
        "Shan": "Shan",
        "Ayeyarwaddy": "Ayeyarwady",
    }
    two_columns = {"Kayah", "Kayin", "Chin", "Rakhine"}
    for line in re.split(r"[\r\n]+", text):
        match = re.fullmatch(r"\s*\d+\s+(.+?)\s+((?:\d+\s+)*\d+)\s*", line)
        if not match or match.group(1) not in names:
            continue
        name = match.group(1)
        values = [int(v) for v in match.group(2).split()]
        count = 2 if name in two_columns else 3
        if len(values) < count * 2:
            continue
        affected, damaged = values[-count:][:2]
        replanted = values[-1] if count == 3 else None
        if damaged > affected or (replanted is not None and replanted > damaged):
            result["rejected"].append(
                {
                    **_base(source_id, "Crops affected", page, names[name], name),
                    "reason": "Area components inconsistent",
                }
            )
            continue
        result["events"].append(
            {
                **_base(source_id, "Crops affected", page, names[name], name),
                "event": "Crop damage from multiple hazards",
                "period": "2019-2020",
                "affected_area_acres": affected,
                "damaged_area_acres": damaged,
                "replanted_area_acres": replanted,
                "unit": "acres",
                "evidence": "official statistics",
            }
        )


def extract_context(pages: list[str], source_id: str) -> dict[str, list[dict]]:
    result = {key: [] for key in ("economy", "events", "weather", "prices", "rejected")}
    _weather_pages(pages, source_id, result)
    seen = set()
    for page, text in enumerate(pages, 1):
        if text in seen:
            continue
        seen.add(text)
        if (
            "Crops Affected by States and Regions" in text
            and "2019-2020" in text
            and "End of September, 2020" in text
        ):
            _crop_damage(text, source_id, page, result)
        if (
            "POST-DISASTER NEEDS ASSESSMENT" in text
            and "Table 6." in text
            and "Geographic" in text
            and "Damage Losses Total effects" in text
        ):
            for region in REGIONS:
                match = re.search(
                    r"(?m)^\s*"
                    + re.escape(region)
                    + r"\s+("
                    + NUMBER
                    + r"(?:\s+"
                    + NUMBER
                    + r"){8})\s*\r?$",
                    text,
                )
                if not match:
                    result["rejected"].append(
                        {
                            **_base(source_id, "6", page, region),
                            "reason": "Missing or ambiguous regional row",
                        }
                    )
                    continue
                values = [_number(v) for v in match.group(1).split()]
                damage, loss, total = values[0], values[3], values[6]
                if abs(damage + loss - total) > 0.21:
                    result["rejected"].append(
                        {
                            **_base(source_id, "6", page, region),
                            "reason": "Components do not reconcile",
                        }
                    )
                    continue
                region_id = "Naypyidaw" if region == "Nay Pyi Taw" else region
                result["events"].append(
                    {
                        **_base(source_id, "6", page, region_id, region),
                        "event": "Floods and landslides",
                        "period": "July–September 2015",
                        "sector": "Agriculture, livestock and fisheries",
                        "damage_mmk": round(damage * 1_000_000),
                        "loss_mmk": round(loss * 1_000_000),
                        "total_effects_mmk": round(total * 1_000_000),
                        "unit": "MMK",
                        "raw_unit": "million MMK",
                        "evidence": "estimated",
                    }
                )
        for table, price_type, marker in (
            ("4.02", "constant", "At Constant Producers' Prices"),
            ("4.03", "current", "At Current Producers' Prices"),
        ):
            if f"Table {table}" not in text or marker not in text:
                continue
            rows = list(re.finditer(r"(?m)^\s*(\d{1,2})\s+(\d{4}(?:-\d{4})?)\b", text))
            for i, row in enumerate(rows):
                segment = text[row.end() : rows[i + 1].start() if i + 1 < len(rows) else len(text)]
                segment = re.sub(r"(?<=\d)\s*\*+", "", segment)
                values_match = re.search(r"\d[\d,]*\.\d+(?:\s+\d[\d,]*\.\d+){8}", segment)
                if not values_match:
                    continue
                values = [_number(v.rstrip("*")) for v in values_match.group().split()]
                year = row.group(2)
                base = (
                    (
                        "2010-2011"
                        if year
                        in ("2013-2014", "2014-2015", "2015-2016", "2016-2017", "2017-2018", "2018")
                        else "2015-2016"
                    )
                    if price_type == "constant"
                    else None
                )
                annotation = segment[: values_match.start()]
                label = _period_label(annotation, year)
                period = "six months" if label in ("Apr-Sep", "Oct-Mar") else label
                result["economy"].append(
                    {
                        **_base(source_id, table, page),
                        "year": year,
                        "period": period,
                        "price_type": price_type,
                        "base_year": base,
                        "gdp_mmk": round(values[0] * 1_000_000),
                        "agriculture_mmk": round(values[1] * 1_000_000),
                        "livestock_fishery_mmk": round(values[2] * 1_000_000),
                        "forestry_mmk": round(values[3] * 1_000_000),
                        "agriculture_livestock_forestry_mmk": round(values[4] * 1_000_000),
                        "agriculture_share_pct": values[5],
                        "total_share_pct": values[8],
                        "unit": "MMK",
                        "raw_unit": "million MMK",
                        "evidence": "official statistics",
                    }
                )
        if "Prices of Selected Crops at Harvest Time" in text and re.search(
            r"S\.N\.?\s+Crop\s+Unit", text
        ):
            header = re.search(r"S\.N\.?\s+Crop\s+Unit\s+(.*?)\(1\)", text, re.S)
            years = re.findall(r"\b\d{4}(?:-\d{4})?\b", header.group(1)) if header else []
            periods = {}
            if header:
                matches = list(re.finditer(r"\b\d{4}(?:-\d{4})?\b", header.group(1)))
                for i, match in enumerate(matches):
                    end = matches[i + 1].start() if i + 1 < len(matches) else len(header.group(1))
                    periods[match.group()] = _period_label(
                        header.group(1)[match.end() : end], match.group()
                    )
            if not years:
                result["rejected"].append(
                    {**_base(source_id, "4.01", page), "reason": "Price year header unavailable"}
                )
                continue
            for line in re.split(r"[\r\n]+", text):
                match = re.fullmatch(
                    r"\s*(Summer|Monsoon) (100 Basket) ((?:[\d,]+|-)(?:\s+(?:[\d,]+|-))*)\s*",
                    line,
                    re.I,
                )
                if match:
                    values = match.group(3).split()
                    if len(values) != len(years):
                        result["rejected"].append(
                            {
                                **_base(source_id, "4.01", page),
                                "reason": "Price columns do not match year header",
                            }
                        )
                        continue
                    for year, value in zip(years, values, strict=False):
                        if value == "-":
                            continue
                        result["prices"].append(
                            {
                                **_base(source_id, "4.01", page),
                                "crop": "Paddy",
                                "season": match.group(1),
                                "year": year,
                                "price_kyat": _number(value),
                                "period": periods[year],
                                "unit": "Kyat per 100 Basket",
                                "evidence": "official statistics",
                            }
                        )
    return result
