# AgriQill field intelligence and Myanmar post-harvest implementation plan

> **Historical plan.** Start at the [current engineering handoff](../../../AgroGuard-Unified/docs/agriquill/plan/HANDOFF.md) for the work following PR #4. Use the steps below as regression history. Old branch names and push instructions do not authorize new changes.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let an authorized grower find the right farm, see what needs attention, inspect the evidence and compare a safe scenario without confusing estimates with measurements.

**Architecture:** Keep the original ASEAN map and its single 3D workspace. Reuse authenticated record, weather, device and model-card routes. Build the regional summary from permitted lots, with independently refreshable forecast context. Keep simulation and experimental training outside operational writes.

**Tech Stack:** React, TypeScript, MapLibre, Three.js, Vite, Node test runner, Playwright Core, Python 3.12, FastAPI, pytest and existing scikit-learn. XGBoost 3.0.5 is isolated.

**Spec:** [Field workspace](../specs/2026-12-13-asean-farm-map-design.md) plus the later decisions in [Memory.md](../../../AgroGuard-Unified/docs/agriquill/Memory.md), [agent.md](../../../AgroGuard-Unified/docs/agriquill/agent.md) and [skills.md](../../../AgroGuard-Unified/docs/agriquill/skills.md). Later scope decisions supersede the earlier prototype.

## Global Constraints

- Only AgriQill at `/farmsim/`, its backend, tests and docs. No edits to the rest of AgroGuard. Preserve the existing map row, app layout and access controls.
- Work from the actual default project. Verify the checkout, HEAD and dirty files. Never read, print or commit environment files, credentials, private records or local databases.
- Simulation starts off. Never write to devices, the ledger, offers or real observations from a preview. No promotion, safety gate changes, LLM downloads or new dependencies. The explicit exception covers only an isolated XGBoost comparison.
- Unknown stays unknown. Distinguish measured, user-entered, forecast, synthetic, stale and unavailable throughout. Do not promise exact parcel alignment, disaster warnings, economic benefit or commercial platform parity.
- Default to native execution in one session. Request independent review before publication. Commit only named paths. No shared-branch push.

## Review Focus

1. A partial lot page or revoked access must never turn a region green or reveal old farm data (tasks 1–3).
2. Missing or misordered rain hours must never become zero rainfall (task 2).
3. An old field response during rapid navigation must never relabel another parcel or interrupt its canvas (task 4).
4. A stale device or paused background tab must never progress simulated application (task 5).
5. A synthetic or short history must never produce a validated live forecast badge (task 6).

---

## One-shot prompt to give the next coding agent

> Read this plan, its linked spec and checkpoint, then inspect the checkout and run the baseline. Implement tasks 1–7 in order, keeping each slice independently testable. Verify the existing behavior before rewriting it. If a test already passes, preserve it as regression evidence. For a failure, capture the reproducer, change only the owning code and rerun. Continue independent tasks if an external service, authorized data or hardware is missing. Mark affected checks blocked with the exact reason. Never fabricate a successful integration. Keep the deferred roadmap separate. Show evidence from the real route at desktop, narrow Burmese and phone widths. Get independent review, resolve findings and report the published SHA only after verifying the remote. Return a short matrix of implemented, tested, blocked and deferred items with the next action for each blocker.

## Baseline and file map

PowerShell from the repository root. Keep these variables for all commands. Each path below is relative to the indicated variable. No need to reinstall a working environment.

```powershell
$root = (Get-Location).Path
$web = "$root/AgroGuard-Unified/apps/agroguard-web"
$src = "$web/src/features/farm-simulation"
$tests = "$web/tests/farm-simulation"
$api = "$root/AgroGuard-Unified/backend/agriquill"
$py = "$api/.venv312/Scripts/python.exe"
git status -sb
git worktree list
git log -6 --oneline
git fetch origin refs/heads/codex/asean-field:refs/remotes/origin/codex/asean-field
Get-Content AgroGuard-Unified/AGENTS.md
```

