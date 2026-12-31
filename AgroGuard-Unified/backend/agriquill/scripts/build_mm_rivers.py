"""Build agriquill/data/mm_rivers.json: usual flood flows for Myanmar's official river gauge towns.

Flows: GloFAS v4 through the Open-Meteo flood API, June to October of 2003 to 2025.
Gauge readings and danger levels: DMH daily water level forecast issued 7 August 2015,
https://www.moezala.gov.mm/en/forecast/2588. Town coordinates are approximate.
The watch line is flood.WATCH_SHARE of the 2-year flood flow, because gauges pass their danger level
well before that flow. check() tests it on mm_gauge_readings.csv, one row per DMH reading.
The free API allows about 600 weighted calls a minute, so a full run takes most of an hour.
Progress is kept in the history file, and a second run carries on from it.
Usage: python scripts/build_mm_rivers.py <history.json>
"""

import csv
import json
import math
import sys
import time
from datetime import date, timedelta
from pathlib import Path

import httpx

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from agriquill.data import flood  # noqa: E402

URL = "https://flood-api.open-meteo.com/v1/flood"
YEARS = range(2003, 2026)
REPLAY = "2015-08-07"
READINGS = Path(__file__).with_name("mm_gauge_readings.csv")
# name, Burmese, river, latitude, longitude, danger level and reading in cm on 7 August 2015
TOWNS = [
    ("Myitkyina", "မြစ်ကြီးနား", "Ayeyarwady", 25.38, 97.40, 1200, 532),
    ("Bhamo", "ဗန်းမော်", "Ayeyarwady", 24.26, 97.23, 1150, 709),
    ("Katha", "ကသာ", "Ayeyarwady", 24.18, 96.33, 1040, 639),
    ("Mandalay", "မန္တလေး", "Ayeyarwady", 21.98, 96.06, 1260, 954),
    ("Nyaung Oo", "ညောင်ဦး", "Ayeyarwady", 21.20, 94.91, 2120, 2168),
    ("Magway", "မကွေး", "Ayeyarwady", 20.15, 94.92, 1700, 1733),
    ("Pyay", "ပြည်", "Ayeyarwady", 18.82, 95.21, 2900, 2962),
    ("Hinthada", "ဟင်္သာတ", "Ayeyarwady", 17.65, 95.46, 1342, 1456),
    ("Hkamti", "ခန္တီး", "Chindwin", 26.00, 95.69, 1360, 520),
    ("Homalin", "ဟုမ္မလင်း", "Chindwin", 24.87, 94.91, 2900, 2508),
    ("Mawlaik", "မော်လိုက်", "Chindwin", 23.64, 94.41, 1230, 840),
    ("Kalewa", "ကလေးဝ", "Chindwin", 23.20, 94.30, 1550, 1214),
    ("Monywa", "မုံရွာ", "Chindwin", 22.10, 95.13, 1000, 968),
    ("Toungoo", "တောင်ငူ", "Sittaung", 18.94, 96.45, 600, 376),
    ("Madauk", "မဒေါက်", "Sittaung", 17.92, 96.85, 1070, 1152),
    ("Hpa-An", "ဘားအံ", "Thanlwin", 16.88, 97.63, 750, 757),
    ("Bago", "ပဲခူး", "Bago", 17.33, 96.48, 910, 764),
]


def fetch(http: httpx.Client, **params: object) -> object:
    for _ in range(10):
        try:
            r = http.get(URL, params={"daily": "river_discharge", **params})
        except httpx.TransportError:
            time.sleep(5)
            continue
        if r.status_code == 429:
            time.sleep(62)
            continue
        r.raise_for_status()
        return r.json()
    raise SystemExit("the flood API kept refusing; run again later to carry on")


