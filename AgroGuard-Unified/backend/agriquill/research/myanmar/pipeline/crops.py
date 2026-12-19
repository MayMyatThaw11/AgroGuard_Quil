import re

REGIONS = {
    "Kachin State": "Kachin",
    "Kayah State": "Kayah",
    "Kayin State": "Kayin",
    "Chin State": "Chin",
    "Mon State": "Mon",
    "Rakhine State": "Rakhine",
    "Shan State": "Shan",
    "Sagaing Region": "Sagaing",
    "Bago Region": "Bago",
    "Magway Region": "Magway",
    "Mandalay Region": "Mandalay",
    "Tanintharyi Region": "Tanintharyi",
    "Taninthayi Region": "Tanintharyi",
    "Yangon Region": "Yangon",
    "Ayeyawady Region": "Ayeyarwady",
    "Nay Pyi Taw": "Naypyidaw",
}
LAYOUTS = [
    (
        "Groun-",
        [
            ("paddy", ""),
            ("wheat", ""),
            ("maize", ""),
            ("groundnut", "rain"),
            ("groundnut", "winter"),
            ("sesame", "early"),
            ("sesame", "late"),
            ("sesame", "summer"),
            ("sunflower", ""),
        ],
    ),
    (
        "Matpe",
        [
            ("black_gram", ""),
            ("green_gram", ""),
            ("cowpea", ""),
            ("sultani_bean", ""),
            ("sultapya_bean", ""),
            ("rice_bean", ""),
            ("duffin_bean", ""),
            ("lablab_bean", ""),
        ],
    ),
    (
        "Pegya",
        [
            ("lima_bean", ""),
            ("lentil", ""),
            ("krishna_mung", ""),
            ("butter_bean", ""),
            ("pelun", ""),
            ("pigeon_pea", ""),
            ("garden_pea", ""),
            ("chickpea", ""),
            ("soybean", ""),
            ("other_pulses", ""),
        ],
    ),
    (
        "Chillies",
        [
            ("chillies", ""),
            ("onion", ""),
            ("garlic", ""),
            ("tobacco_virginia", ""),
            ("tobacco_myanmar", ""),
            ("betel_nut", ""),
            ("betel_leaves", ""),
        ],
    ),
    (
        "Tea Coffee Sugarcane",
        [
            ("tea", ""),
            ("coffee", ""),
            ("sugarcane", ""),
            ("toddy_palm", ""),
            ("potato", ""),
            ("plantain", ""),
            ("vegetables", ""),
            ("fruits", ""),
        ],
    ),
    (
        "Cotton Cotton Cotton",
        [
            ("cotton_wagyi", ""),
            ("cotton_mahlaing_5_6", ""),
            ("cotton_long_staple", ""),
            ("jute", ""),
            ("cassava", ""),
            ("rubber", ""),
            ("coconut", ""),
            ("medicinal_plants", ""),
        ],
    ),
]
NATIONAL_HEADERS = [
    "Groun-",
    "Matpe",
    "Pegya",
    "Spices and condiments",
    "Toddy",
    "Cotton Cotton Cotton",
]
YEAR = r"(?P<year>\d{4}-\d{4})(?P<star>\*)?"
SOWN = re.compile(r"^(?:(?P<region>.*?)\s+)?" + YEAR + r"\s+Sown Acre\s+(?P<values>.*)$")
NUMBER = re.compile(r"(?:\d+|\d{1,3}(?:,\d{3})+)$")


def _numbers(value, count):
    tokens = value.split()
    if len(tokens) != count or any(t != "-" and not NUMBER.fullmatch(t) for t in tokens):
        raise ValueError("invalid numeric columns")
    return [None if t == "-" else int(t.replace(",", "")) for t in tokens]


