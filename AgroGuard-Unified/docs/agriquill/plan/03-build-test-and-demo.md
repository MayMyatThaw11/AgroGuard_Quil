# 03 · Build order, verification and competition walkthrough

[Engineering plan](README.md) · [Handoff](HANDOFF.md) · [Data guide](04-data-guide.md)

**Design specification.** Changes below are proposed for a later implementation pass.

Implementation handoff for the AgriQill feature only. These are proposed tasks and acceptance checks. No future check is recorded as passed here. Use the main brief and the two companion specifications as the scope and contract references.

## Build in reviewable increments

**0 · Establish the baseline.** Start at the current merged `feature/unified-workspace`. The code baseline for this plan is `5223466`. Recheck the remote, inspect any later changes, preserve local work and read AgroGuard-Unified/AGENTS.md plus docs/agriquill/Memory.md. Create a fresh `codex/` branch for implementation. Keep secrets and raw records outside the diff. Reproduce existing regressions first. Save the commit, runtime versions, command results, screen sizes and request traces in a temporary QA folder.

Treat the earlier seven-task handoff as regression history. Keep lot authorization, Harvest, map continuity, fleet fault tests and model evidence intact. Do not recreate the Harvest tab or apply old push instructions. Capture baseline screenshots of the original map and protected row. Verify unrelated AgroGuard files and map renderer files have no edits.

**1 · Prove context transfer before styling.** In App.tsx and the existing workbench navigation, implement the typed context and scoped session draft. Keep the bookmark an input hint only. Add a test that selects field two, opens every sidebar destination, delays a response for field one and returns. Test direct entry without a parcel, explicit return from Ops, a changed contract, denied access and sign-out. The exact verified selection or a clear chooser must appear. A wrong-field result blocks the release.

**2 · Deliver one complete simulated alert.** Build a deterministic water replay, read-only monitoring adapter and pure rehearsal handler. Wire Agents, Agronomy, Workflows and the lowest footer. The manager can inspect source age, compare hold versus action, record a demo decision and revisit subsequent evidence. Add a stale sensor branch before testing the happy path. Assert no actuator, harvest, telemetry ingestion, watch or proposal decision request during replay. Assert domain records and proposal counts stay unchanged.

**3 · Publish regional evidence.** Independently of step 2, audit the local research archive and create the read-only snapshot and benchmark handler. Reconcile the Ayeyarwady example to Table 3.03. In Knowledge test date and crop filters, duplicate vintages, missing records, conflicting geography, partial periods and incomplete lot pages. Display the 14 states and regions plus the separate territory, with visible gaps. Run existing Harvest checks unchanged. A missing public snapshot must leave independent simulation usable.

**4 · Connect the economics.** After steps 1 and 3, add the pure comparison handler, input validation and Workflows preview. Start with rice and rice–fish. Add separate shrimp and poultry cycles before claiming coverage for them. Check independent → compare → preview copy → apply → edit → undo. Verify original units, source value, revision, inputs and totals after undo. Reject incompatible records. Check that changing a yield assumption never changes sensor or harvest records.

**5 · Expand operations and sidebar tools.** Add the virtual fleet scheduler, calendar and existing equipment controls to the same scenario. Cover individual units and queued fields, stop conditions and pending changes. Complete Explorer differences, editor diagnostics, Tests model evidence, Knowledge references, Sources popover, keyboard navigation and translations. Keep optional services isolated. Each destination must lead back to the same scenario with one obvious return action.

**6 · Review and release.** Run targeted tests after each change, then the full gates below. Ask an independent reviewer to trace an example and a denied farm, inspect calculations, compare original and final map screenshots, and review scope and claims. Resolve critical findings, rerun relevant tests and document residual limitations. Stage explicit files only and inspect the complete diff. Keep commits scoped to context, replay, public data, economics, sidebar and verification. Publication requires a separate user instruction. Do not push or merge from the planning step.

## Test matrix

| Risk | Exercise | Pass condition |
|---|---|---|
| Wrong farm | Same identifier in example and owned data, switch rapidly, expire login | No data leak, late response or fallback to an unrelated farm |
| Alert integrity | Repeat, reorder and age a reading, interrupt the network, resume | One episode, visible age and inspection state, no automatic approval |
| Real permissions | In isolated tests use reader, unrelated manager, rightful manager, stale hash and duplicate decision | Denial or conflict is visible. Only valid named decisions persist. No equipment command |
| Weather | Delayed previous-location response, missing provider, manual input, restored service | Location stays correct, source stays visible, manual scenario never becomes a measurement |
| Fleet | One, three and four units, surplus units, empty tank, pause, seek, cancel and reconnect | No duplicated passes, negative volume or flow while paused. A field is never assigned twice |
| Hybrid | Shared refuge, invalid area, missing feed price, zero output, different cycles and explicit zero costs | Correct area and units. Incomplete inputs suppress unsupported margin or ranking |
| Regional | Absent row, stale snapshot, historical revision, season mismatch, unresolved territory | No fabricated zero or invalid transfer. Source and period remain inspectable |
| Model | Disable candidate artifact, remove follow-up labels, inspect an excluded region | Named baseline or unavailable with reason. Replay never increments measured skill counts |
| UX | English and Burmese, phone, narrow desktop, keyboard, zoom and reduced motion | All actions reachable. No stacked drawers, clipped labels, horizontal page overflow or loss of focus |