- `$api/agriquill/api/main.py` owns route authorization. `lots.py`, `forecast.py`, `ml.py` and `yieldcast.py` under `$api/agriquill` own lot rules and model logic.
- `$src/lib/api.ts` owns transport. `components/farmmap` owns map navigation and farm identities. `components/fieldsim` owns the active scene. `lib/farmview` owns plot identity, evidence and simulation. Components outside those folders own the workbench.
- New regional helper tests and a panel are specified below. No regional endpoint or new database is required for the first slice.
- Check `http://127.0.0.1:8010/health`, `http://localhost:5173/api/v1/agriquill/health` and `http://localhost:5173/farmsim/`. Reuse healthy processes. If absent, run `Set-Location $api; & $py -m uvicorn agriquill.api.main:app --host 127.0.0.1 --port 8010` in an authorized development shell and `Set-Location $web; npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort` separately. Use a process-only local development login. Confirm sign-in and a protected read. The smoke script uses IPv4 literally. Check 127.0.0.1 and localhost separately, particularly when localhost resolves to IPv6. HTTP 200 on the HTML alone is insufficient.
- Baseline commits a566e56, fc55a89, cec795f. Verify with `git branch --contains cec795f`. Read the checkpoint for test limits. Each commit command assumes only the task files contain your changes. Use interactive staging for shared files.

### Task 1 — Establish the backend baseline and verify lot access

**Files** · `$api/tests/test_agriquill_lots.py`, `$api/agriquill/api/main.py`, `$api/agriquill/lots.py`. Inspect other failing files before deciding whether they are in scope.

**Interfaces** · Preserve `getLots(farmId: string, options: RecordListOptions, signal?: AbortSignal): Promise<LotList>`. The server owns authorization, voiding and issue flags.

- [ ] From `$api` run `& $py -m pytest -q --tb=short (Get-ChildItem tests/test_agriquill*.py | ForEach-Object FullName) *> "$env:TEMP/aq-baseline.log"`. Save exit status and the final failure list. Prior progress dots are insufficient. Reproduce each failure by its pytest node ID. Check environment, fixture and data availability separately from product regressions.
- [ ] Add or find `test_lot_scope_and_paging` using the module's authenticated fixtures. Assert `response.status_code in (403, 404)` for a different private farm and `all(row["farm_id"] == farm_id for row in page["lots"])` for permitted reads. Assert offset and total across two pages and exclusion of voids by default.
- [ ] Run `& $py -m pytest tests/test_agriquill_lots.py -q`. Expect a failing assertion only where behavior is missing.
- [ ] Fix only reproduced scope or paging defects at the existing route. Preserve role checks and existing limit bounds. For unrelated failures, record the node ID, base comparison and remediation separately.
- [ ] Rerun the module and affected node IDs. Expect exit 0 for repaired cases. Commit relevant changes only with `git add -p -- tests/test_agriquill_lots.py agriquill/api/main.py agriquill/lots.py` then `git commit -m "fix: preserve farm scope across lot pages"`.

### Task 2 — Verify regional calculations before showing them

**Files** · Existing `$src/lib/farmmap/harvestWatch.ts`, `mm-admin1.json` in that directory. Create `$tests/harvestWatch.test.ts`.

**Interfaces** · Preserve `regionAt(regions: Division[], lat: number, lon: number): string | undefined`, `lotSummary(list: LotList, farm: string, now: number)`, `rainForecast(regions: Division[], signal: AbortSignal)` and `rainWindow(grid: Grid | undefined, area: Division, now: number): number | null`. All now values are milliseconds. Forecast timestamps are seconds.

