# Farm equipment and field workspace implementation plan

> Use superpowers:executing-plans for inline execution. Keep the feature in the existing farm map.

**Goal** Open the ASEAN map first, with an interactive field simulator, real read-only device status and a traceable water control experiment inside the selected 3D field.

**Architecture** React Three Fiber uses one local metre frame per farm. The simulation integrates in fixed time steps independently of rendering. The existing FastAPI telemetry and monitoring endpoints provide declared devices and model output for registered parcels. Keep illustrative sensor and spray state local to the preview.

**Tech stack** TypeScript, React, Three.js, Python, node:test and pytest.

**Spec** [ASEAN farm map](../specs/2026-12-13-asean-farm-map-design.md) with the requested interactive drone, simulated water spray, IoT and PID extension.

## Global constraints

Reuse the existing typed client, farm permissions, safety gates and development environment. No deployment, new package, physical device commands, recipe recommendations or fabricated observations. Keep model replay and illustrative equipment modes distinct.

## Review focus

Check concave parcel gaps, paused time, low frame rates, stale or wrong sensor data, and switching fields while a request is pending.

## Tasks

- [ ] Write failing tests in tests/farm-simulation/fieldLab.test.ts for concave boundary clipping, inert travel, pause, tank exhaustion, volume accounting, PID saturation, stale sensor hold and reset. Implement lib/farmview/fieldLab.ts with field-local paths, virtual flow, bounded integration, and fixed-step updates. Re-run the tests.
- [ ] Check the live device contract and add typed reads to lib/api.ts. Test readouts, missing and outdated timestamps, device identity and parcel selection. Use only the backend's declared sources for registered farms. Run the existing backend PID and telemetry tests.
- [ ] Test startup routing and legacy navigation. Consolidate App.tsx, ActivityBar.tsx, CommandPalette.tsx and lib/viewMemory.ts on the map. Update FarmMapView.tsx and fieldsim/FarmView.tsx for one field view, full screen, minimize, close, selection and mode controls. Preserve the existing season, map and market flows.
- [ ] Render the equipment layer, spray, interactive sensor markers, PID status and scenario results in fieldsim and style in scoped farm CSS. Verify start, pause, spray toggle, telemetry fault, recovery, replay and switching parcels. Verify the device panel and comparable results under different step intervals.
- [ ] Run npm run typecheck, npm run test:farm-sim, npm run build and relevant API checks. Inspect responsive layouts and the live simulation in a browser. Review the diff and publish the verified local version for development.
