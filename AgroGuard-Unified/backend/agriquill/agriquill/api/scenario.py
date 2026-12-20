import json
from pathlib import Path
from typing import Any, Literal

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict

from .. import live

EXAMPLES = json.loads(
    (Path(__file__).parents[1] / "data/examples.json").read_text(encoding="utf-8")
)


class ScenarioContext(BaseModel):
    model_config = ConfigDict(extra="forbid", str_min_length=1, str_max_length=200)
    mode: Literal["example", "authorized"]
    farm_id: str
    parcel_id: str
    contract_hash: str | None
    crop_id: str
    region_id: str | None
    scenario_id: str


def verify_context(context: ScenarioContext, caller: Any) -> None:
    farm = context.farm_id
    region = None
    if context.mode == "example":
        if context.contract_hash is not None:
            raise HTTPException(422, "Unexpected example revision")
        entry = EXAMPLES.get(farm)
        if not entry:
            raise HTTPException(422, "Unknown example")
        crops = {f"{farm}-F{i:02}": crop for i, crop in enumerate(entry["crops"], 1)}
        region = entry["region"]
    else:
        if caller.farms is not None and farm not in caller.farms:
            raise HTTPException(403, "Select a permitted farm")
        loaded = live.load(farm)
        if (
            not loaded
            or not loaded[1].get("contract")
            or not loaded[1]["is_valid"]
            or loaded[1]["sha256"] != context.contract_hash
        ):
            raise HTTPException(409, "Refresh the contract and select the parcel again")
        crops = {
            p["id"]: p.get("crop_id") or p.get("crop") or "unknown"
            for p in loaded[1]["contract"]["parcels"]
        }
        if len(crops) != len(loaded[1]["contract"]["parcels"]):
            raise HTTPException(409, "Ambiguous parcel identifier")
    crop = crops.get(context.parcel_id)
    if (
        not crop
        or context.crop_id != ("paddy" if crop in ("rice", "rice_lowland") else crop)
        or region != context.region_id
    ):
        raise HTTPException(422, "Check the field, region and crop")