- [ ] Add Node tests with a frozen clock, the real 14 anchors, a polygon with a hole and typed lot fixtures. Assert all 14 resolve to their own names, holes and out-of-country coordinates return undefined, Myanmar local day ages 0 and 29 count, ages 30 and −1 do not. Assert duplicate lot IDs, wrong farms or partial totals produce null. Test flagged, measured without flags, missing and voided lots separately.
- [ ] Add forecast cases. For 24 contiguous future hours of 1 mm assert `rainWindow(grid, area, now) === 24`. Assert null for missing hours, duplicates, negative values, bad units, wrong coordinates and nulls. Assert 24 actual zeros return 0.
- [ ] From `$web` run `node --test --experimental-strip-types tests/farm-simulation/harvestWatch.test.ts`. Expect duplicate IDs to expose missing validation.
- [ ] In harvestWatch.ts reject duplicate IDs and invalid dates before counting. Keep the existing 30-calendar-day window and the current whole-hour forecast convention. A measured lot with no flags means no recorded issue, never proof of success.
- [ ] Rerun the same test until green. Run `git add -- "$src/lib/farmmap/harvestWatch.ts" "$tests/harvestWatch.test.ts"` then `git commit -m "fix: validate Myanmar lot and rainfall windows"`.

### Task 3 — Add Harvest inside the existing map panel

**Files** · Create `$src/components/farmmap/HarvestWatch.tsx` and `HarvestWatch.css`. Modify siblings `FarmMapLayerPanel.tsx`, `FarmMapView.tsx`, the seven dictionaries in `$src/lib/i18n/{en,fil,id,km,my,th,vi}.ts` and `$tests/farm_location.smoke.mjs`.

**Interfaces** · Use `OwnFarmLive` from useOwnFarms.ts and `FarmMapEngine` from lib/farmmap/engine/engineTypes.ts. Export `HarvestWatch({farms, engine}: {farms: readonly OwnFarmLive[], engine: FarmMapEngine | null})`. Add `harvest` to PanelTab and a ReactNode slot. Reuse task 2 and the existing useOwnFarms result.

- [ ] Before opening Taunggyi, add a smoke case for the Harvest tab with `assert.equal(await p.locator('[data-harvest-region]').count(), 14)`. Mock rain failure independently of lots, then reverse. Assert a seed-only login has no measured count, an inaccessible farm never exposes its lot IDs, and returning to Layers restores the minimap. Use isolated authorized fixture responses for mixed and paginated cases.
- [ ] With AQ_USER and AQ_PASS supplied privately, run `node tests/farm-simulation/farm_location.smoke.mjs` from `$web`. Expect the new tab to be absent before implementation.
- [ ] Implement `loadFarmLots(id: string, signal: AbortSignal): Promise<LotList>` in HarvestWatch.tsx. Page 100 at a time. Check farm, offset and stable total. Reject duplicates, gaps or empty pages before total. Return the complete list at offset zero. Bound concurrent farms to four, use a 10-second deadline per farm and isolate failures.
- [ ] Derive eligible regions from non-seed authorized Myanmar farms with valid spec.farm.location in latitude/longitude order. Never send private farm coordinates to the regional weather provider. Use the public anchors only. Refresh on entry, retry, session or eligible farm change and every five minutes while visible. Abort on unmount or logout. Clear previous permissions immediately. Show last successful timestamps and partial coverage separately.
- [ ] Render a compact list in the current layer panel. Show flagged, checked and missing lots over 30 days, farm coverage, drill-down reason and next 24-hour point rain in mm. Sort flagged first then name. Display no records, no access and failed retrieval distinctly. Label scope as authorized farms and show the Mandalay grouping caveat. Navigate via `engine?.fly({center:[area.lon,area.lat],zoom:7,duration:700})`. Hide only the minimap while this tab is open. Use text with restrained severity colors, visible focus and no new bottom row.
- [ ] Rerun the smoke and task 2 test. Check at 876×686 in Burmese and 375 px with no clipped tab or horizontal page scroll. Commit from `$web` with `git add -- "$src/components/farmmap/HarvestWatch.tsx" "$src/components/farmmap/HarvestWatch.css" "$src/components/farmmap/FarmMapLayerPanel.tsx" "$src/components/farmmap/FarmMapView.tsx" "$src/lib/i18n/" "$tests/farm_location.smoke.mjs"` after reviewing the dictionary diff, then `git commit -m "feat: inspect authorized Myanmar lots alongside regional rain"`.