def main_cell(http: httpx.Client, lat: float, lon: float) -> list[float]:
    """Nearest cell that carries the main river, so a side stream is never picked."""
    cells = [(lat + i * 0.05, lon + j * 0.05) for i in range(-2, 3) for j in range(-2, 3)]
    rows = fetch(
        http,
        latitude=",".join(f"{a:.3f}" for a, _ in cells),
        longitude=",".join(f"{b:.3f}" for _, b in cells),
        start_date="2024-08-15",
        end_date="2024-08-15",
    )
    flows = [(r["daily"]["river_discharge"][0] or 0, r["latitude"], r["longitude"]) for r in rows]
    most = max(flows)[0]
    _, a, b = min(
        (f for f in flows if f[0] >= 0.9 * most), key=lambda f: math.hypot(f[1] - lat, f[2] - lon)
    )
    return [b, a]


def check(q2: dict[str, float]) -> dict[str, int]:
    """Set the line on the other years, judge it on the year left out, and add up the results."""
    with READINGS.open(encoding="utf-8") as file:
        rows = [
            (r["date"][:4], int(r["gauge_cm"]) > int(r["danger_cm"]), share)
            for r in csv.DictReader(file)
            for share in [float(r["model_flow_m3s"]) / q2[r["town"]]]
        ]

    def count(year_ok, line: float) -> tuple[int, int, int, int]:
        kept = [(over, share >= line) for year, over, share in rows if year_ok(year)]
        return tuple(
            sum(over is a and said is b for over, said in kept)
            for a, b in ((True, True), (True, False), (False, True), (False, False))
        )

    def skill(year: str, line: float) -> float:
        hit, miss, false, quiet = count(lambda y: y != year, line)
        return hit / max(hit + miss, 1) - false / max(false + quiet, 1)

    total = [0, 0, 0, 0]
    for year in sorted({r[0] for r in rows}):
        line = max((x / 100 for x in range(50, 111)), key=lambda c, y=year: skill(y, c))
        total = [
            a + b for a, b in zip(total, count(lambda y, held=year: y == held, line), strict=True)
        ]
    hit, miss, false, quiet = total
    with READINGS.open(encoding="utf-8") as file:
        days = len({r["date"] for r in csv.DictReader(file)})
    return {
        "days": days,
        "over": hit + miss,
        "caught": hit,
        "under": false + quiet,
        "false_alarms": false,
    }


def main(history: str) -> None:
    kept = json.loads(Path(history).read_text("utf-8")) if Path(history).exists() else {}
    stations = []
    with httpx.Client(timeout=60) as http:
        for name, my, river, lat, lon, danger, gauge in TOWNS:
            row = kept.setdefault(name, {})
            if "at" not in row:
                row["at"] = main_cell(http, lat, lon)
            years = row.setdefault("years", {})
            for year in YEARS:
                if str(year) not in years:
                    span = {"start_date": f"{year}-06-01", "end_date": f"{year}-10-31"}
                    where = {"latitude": row["at"][1], "longitude": row["at"][0]}
                    years[str(year)] = fetch(http, **where, **span)["daily"]["river_discharge"]
                    Path(history).write_text(json.dumps(kept), "utf-8")
                    time.sleep(1.6)
            times, flows = [], []
            for year in YEARS:
                days = years[str(year)]
                times += [str(date(year, 6, 1) + timedelta(days=d)) for d in range(len(days))]
                flows += days
            fit = flood.gumbel_fit([m["max"] for m in flood.annual_maxima(times, flows, 150)])
            assert fit, name
            q2 = round(flood.return_level(fit, 2))
            stations.append(
                {
                    "id": name.lower().replace(" ", "_").replace("-", "_"),
                    "name": name,
                    "my": my,
                    "river": river,
                    "lat": lat,
                    "lon": lon,
                    "cell": [round(v, 3) for v in row["at"]],
                    "years": int(fit["years"]),
                    "watch": round(q2 * flood.WATCH_SHARE),
                    "high": q2,
                    "danger_cm": danger,
                    "gauge_2015_cm": gauge,
                }
            )
    out = Path(flood.__file__).with_name("mm_rivers.json")
    replay = {"date": REPLAY, "source": "https://www.moezala.gov.mm/en/forecast/2588"}
    result = check({s["id"]: s["high"] for s in stations})
    text = json.dumps(
        {"replay": replay, "check": result, "stations": stations}, ensure_ascii=False, indent=1
    )
    out.write_text(text + "\n", "utf-8")
    print(len(stations), result)


if __name__ == "__main__":
    main(sys.argv[1])
