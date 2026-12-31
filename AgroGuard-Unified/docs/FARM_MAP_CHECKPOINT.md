# Farm map checkpoint · 13 December 2026

> **History, 13 December 2026.** For the current state read [project memory](../../MEMORY.md). The [documentation map](../../README.md#documentation-map) shows how this fits.


**Paused by the user.** Local checkpoint on `codex/asean-field`, based on `feature/unified-workspace` at `a6a6bf5`. No push, PR, merge or scheduled job. When the user returns and resumes, finish the implementation, run an independent final review, fix findings and push the reviewed work to the feature branch on the authorized remote. Do not force push or overwrite the shared branch.

## What exists

- The [design](../../docs/superpowers/specs/2026-12-13-asean-farm-map-design.md) and [implementation plan](../../docs/superpowers/plans/2026-12-13-field-operations.md) are in this worktree. Read AGENTS.md before editing.
- `dc354df` starts the actual app in the ASEAN map, removes the second sidebar entry and old command, routes the editor split to the map, and passes the selected registered parcel into 3D. Search results for example farms open the existing FarmView. There is a first pass at compact gradient SVGs in components/FarmMark.tsx, used in the sidebar and top bars. The user rejected the glossy image sheet. Do not use it. The SVGs still need a visual review and rollout to feature headings.
- `f7e9ab9` adds a standalone TypeScript field simulator in lib/farmview/fieldLab.ts and a typed authenticated read for /telemetry/latest. The simulator uses clipped passes, non-spraying transfers, a fixed time step, volume accounting, bounded virtual pump output, conditional integration and derivative on the measured flow. Test parameters are illustrative. This is separate from the existing backend irrigation PID in agriquill/pid.py and season.py.
- The running prototype is separate from the React app. It demonstrated the proposed dark map, linked field outline, 3D scene, minimize/restore, full screen, drone playback and area-based impact calculations. Its scenery is illustrative. No prototype screen proves production integration.

## Next session

1. Work in the isolated checkout, not the original Downloads checkout. From AgroGuard-Unified/apps/agroguard-web, the farm source is src/features/farm-simulation. The worktree uses a local node_modules junction to the original installation. Avoid reinstalling through that junction. The development server for the worktree was started at localhost port 5175 with a separate Vite cache. Port 5173 serves the original checkout. Recheck processes on return.
2. Wire the simulator to components/fieldsim/FarmView.tsx using the selected local metre ring. Keep one engine per farm and parcel, update through the render clock, throttle readouts, and reset on selection or mode change. Implement the visible drone, water mist on working passes, pause/resume, replay, tank, flow target, fault and recovery. No control of physical equipment. Verify pause, tab suspension, loss of WebGL, empty tank, stale readings, and no spray outside the field. Test after restoring a minimized view.
3. Connect read-only device inspection using farm and parcel terms, getDeviceReading and getMonitoring. Validate the actual server response, device identity, source, time and units. Keep manual readings, simulated sensors, forecasts and missing data distinct. Never infer physical sensor coordinates from a parcel centroid. Protect against late requests and cross-farm leakage. Preserve existing safety and experimental gates.
4. Bring the reviewed prototype interactions into React. Keep the existing terrain, weather, map, flood, model replay, agronomy and market workflows. The old spatial dashboard is no longer mounted. Inventory its remaining useful functions before deleting code. Verify direct map selections, search, role permissions, keyboard navigation, layer controls, market routes, desktop and phone layouts, and the seven locales. Keep simulation optional. Avoid duplicate live badges and invented metrics.
5. Run frontend typecheck, farm tests, production build, and backend PID, telemetry and live tests, then the farm gate with throwaway data. Use the existing Python 3.12 environment where available. Check screenshots and renderer budgets. Request the independent review the user chose before publishing. Confirm remote access and branch name first. If the push is denied, report it and preserve the commits.

## Verification boundary

The final checkpoint passed `npm run typecheck` and `npm run test:farm-sim` with 834 tests passing and zero failures after removing a duplicate sidebar toggle.

The baseline passed 829 frontend tests. Five new cases cover concave paths, fixed-step consistency, PID and fault behavior, reading validation and map defaults. No browser verification of the React checkpoint, production build, backend gate, hardware testing, or final independent review has been completed at this pause.