def extract_crops(pages: list[str], source_id: str) -> tuple[list[dict], list[dict]]:
    accepted, rejected = [], []
    seen_pages, seen_rows = set(), set()
    for page_no, page in enumerate(pages, 1):
        if page in seen_pages:
            continue
        seen_pages.add(page)
        table = (
            "3.03"
            if re.search(r"Table 3\.03\s+Sown Acreage", page)
            else "3.02"
            if re.search(r"Table 3\.02\s+Sown Acreage", page)
            else None
        )
        if not table:
            continue
        lines = [
            re.sub(r"(\d{4})-\s+(\d{4})", r"\1-\2", line.strip())
            for line in page.splitlines()
            if line.strip()
        ]
        header = lines[0].removeprefix("Unit ")
        markers = [x[0] for x in LAYOUTS] if table == "3.03" else NATIONAL_HEADERS
        index = next((i for i, marker in enumerate(markers) if header.startswith(marker)), None)
        if index is None:
            rejected.append({"source_page": page_no, "reason": "unrecognized header"})
            continue
        required = [
            ("Groun-", "Sesa-", "(Rain)", "(Summer)"),
            ("Matpe", "Pedisein", "Bocatepe", "Pegyi"),
            ("Pegya", "Peyazar", "Panauk", "Other"),
            ("Chillies", "Onion", "Garlic", "Betel leaves")
            if table == "3.03"
            else ("Spices and condiments", "Tobacco", "Virginia", "Myanmar"),
            ("Tea Coffee Sugarcane", "Potato", "Plantain")
            if table == "3.03"
            else ("Toddy", "Palm", "Beverage", "Vegetables"),
            ("Cotton Cotton Cotton", "Jute", "Cassava", "Rubber"),
        ][index]
        if not all(s in page for s in required):
            rejected.append({"source_page": page_no, "reason": "header mismatch"})
            continue
        crops = LAYOUTS[index][1]
        if table == "3.02" and source_id in {"2351", "2361"}:
            detached = [
                s
                for i, s in enumerate(lines[:-1])
                if re.fullmatch(r"\d{4}-\d{4}", s) and lines[i + 1] == "(Apr-Mar)"
            ]
            slots = [i for i, s in enumerate(lines) if s.startswith("Sown Acre ")]
            expected = ["2021-2022"] if source_id == "2351" else ["2021-2022", "2022-2023"]
            if slots and detached == expected and len(detached) == len(slots):
                for i, label in zip(slots, detached, strict=False):
                    lines[i] = label + " " + lines[i]
                    lines[i + 1] = "(Apr-Mar) " + lines[i + 1]
            elif slots:
                rejected.append({"source_page": page_no, "reason": "unmatched Union year columns"})
        region = "Union" if table == "3.02" else None
        region_name = region
        for pos, line in enumerate(lines):
            if table == "3.03":
                for name, canonical in REGIONS.items():
                    if line.startswith(name + " "):
                        region_name, region = name, canonical
                        break
            match = SOWN.fullmatch(line)
            if not match:
                continue
            raw_region = match["region"]
            if raw_region:
                region = REGIONS.get(raw_region, raw_region if raw_region == "Union" else None)
                region_name = raw_region
            year = match["year"]
            try:
                if region is None:
                    raise ValueError("unknown region")
                if int(year[5:]) != int(year[:4]) + 1:
                    raise ValueError("invalid reporting period")
                if pos + 2 >= len(lines):
                    raise ValueError("incomplete measurement group")
                harvest_line = lines[pos + 1]
                april_year = harvest_line.startswith("(Apr-Mar)")
                harvest_line = harvest_line.removeprefix("(Apr-Mar)").strip()
                if not harvest_line.startswith("Harvested Acre ") or not lines[pos + 2].startswith(
                    "Production Ton "
                ):
                    raise ValueError("incomplete measurement group")
                row_crops = crops[:-1] if index == 0 and "Sunflower" not in page else crops
                count = len(row_crops)
                sown = _numbers(match["values"], count)
                harvested = _numbers(harvest_line[len("Harvested Acre ") :], count)
                production = _numbers(lines[pos + 2][len("Production Ton ") :], count)
            except ValueError as exc:
                rejected.append(
                    {
                        "source_page": page_no,
                        "reason": str(exc),
                        "reporting_period": year,
                        "region_name": raw_region,
                    }
                )
                continue
            for col, (crop, season) in enumerate(row_crops):
                if crop in {"plantain", "coconut"}:
                    rejected.append(
                        {
                            "source_page": page_no,
                            "reason": "production uses non-ton unit",
                            "crop_id": crop,
                            "reporting_period": year,
                            "region_id": region,
                        }
                    )
                    continue
                a, h, p = sown[col], harvested[col], production[col]
                key = (region, year, crop, season)
                if key in seen_rows:
                    rejected.append(
                        {
                            "source_page": page_no,
                            "reason": "duplicate observation",
                            "crop_id": crop,
                            "reporting_period": year,
                            "region_id": region,
                        }
                    )
                    continue
                if a is None or h is None or p is None:
                    rejected.append(
                        {
                            "source_page": page_no,
                            "reason": "nil or negligible measurement",
                            "crop_id": crop,
                            "reporting_period": year,
                            "region_id": region,
                        }
                    )
                    continue
                if h > a or (h == 0 and p > 0):
                    rejected.append(
                        {
                            "source_page": page_no,
                            "reason": "inconsistent area or production",
                            "crop_id": crop,
                            "reporting_period": year,
                            "region_id": region,
                        }
                    )
                    continue
                seen_rows.add(key)
                ha, harvested_ha, tonnes = a * 0.4047, h * 0.4047, p * 1.016
                accepted.append(
                    {
                        "region_name": region_name,
                        "region_id": region,
                        "crop_id": crop,
                        "crop_name": crop.replace("_", " ").title(),
                        "season": season or "unspecified",
                        "reporting_period": year,
                        "year": int(year[:4]),
                        "period_start": f"{year[:4]}-04-01"
                        if april_year
                        else f"{year[:4]}-07-01"
                        if match["star"]
                        else None,
                        "period_end": f"{year[5:]}-03-31"
                        if april_year
                        else f"{year[5:]}-06-30"
                        if match["star"]
                        else None,
                        "raw_sown_acres": a,
                        "raw_harvested_acres": h,
                        "raw_production_ton": p,
                        "sown_area_ha": ha,
                        "harvested_area_ha": harvested_ha,
                        "production_tonnes": tonnes,
                        "yield_tonnes_per_ha": tonnes / harvested_ha if harvested_ha else None,
                        "source_id": source_id,
                        "source_page": page_no,
                        "source_table": table,
                        "data_quality_status": "reported_converted",
                    }
                )
    return accepted, rejected
