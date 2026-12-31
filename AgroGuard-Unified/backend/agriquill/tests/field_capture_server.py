import argparse
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
from uuid import UUID

import uvicorn
from pydantic import SecretStr

from agriquill import floods, live, producers, store, telemetry
from agriquill.api.main import app
from agriquill.config import get_settings


def seed_review(farm: str, name: str) -> str:
    now = datetime.now(UTC)
    pid = f"review_{farm}_{name}"
    row = {
        "proposal_id": pid,
        "farm_id": farm,
        "status": "proposed",
        "created_at": now.isoformat(),
        "utc_offset_seconds": 0,
        "contract_sha256": "sha256:" + live.load(farm)[1]["sha256"],
        "expires_at": (now + timedelta(days=1)).strftime("%Y-%m-%dT%H:00"),
        "task": {"title": name, "actuation": None},
        "text": "Check the water gauge at F-01.",
        "agri_patch": None,
    }
    live._STORE.put("proposal", pid, row, f"agriquill:proposal/{pid}", pid, None)
    return pid


def flood_risk(farm: str) -> dict:
    """An invented outlook: farm_a floods in five days and farm_b has no forecast."""
    if farm != "farm_a":
        return {"farm_id": farm, "level": "unknown", "missing": []}
    today = date.today()
    days = []
    for n in range(30):
        likely = max(30, 112 - 7 * abs(n - 9))
        day = (today + timedelta(days=n)).isoformat()
        days.append({"date": day, "likely": likely, "could": likely + 10})
    advice = {"action": "protect", "text": "Synthetic advice"}
    return {
        "farm_id": farm,
        "level": "high",
        "flood_date": (today + timedelta(days=5)).isoformat(),
        "river": {"watch_pct": 75, "days": days},
        "parcels": [{"id": "F-01", "advice": advice, "planting": None}],
        "missing": [],
    }


@contextmanager
def fixture(
    *,
    market: bool = False,
    decisions: bool = False,
    map_case: bool = False,
    silent_sensor: bool = False,
    flood: bool = False,
) -> Iterator[None]:
    settings = get_settings()
    real_risk = live.risk
    floods.clear()
    if flood:
        live.risk = flood_risk
    with TemporaryDirectory(prefix="field-capture-") as tmp:
        settings.data_dir = tmp
        settings.ledger_path = str(Path(tmp) / "ledger.jsonl")
        reviewers = (
            ";Mya:fixture-mya:farmer,manager:farm_a;Tin:fixture-tin:farmer,manager:farm_a"
            if decisions
            else ""
        ) + (";Ira:fixture-inspector:manager" if market else "")
        settings.users = SecretStr(
            "Ann:fixture-a:farmer:farm_a;Ben:fixture-b:farmer:farm_b;"
            "Bao:fixture-buyer:buyer;Bea:fixture-buyer-2:buyer;Lee:fixture-ops:it,manager;"
            "Unlinked:fixture-none:farmer:*;May:fixture-review:it" + reviewers
        )
        settings.environment = "production"
        settings.builtin_user = None
        settings.public_farms = ""
        settings.write_token = None
        settings.telemetry_webhook_token = SecretStr("fixture-gateway")
        settings.agroguard_jwt_secret = None
        settings.agroguard_url = None
        settings.farm_market_enabled = market
        settings.job_interval_s = 0
        settings.watch_interval_s = 0
        live.weather.fetch_hourly = lambda *args: {
            "hourly": None,
            "missing": [{"field": "weather", "reason": "Test weather unavailable"}],
        }
        for farm in ("farm_a", "farm_b"):
            text = live.SITE_TEMPLATE.format(
                boundary="",
                farm_id=farm,
                name="Synthetic plot",
                country="MM",
                lat=16.7,
                lon=95.6,
                osm="way/1",
                area=1.0,
                crop_id="rice_lowland",
                standard="",
            )
            if map_case and farm == "farm_b":
                text = text.replace("    location: [16.7, 95.6]\n", "")
            live.register(farm, text, "fixture")
        if silent_sensor:
            telemetry.ingest(
                "farm_a-F-01-tube",
                (datetime.now(UTC) - timedelta(hours=30)).isoformat(),
                {"water_depth_cm": -4.0},
                "lorawan:ttn",
            )
        if decisions:
            for name in ("Canal", "Pump", "Drain"):
                seed_review("farm_a", name)
            seed_review("farm_b", "Private")
        try:
            if market:
                profile = producers.create(
                    "fixture-coop",
                    "cooperative",
                    {
                        "kind": "household",
                        "name": "Synthetic grower",
                        "township": "Pathein",
                        "lat": 16.78,
                        "lon": 94.73,
                        "on_behalf": True,
                        "crops": [{"produce": "rice", "area_ha": 1.0, "harvest_month": 3}],
                        "consent": {"by": "Fixture", "read_aloud": True, "text_version": "v1"},
                    },
                )
                with patch.object(
                    producers.secrets, "token_urlsafe", return_value="fixture-grower"
                ):
                    producers.claim(None, profile["id"], profile["claim_code"], "4321")
                with (
                    patch.object(producers.secrets, "choice", return_value="A"),
                    patch.object(producers.uuid, "uuid4", return_value=UUID(int=0)),
                ):
                    producers.create(
                        "fixture-coop",
                        "cooperative",
                        {
                            "kind": "household",
                            "name": "Synthetic card holder",
                            "township": "Pathein",
                            "lat": 16.9,
                            "lon": 94.8,
                            "on_behalf": True,
                            "crops": [{"produce": "rice", "area_ha": 1.0, "harvest_month": 3}],
                            "consent": {"by": "Fixture", "read_aloud": True, "text_version": "v1"},
                        },
                    )
            yield
        finally:
            live.risk = real_risk
            store.close_all()


def serve(*, market: bool = False, port: int | None = None, decisions: bool = False) -> None:
    with fixture(market=market, decisions=decisions):
        bind_port = port or (18111 if market else 18110)
        uvicorn.run(app, host="127.0.0.1", port=bind_port, access_log=False)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--market", action="store_true")
    parser.add_argument("--decisions", action="store_true")
    parser.add_argument("--port", type=int, default=None)
    serve(**vars(parser.parse_args()))