### Task 4 — Verify field continuity and simplify field decisions

**Files** · `$src/components/fieldsim/{FarmView,WeatherPanel,PlannerPanel,FloodPanel}.tsx`, `fieldWorkspace.css`, `$src/components/farmmap/FarmMapView.tsx`, `$src/App.tsx`, `$tests/farm_location.smoke.mjs`, `$tests/farm_location.test.ts`, `$api/tests/test_agriquill_weather_now.py`.

**Interfaces** · Keep `getWeatherNow(lat: number, lon: number): Promise<WeatherNowEnvelope>`. Use the existing selected FarmTarget, parcel and contract revision. Do not create a second canvas.

- [ ] Extend the smoke with delayed first-field weather resolving after the second, then logout or access loss. Assert `await oldCanvas.evaluate(el => el.isConnected)` during neighboring switches, correct field, outline and pin, no old weather or market prefill, no running lab and no stale selection on re-entry. Capture intermediate frames as well as final state.
- [ ] Run the smoke and `& $py -m pytest "$api/tests/test_agriquill_weather_now.py" -q`. Record actual failures. Repeat on Taunggyi Tea Garden, Hinthada Seed Farm 1, AQ-MM-0049, offline AQ-MM-0122 and an authorized own farm when available.
- [ ] Where failing, gate responses on current identity and keep the renderer and loaded ground stable for adjacent parcels. Preserve camera across a sidebar return only for the same user, farm and revision. Reset on authorization change. Never move supplied polygons to fit imagery. Keep attribution and missing data visible.
- [ ] Show dated area weather automatically. Only show manual visual presets when unavailable or stale. Keep scene lighting independent. Check rice planning eligibility and the backend capability separately from market access before changing that gate. Hide irrelevant trench inputs on corn. Keep flood presets and local versus sea-level reference explicit, with no precision claim beyond terrain resolution.
- [ ] Rerun both checks. Confirm the 830×686 drawer leaves the field usable. Stage only repaired hunks using `git add -p -- "$src/components/fieldsim" "$src/components/farmmap/FarmMapView.tsx" "$src/App.tsx" "$tests/farm_location.smoke.mjs" "$tests/farm_location.test.ts" "$api/tests/test_agriquill_weather_now.py"`. Commit `fix: retain selected field context across delayed data and navigation`.

### Task 5 — Prove fleet controls and IoT failure handling

**Files** · `$src/lib/farmview/fieldLab.ts`, `$src/components/fieldsim/{Equipment,FarmView}.tsx`, `fieldWorkspace.css`, `$tests/fieldLab.test.ts`, `$tests/farm_location.smoke.mjs`, existing `$src/lib/api.ts` and `$api/agriquill/api/main.py` for read authorization.

**Interfaces** · Keep `dividePasses(route: Leg[], count: number): Leg[][]`, `advance(lab: Lab, seconds: number)`, `readingState(r: Reading, id: string, metric: string, now: number)`, `getDeviceReading(device: string, metric: string, signal: AbortSignal)`.

- [ ] Add tests named fleet conservation and stale reading. For counts 1–4 compare the multiset of work segments before and after partition, assert no negative tank, and no application on pause, exhausted tank or simulated sensor fault. Assert a reading from another device, stale time, impossible humidity or unsupported unit cannot be presented as current. Preserve valid signed tube depths. Keep telemetry unavailable distinct from a simulation fault.
- [ ] Run `node --test --experimental-strip-types tests/farm-simulation/fieldLab.test.ts` in `$web` and the smoke. Add assertions for D3 selection, keyboard focus, D3-only pause, all-pause, hide/resume and Replay before altering behavior.
- [ ] Keep the connected charcoal and green selector. Highlight only the selected route, separate fleet actions, explain pending size or tank changes and Replay reset in localized copy. For hidden tabs pause the simulation clock without catch-up. Enforce read permissions server-side if the negative test fails. Never connect the simulation to hardware writes.
- [ ] Repeat both tests. Compare two-, three- and four-drone screenshots at phone and desktop sizes. Stage the changed files individually and commit `fix: clarify fleet replay and isolate device evidence`.