**Arithmetic fixtures for tests only.** For a hypothetical 1 ha plot with 0.1 ha exclusively reserved and a 4 t/ha assumption, expect 3.6 t of rice over one harvest. Shared fish area must not subtract another 0.9 ha. At 1,000 MMK total included costs, 400 MMK other sales and 3 kg saleable output, break-even is 200 MMK/kg. These numbers test arithmetic only and must not appear as local market evidence.

## Performance and recovery

Reproduce the existing 24-contract outage with the optimized preview, then exercise 48 and 96 controlled contracts as stress cases. Keep the current four-request contract-detail concurrency cap and 15-second deadline. Measure total requests, peak in flight, completion, cancelled requests and missing data. A deadline returns explicit partial coverage and a retry. Do not claim frame-rate gains from API request metrics.

Record the laptop, browser, build, cold or warm cache and network condition. Run at least 20 warm switches per tested viewport. Proposed targets are p95 under 200 ms for local sidebar feedback and no blank workbench while data loads. Measure completed responses separately. Compare against the same baseline. Inspect long tasks, repeated polling, memory growth after 20 round trips and source fetches after sign-out. Keep the existing visible-tab health cadence and avoid a poller per page. Load the regional snapshot on demand. Do not include model binaries or raw research files in the web bundle.

Use a local API and a verified local snapshot for a venue without internet. Test external weather, tiles and optional AI services independently unavailable. Never assume uncached map tiles work offline. Provide direct entry to a labelled example in the sidebar. A failed local API exposes an unavailable state and a retry. It must not make a cached result appear current.

## Verification commands for Windows

Run from the checkout root in PowerShell. Execute individual checks separately and inspect the exit code of each. The repository aggregate check includes backend tests, Ruff, frontend typecheck and offline unit tests. Network, integration, browser and production-build checks still need separate runs.

**Prerequisites.** Before browser checks, run the local dev server at `http://127.0.0.1:5173/farmsim/` with the farm API on port 8010. Supply authorized local test login variables `AQ_USER` and `AQ_PASS` privately. Verify the web and backend test URLs and isolate integration writes from the running farm database.

```powershell
Set-Location AgroGuard-Unified
npm.cmd run verify:farm-map
Push-Location backend/agriquill
& .\.venv\Scripts\python.exe -m pytest -q tests/test_agriquill_live.py tests/test_agriquill_telemetry.py tests/test_agriquill_safety.py tests/test_agriquill_weather_now.py tests/test_agriquill_lots.py tests/test_agriquill_mixfarm.py tests/test_agriquill_model_card.py tests/test_agriquill_yieldcast.py
Pop-Location
Push-Location apps/agroguard-web
npm.cmd run typecheck
npm.cmd run test:farm-sim
npm.cmd run build -- --outDir "$env:TEMP/aq-build-$PID"
node tests/farm-simulation/harvestWatch.smoke.mjs
node tests/farm-simulation/farm_location.smoke.mjs
npm.cmd run test:farm-sim:network
npm.cmd run test:farm-sim:integration
Pop-Location
```

From the web directory serve the exact temporary build with `npm.cmd run preview -- --host 127.0.0.1 --port 4173 --strictPort --outDir "$env:TEMP/aq-build-$PID"` in the same shell that built it, or reuse its actual path. In another shell from the web directory set `$env:AQ_URL = "http://127.0.0.1:4173/farmsim/"` and run `node tests/farm-simulation/farm_poll.smoke.mjs`. Record unavailable dependencies as blocked. Never report skipped network tests as passing.

Add new coverage in backend/agriquill/tests for the proposed routes, permissions, provenance and accounting. Add unit and browser coverage in apps/agroguard-web/tests/farm-simulation for selection, replay, benchmark transfer, hybrid calculations, navigation and keyboard use. Extend test coverage without weakening the protected map checks.

Use the isolated Python environment and offline procedure in backend/agriquill/research/myanmar/README.md for benchmark reproduction. Work against a separate copy of the verified cache, with its own output root. Confirm source hashes, row counts, label availability, fit and test counts, warnings and aggregate metrics. Investigate any mismatch before displaying the report.

## Competition walkthrough · proposed three minutes

**0:00–0:30 · Locate the case.** Open an example Myanmar paddy field or select the example directly. Point out the simulation label. Show the source, time and reported unit for the water alert.

**0:30–1:05 · Show a decision under uncertainty.** Interrupt the simulated sensor. Explain the inspection task. Restore a valid simulated reading, compare the hold and water scenarios and record a simulated decision. Show that no equipment moved. Advance replay and inspect the later reading separately.

**1:05–1:45 · Check the public evidence.** Open Knowledge for the corresponding region and crop. Inspect a verified historical paddy row and its source. For the Ayeyarwady case show 2024–25 and about 4.88 t/ha. Use a different region’s own row if another field is selected. Open the retrospective model comparison and explain why the baseline remains the reference. Show one missing area rather than inventing a value.

**1:45–2:30 · Decide what to try next.** Return to Workflows, compare rice alone and rice–fish, preview the benchmark and undo. Change an explicitly hypothetical feed cost or survival assumption. Show how the operating margin changes or why it cannot yet be calculated.

**2:30–3:00 · Prove the boundaries.** Return to the same field and show the source history, simulation status and unanswered questions. End with measurable demo outcomes such as task completion, source traceability, missing-data handling and correct recovery. Field savings, real drone performance, farm profitability and regional impact remain unverified.
