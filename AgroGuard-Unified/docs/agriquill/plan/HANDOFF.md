# AgriQill workflow release handoff · December 2026

> **History, 19 to 21 December 2026.** For the current state read [project memory](../../../../MEMORY.md). The [documentation map](../../../../README.md#documentation-map) shows how this fits.


The implementation branch is `codex/agriqill-workflows`, based on `399c0b7`. Read [implementation and demo](IMPLEMENTATION.md) and [verification and open checks](VERIFICATION.md) first. The original planning checklist below describes the starting point. Do not repeat it or use historical publication instructions.

## Product goal

A manager follows a water alert on one example field, inspects its age and origin, and rehearses a response. A planner checks comparable Myanmar public records. The manager returns to the same scenario and compares rice with rice–fish, including the assumptions that change the result. Each figure should answer “Where did this come from?” and “What could change this decision?”

The competition has no farm-specific records or hardware. Keep the demonstration usable without a local language model. Use deterministic, visibly simulated device events and verified historical statistics. A user must be able to tell which evidence is missing, which readings were replayed and which results are scenarios.

## Read in order

1. [Master plan and scope](README.md) and [repository rules](../../../AGENTS.md).
2. [Interaction design](01-sidebar-and-ux.md) for all six side destinations and the lowest status bar.
3. [Existing API and proposed contracts](02-api-simulation-and-ml.md) for access checks, evidence, calculations, models and failure cases.
4. [Data guide](04-data-guide.md) for local archive paths, source identity, coverage limits and recovery from a fresh clone.
5. [Build and verification checklist](03-build-test-and-demo.md) for development order, commands, test cases and the three-minute demo.
6. [Previous checkpoint](../Memory.md), [methods](../skills.md) and [earlier seven-task plan](../../../../docs/superpowers/plans/2026-12-15-agriqill-handoff.md) for regression history. Do not restart the previous plan or reuse its publication commands.

## Original scope at planning time

Paths below are relative to `AgroGuard-Unified`. Preserve the default map, its controls, the 3D renderer, the map status row and all unrelated AgroGuard functionality.

| Existing entry point | What to inspect first | Remaining task |
|---|---|---|
| [App shell](../../../apps/agroguard-web/src/features/farm-simulation/App.tsx) and [activity rail](../../../apps/agroguard-web/src/features/farm-simulation/components/ActivityBar.tsx) | The map bookmark contains more context than a farm ID. Some paths clear it. | Validate the selected field on each transition or explicitly request a selection. Isolate session drafts by user, mode and scenario. |
| [Sidebar](../../../apps/agroguard-web/src/features/farm-simulation/components/Sidebar.tsx) and [lowest status bar](../../../apps/agroguard-web/src/features/farm-simulation/components/StatusBar.tsx) | Workbench controls, diagnostics and service health already exist. | Connect the pages to one scenario. Give hybrid planning a home in Workflows and regional records a home in Knowledge. |
| [Harvest calculations](../../../apps/agroguard-web/src/features/farm-simulation/lib/farmmap/harvestWatch.ts) | Existing map Harvest separates accessible lots, historical events and reference-point rainfall. | Reuse definitions while preserving the existing map. Add public crop comparison in the sidebar. |
| [Field simulation](../../../apps/agroguard-web/src/features/farm-simulation/lib/farmview/fieldLab.ts) | Water control and route splitting are simulated. | Test a separate multi-field scheduler, explicit faults and volume conservation. Keep hardware and chemical actions disabled. |
| [Farm API](../../../backend/agriquill/agriquill/api/main.py) and [proposals](../../../backend/agriquill/agriquill/live.py) | Existing watch and decision routes can persist state. | Prevent the replay path from writing to real stores. Recheck authorization and contract revisions on owned data. |
| [Water rehearsal](../../../backend/agriquill/agriquill/rehearse.py) and [mixed farming](../../../backend/agriquill/agriquill/mixfarm.py) | Design assumptions require field validation. Existing margins are partial. | Validate units, costs, time windows and missing inputs before calculating a scenario. |
| [Offline research](../../../backend/agriquill/research/myanmar/README.md) | Existing experiments compare regional yield models. The latest available yield baseline led the recorded temporal comparisons on MAE. | Audit a small read-only export and keep model candidates isolated. Avoid inferring farm failure or GDP from yield. |

## Original acceptance checklist

- [ ] Fetch and inspect the current target branch and local edits. Work from a fresh `codex/` branch. Capture baseline checks and identify changes since `5223466`.
- [ ] Confirm a local development setup. The app route is `http://localhost:5173/farmsim/`. Check `http://127.0.0.1:8010/health` and `http://localhost:5173/api/v1/agriquill/health` separately. A successful health check alone does not prove access to a farm.
- [ ] Write the field-two round trip test first. Cover a delayed result from another field, an example ID matching an authorized ID, stale contract revision, missing parcel and sign-out.
- [ ] Verify that an expired reading leads to inspection. Rehearse the water alert only after a fresh simulated reading arrives. Assert zero production writes. Build the regional snapshot independently.
- [ ] Connect the reviewed regional value to an optional comparison. An independent scenario must work without the snapshot. Prove preview, apply, manual edit and undo, including source and original value.
- [ ] Complete the remaining accounting, fleet, localization, accessibility and performance cases. Perform independent review and rerun affected tests before any publication.

## Handoff to the next reviewer

Report changed paths, baseline and final commit IDs, tests run with exit status, skipped checks and reasons, screenshots for both languages, data versions, measurement units and unresolved risks. Preserve an example of stale data, an access denial, an incomplete regional record and a missing cost. Stop release on any wrong-field evidence, real write from replay, untraceable amount or changed protected map behavior. Never describe scenario output as a measured improvement.