### Task 6 — Audit the backend model evidence and offline benchmark

**Files** · `$api/scripts/compare_myanmar.py`, `$api/tests/test_agriquill_model_card.py`, `$api/tests/test_agriquill_yieldcast.py`, `$api/agriquill/{ml,forecast,yieldcast}.py`, `$src/components/fieldsim/ModelResults.tsx`. Record findings in `AgroGuard-Unified/docs/agriquill/Memory.md`.

**Interfaces** · Preserve the authenticated GET `/api/v1/agriquill/contracts/{farm_id}/model-card` and offline `compare()` JSON result. Do not import XGBoost from application code.

- [ ] Add or identify tests for missing history, no national series, synthetic crop evidence and cross-farm access. Assert no score is invented, blocked models explain why and a different private farm is denied. Confirm UI clears stale metrics after a farm change.
- [ ] Run `& $py -m pytest "$api/tests/test_agriquill_model_card.py" "$api/tests/test_agriquill_yieldcast.py" -q`. Fix only evidence or scoping defects supported by a failing check. Inventory every returned model family, training source, horizon, validation window, baseline, error units and last successful run. Distinguish optional engines from executed ones.
- [ ] Reproduce from `$api` in a separate PowerShell process. Recreate $api and $py from Baseline in this process. Use the approved temporary package target only. If absent, run `uv pip install --python $py --no-deps --only-binary :all: --target "$env:TEMP/aq-xgb-compare" xgboost==3.0.5`. Set `$env:PYTHONPATH="$env:TEMP/aq-xgb-compare"`. Run `& $py scripts/compare_myanmar.py` twice to separate temporary files and compare parsed folds, source checksum, versions and seed. Exit that process afterwards.
- [ ] Verify training ends before each 2021/2022/2023 test year, lags use only earlier township dates and target is the next available sample. Keep the worse yield result visible. For real validation require permissioned, dated Myanmar observations with separate seasons and townships, missingness analysis, lead-time-specific persistence and mean baselines, calibration and errors by region. No evidence means no promotion.
- [ ] Rerun the backend tests and browser evidence check. Stage the audit and only reproduced fixes. Commit `docs: record AgriQill model coverage and holdout limitations`.

### Task 7 — Regression, review and publication

**Files** · `$tests/farm_location.smoke.mjs`, `$tests/status_bar_contract.test.ts`, `$src/components/{Sidebar,OutputDrawer,StatusBar,ScenarioChecks}.tsx`, `$src/components/workbench.css` and `$src/lib/useContractLint.ts`. Only change components where a regression is demonstrated.

**Interfaces** · Keep keyboard and existing user routes intact. Preserve the map's existing row and make only the lowest workbench status readable and operable.

