# Handoff to Antigravity | Real data for the farm map layers

1 January 2027. From Claude, at the user's request. You gather and check the data. Claude builds the map, the API and the legend.

## Goal

The farm map has 14 layers. Only Market balance uses real records. The other 13 draw example data made by a random number generator in `farmMapData.ts`, `farmMapGeometry.ts` and `farmMapWeather.ts`. Replace each one with real, sourced data, or say in writing why it cannot be done. Myanmar comes first. Other ASEAN countries follow only after every Myanmar layer has a result.

## Before you start

1. Work in this repository on `feature/unified-workspace`. `codex/farm-sim` is already merged into it.
2. Run `git status --short`. Claude has uncommitted work in `apps/agroguard-web/`. Leave it alone.
3. Commit your own unfinished files first, by exact path, once review points R1 to R9 in [the model handoff](CLAUDE_HANDOFF.md) are fixed. Do not push.
4. Check what is already in `~/AgriQillData/data` and `backend/agriquill/agriquill/data/` before you download anything.

## Rules

- No invented, interpolated or "typical" value may be presented as an observation. Unknown stays `null` with a reason.
- Every file states its source, licence, period and resolution. If the licence does not allow reuse in an app, stop and record that. Do not download it.
- Prefer official downloads and APIs. Scrape a page only when its terms and robots.txt allow it, at most one request per second. Do not bypass logins, paywalls or blocks.
- No personal data: no farmer names, phone numbers or household locations.
- Do not put the user's name, email or project in any request. If a provider needs an account or key, ask the user.
- Do not change existing datasets, models or the files behind them. Do not train anything. Write only to the new folder below and to your archive.
- Ask the user before any single download over 2 GB or any paid service.

## What to gather

The sources are starting points from Claude's general knowledge. They are NOT VERIFIED. Confirm that each one exists, covers Myanmar and has a usable licence before you rely on it.

| Order | Layer | File | Needed | Sources to check |
|---|---|---|---|---|
| 1 | Canals | `canals` | Main and side canals as lines | OpenStreetMap |
| 1 | Reservoirs and pumps | `water_points` | Dams, reservoirs and pumping stations, with names | OpenStreetMap, GRanD, JRC Global Surface Water |
| 1 | Markets | `markets` | Market towns with the latest recorded price, its date and unit | WFP food prices on HDX, and the price files in your archive |
| 1 | Flood risk | `flood` | Flood depth or extent for a stated return period | JRC river flood hazard maps, UNOSAT past floods |
| 2 | Soil types | `soil` | Main soil class by area, with its confidence | SoilGrids 2.0 (WRB classes), FAO soil map |
| 2 | Drought risk | `drought` | Three-month rainfall index by township, with the month | CHIRPS. `data/chirps.py` may already help |
| 2 | Rice paddies | `rice` | Where rice grows, with the year mapped | NESEA-Rice10, other published Sentinel-1 rice maps |
| 2 | Rice stage | `rice_calendar` | Usual planting and harvest months by region | RiceAtlas, Department of Agriculture calendars |
| 2 | Crop fields | `crops` | Area of each crop by township or district | CSO tables in your archive, MapSPAM |
| 3 | Mills, storage and stations | `facilities` | Mapped rice mills, warehouses and weather stations | OpenStreetMap, the WMO station list |
| 3 | Livestock | `livestock` | Animals per area, by type | FAO Gridded Livestock of the World, CSO livestock tables |

Claude handles rain and weather. The app already has a live source in `data/weather.py`, so do not collect a copy.

**Do not gather:** farm health, individual farm boundaries and farm machinery. No honest public source is known for them. They will come from a user's own farm, or stay marked as examples.

**Two traps:** a rice calendar shows the usual month, not what a field is doing today. Crop area by district does not show which field holds which crop. Say this in each file's `limits`.

## What to deliver

Put results in `AgroGuard-Unified/backend/agriquill/research/map_layers/`. Keep raw downloads in `~/AgriQillData/data/raw/map_layers/`, outside the repository.

- `build_<file>.py`: rebuilds the layer from the raw download. Use only packages already installed, and ask before adding one.
- `<file>.geojson`: WGS84, longitude first, 5 decimals at most, valid shapes, simplified to 3 MB or less. If it cannot fit, report the size and stop.
- `manifest.json`: one entry per layer, as below.
- `tests/test_map_layers.py`: the checks listed in the next section.

Each feature has `id`, `name`, `name_my` (`null` if unknown), `value`, `unit`, `observed` (date or period), `source_id` and `null_reason` (`null` when a value exists).

```json
{
  "layer": "canals",
  "status": "ready | partial | blocked",
  "source": "", "url": "", "licence": "", "attribution": "",
  "retrieved": "YYYY-MM-DD", "period": "", "resolution": "",
  "kind": "observed | modelled | reported | typical",
  "method": "", "limits": "",
  "features": 0, "nulls": 0, "coverage": "",
  "sha256_raw": "", "sha256_output": ""
}
```

## Checks for every layer

1. Every point or shape is inside Myanmar, or its border crossing is explained.
2. IDs are unique, shapes are valid, and every `null` has a reason.
3. Feature counts, null counts and checksums match the manifest.
4. Two builds from the same raw file give the same checksum.
5. Compare at least 20 features, chosen with a fixed random seed, against a second source. Report how many matched. If no second source exists, say so.
6. Values are in a believable range and the unit is stated. Report outliers and do not delete them silently.