- [ ] Extend the browser script for stalled health and lint followed by recovery. Assert no false pass while pending. Exercise Explorer, Workflows, Agents, Tests and Knowledge, Ctrl+B/I/J, maximized drawer close/reopen, settings return, light/dark theme, calendar widths, Escape, minimize and fullscreen. Assert no page exceptions and `document.documentElement.scrollWidth <= innerWidth` at 375, 830, 876, 1024 and 1440 px. Inspect Burmese line heights and keyboard focus manually.
- [ ] Run `node tests/farm-simulation/farm_location.smoke.mjs` from `$web`. Fix reproduced overlapping panels, focus loss or fabricated status only. Keep screenshots in the temporary directory and avoid committing private data.
- [ ] Run each command from `$web` separately and record exit status. Expect zero exit, no TypeScript errors, no failed tests, a completed build and an assertion-free browser run. Keep network and integration checks separately labelled. Inspect integration test prerequisites before running against an isolated test service.
  ```powershell
  npm.cmd run typecheck
  npm.cmd run test:farm-sim
  npm.cmd run build -- --outDir "$env:TEMP/aq-build-$PID"
  node tests/farm-simulation/farm_location.smoke.mjs
  npm.cmd run test:farm-sim:network
  npm.cmd run test:farm-sim:integration
  ```
- [ ] Repeat task 1's broad backend run. Record failures, skips, exact service reachability, source coverage and screenshots by case. Record whether 3D imagery was actually available. Never represent a skipped or disconnected test as passed.
- [ ] Stage only reviewed changes, commit `test: exercise AgriQill navigation and data failure recovery` and run `git diff --check origin/codex/asean-field HEAD`. Obtain an independent review of the outgoing range, especially record authorization, units, leakage, simulation-only boundaries and small-screen navigation. Resolve and retest findings.
- [ ] From the repository root verify `git status -sb`, `git worktree list`, the explicit branch fetch from Baseline and `git log --oneline origin/codex/asean-field..HEAD`. Publish only the reviewed range to the dedicated branch with current authorization using `git push origin HEAD:refs/heads/codex/asean-field` after verifying the local publication worktree can fast-forward. If the remote diverged or includes unexpected changes, stop publication and report it. Never force. Compare `git rev-parse HEAD` to `git ls-remote --heads origin codex/asean-field`. Report checks, outstanding limitations and the verified SHA. This is a branch publication, not a deployment.

## Deferred roadmap and external prerequisites

These are earlier requests outside the latest focused pass or dependent on new evidence. Do not silently reintroduce the rejected redesign. If resumed, take one slice at a time.

- **Hybrid farm planning** — First agree which sidebar destination can be replaced. Add a scenario scoped to farm, parcel, season and species. Track shared land, water, labor, feed, purchase and sale units and avoid double counting. Separate rice–fish, rice–shrimp and poultry assumptions. Test infeasible area and missing local prices. Show sensitivity and break-even ranges without promising profit. Keep it out of the real ledger.
- **Mixed-use annotations** — Preserve the outer trace and explicit holes. Offer mapped buildings and waterways as reviewable suggestions. Validate geometry, subtract the union of confirmed exclusions once, preserve user overrides and flag missing map coverage. Test a house inside a plot, a river crossing, overlap, holes, incomplete tiles and an actual cultivated parcel. Require a labelled local validation set before any precision claim.
- **Multiple fields and device support** — Today's lanes share one field. Future simulation can allocate one virtual unit per eligible field or queue one across fields. Key every job by farm, parcel and scenario, test cancel/resume and conservation, keep mixed materials out of the water model. Require separate validation for additional inputs. For IoT obtain authorized device mappings, signed timestamps, unit definitions, calibration and replay fixtures. Validate read-only data before describing any connected hardware. No live commands or chemical guidance in this pass.
- **Crop images and visual polish** — Recover the user-supplied rice, coffee, wheat and maize originals before substituting any asset. Use a single crop-ID mapping inside AgriQill, preserve a text fallback and inspect at small sizes. Check theme contrast, connected fleet selector, label clipping and existing map credits. Never replace unrelated AgroGuard artwork.
- **Contest evaluation** — Trace a known lot to its field, source time and issue, then show a separate rain forecast and unavailable sensor case. Report flagged lots over eligible lots, measured coverage over eligible lots and missing counts side by side. For later field trials predefine comparable farms and seasons, timestamp acknowledgments and measure actual loss with consistent moisture and mass units. Report sample sizes and uncertainty. Never infer statewide performance or causal impact from a few users or simulated trials.