## Order of work

1. **Source check.** For all 11 files, record the real URL, licence, coverage and size in your log. Download nothing large yet. Mark blocked sources.
2. **First layer end to end.** Finish `canals` with its script, file, manifest entry and tests. Then stop, so Claude can test the format on the map.
3. **Rest of order 1**, then order 2, then order 3. Commit each finished layer separately, by exact path. Do not push.
4. **ASEAN.** Repeat for other countries only when the user agrees.

## Answers after the source check | 1 January 2027

Claude reviewed steps 0 and 1. **Go ahead with step 2, `canals`, then stop.**

Checked again by Claude: the 21 tests pass, the saved yield file matches its hash and row counts, and OpenStreetMap, WFP on HDX, NESEA-Rice10 and the WMO station list answer as you reported.

### `canals`

- OpenStreetMap returned 7,729 `waterway=canal` lines for Myanmar on 1 January 2027, with about 172,000 points. Only 101 have a name. Your count may differ slightly.
- OpenStreetMap does not say which canal is a main one. Do not guess. Set `value` to the OSM tag, `canal`, and keep `usage` when it exists, for example `irrigation`. Claude will drop the main and side split from the legend.
- Leave out `drain` (965 lines) and `ditch` (2,767 lines) for now. Record both counts in `limits`.
- Use `osm_way_<id>` as the `id`. Take `name` from `name` or `name:en`, and `name_my` from `name:my`. Each stays `null` when missing. `null_reason` covers `value` only.
- The raw lines are a little over 3 MB at 5 decimals, so simplify them slightly. Record the tolerance in metres and the total length before and after. The length may change by 1% at most.
- Save the OpenStreetMap data time from the reply (`osm3s.timestamp_osm_base`) as `observed`. Build only from the saved raw file, so that two builds match.
- Attribution is "© OpenStreetMap contributors, ODbL 1.0". Say in the manifest that the output is a derived database under the same licence.
- Coverage is what volunteers have mapped. An area without lines means "not mapped", not "no canals". Put that in `limits`.

### Other layers

| Layer | Answer |
|---|---|
| `flood` | Blocked until the JRC files are back. Do not use GloFAS instead: it forecasts river flow and does not show which land floods. The app already has it for rivers. |
| `crops` | Do not publish the CSO table while its licence is unknown. Try MapSPAM again slowly. |
| `facilities` | `craft=agricultural_engines` is machine repair and has 2 entries. Use `industrial=rice_mill` (37 entries) for mills, and say the list is far from complete. Link the page that states the WMO licence. |
| `rice`, `soil` | Use pure Python and a coarse grid. If that cannot work, name one package and its size, then ask the user. |
| `livestock`, `rice_calendar` | A 429 reply means wait. Try again later, one request at a time. Link the page that states each licence. |

## `canals` accepted | 1 January 2027

Claude checked commit `cc2b012` and connected it to the map. **The format is approved. Go on with `water_points`, then `markets`, one commit each.** `flood` stays blocked.

- Counts, IDs, checksums, the licence and the repeat build all match.
- The elevation test does not show that a canal exists, only that the land is low enough. For the next layers, compare with a second map or list of the same thing. If there is none, write "no second source" and do not report 20 out of 20.
- The web app uses its own smaller copy, made by `apps/agroguard-web/scripts/build_mm_canals.py`. Tell Claude when you rebuild a layer, so the copy is rebuilt too.

## `water_points` and `markets` accepted | 1 January 2027

Claude checked commits `479906c` and `6abbe0a` and connected both to the map. **Go on with `soil`, then `drought`, one commit each.** Stop after `drought`. `flood` stays blocked.

- Claude recomputed all 317 market prices from the raw WFP files with no mismatch. Counts, IDs and checksums match for both layers.
- The map shows the price date beside every price and marks prices over a year old. 16 markets say that no price is recorded.
- The map says that water level and condition are not recorded. Do not add them without a source.
- The web copy of both layers comes from `apps/agroguard-web/scripts/build_mm_places.py`. Tell Claude when you rebuild either layer.

## Who does what next

| Step | Antigravity | Claude |
|---|---|---|
| A | Source check, then `canals` | Finishes the layer panel and colours |
| B | Waits for the format answer | Reviews `canals`, adds the API route and connects it to the map |
| C | Remaining layers, in order | Connects each layer and removes its example label |
| D | Fixes what the review finds | Runs the full checks. The user decides when to push |

A layer keeps its example label until Claude has checked its real data on the map.

## Do not edit

`apps/agroguard-web/`, `backend/agriquill/agriquill/api/`, `apps/crop-rotation/` and any environment file. Never use PostgreSQL on port 5432. If you need a field or route, write it in [CONTRACTS.md](CONTRACTS.md) under "Requested by Antigravity".

## Report

Add a dated entry to [your log](ANTIGRAVITY.md) after each layer: the exact commands, the feature and null counts, the second-source result, the licence, and what is still unknown. A blocked layer with a clear reason counts as a finished answer. A filled-in guess does not.
