# ASEAN farm map and 3D field workspace

## Purpose

A grower opens Farm Simulation, locates a farm on the ASEAN map and works on that land in 3D. The same field should answer three questions. What needs attention on the farm? What evidence supports that assessment? How might it affect harvest and sales?

## Approaches

The user chose one view with an optional simulation attached to the selected field. It keeps the terrain, camera and parcel identity stable while trying a scenario. The alternative of a separate demo mode preserves the old preset layouts but loses the selected field. Putting both existing screens on top of each other keeps the duplicate controls and lets unrelated readings look like field observations.

## Journey

- Open the ASEAN overview on entry after sign-in, including when a browser remembers the old 3D screen. Keep one map destination. Redirect old commands, shortcuts, tour actions, split editor and file links to the appropriate map or import action. Keep unrelated workspaces available.
- Keep regional navigation, search, roles, trace, imports, onboarding, route planning and buyer workflows. Selecting a cluster or region navigates the map. Selecting an individual farm or field on the map or from the farm search opens its 3D detail. Trace and route picking retain priority. Preserve selection across map and detail. Back to map restores position, bearing, pitch, filters and focus.
- Use the existing FarmMapView and FarmView with the selected FarmTarget. A selected parcel wins. With multiple fields and no explicit parcel, show which field is in focus, initially the largest mapped one, and allow switching in the scene or list. A location without a boundary offers tracing and location-level facts only. Keep ASEAN limits. Never show a generic grid as that farm.
- One header holds back navigation, farm and field identity, and simulation state. Fold redundant preset selectors, station badges, live clocks, overlays and KPI strips into the relevant tool or remove them. Keep other functions such as export and help accessible. Preserve existing permission checks. While 3D is open, underlying map controls cannot take focus or clicks.

## Layout and controls

Use the map's light and dark surfaces, neutral type and leaf accent. Reserve blue for water and amber or red for warnings with text. Use daylight as a clearly labelled viewing option where actual night makes the field hard to see. Show weather preview separately from current conditions.

Start with the dark ASEAN overview, the existing Layers and Filters card, regional minimap, search, zoom controls and a selection bar. Use high-contrast cluster counts. Keep the agricultural tools as the default. Opening a farm fills the available viewport with its 3D scene. Match the map's floating card style. A collapsible left card includes a clickable parcel outline linked to the 3D selection. Keep camera, measurement, full screen, minimize and close controls in dedicated space. Minimizing returns to the map with a small restorable 3D preview. Preserve the active parcel, camera and playhead across restore. Closing dismisses the scene. Full screen uses the browser control where supported.

Keep attribution legible and clear of the season timeline. Measurement labels appear on request, stay in the scene, and avoid collisions. Put the layer key with the active layer. At narrow widths, use a collapsible bottom sheet with a visible field summary, dedicated scrolling for detail and room to interact with the map. Base this on available space inside the app, including at tablet widths. Keep keyboard focus visible, support Escape, touch targets, translations in the existing seven locales and reduced motion.

## Impact estimates

Keep the field, forecast and market workflows primary. Let users optionally explore changes using the selected field's boundary area. Calculate volume change in cubic metres as area in square metres times depth change in millimetres divided by 1,000. Calculate harvest change in kg as hectares times user-entered yield change in kg per hectare. Multiply by the entered unit price for change in gross sales. Show units, inputs, exclusions and the area used. No implied causal relationship between water, yield and prices. Keep scenario assumptions per parcel and separate from recorded data, forecasts and sales. Example farm results are illustrative. The prototype uses an illustrative drone path with play, pause, replay and scrubbing.

## One panel, three decisions

- **Field** opens first. Show crop, stage, area, water and weather, terrain, nearby features, flood, mixed farming and planning. Keep the selected item and table in sync. Offer crop, vegetation index (NDVI), radar and moisture layers with units, legend, date, filters and coverage. Keep sensor, canal, sluice, pond, livestock, structure, drone and rover inspection, status filters, reserves and missions where the underlying data or simulation supports them. Keep season playback and agent events together in one timeline.
- **Forecasts** brings the available model outputs, irrigation guidance, flood outlook, season planning and engine comparisons into the same context. Show the source, run or observation date, forecast horizon, uncertainty and validation limitations when supplied. Distinguish past observations, forecasts and scenario runs. Preserve access to existing crop suggestion, leaf analysis, anomaly information and model notes where supported, with explanatory material under methods. An unavailable model gives a reason. The old ML Brain modal is documentation and cannot establish that inference ran.
- **Market** shows available harvest estimates or records, crop-specific outlook, offers, buyer demand and transport actions with units, currency, geography and date where available. Use existing market availability and producer checks. Keep regional data distinct from field records. Keep trading and route actions in their existing authorized workflows. Do not prefill sales from an invented quantity or a simulation.

## Data and interactions

Keep the current React, TypeScript, Three.js and map stack, existing authenticated typed API and backend contracts. Reuse existing loading and retry paths. Cancel or ignore late responses after a change of farm, field or season. Scope data by farm kind, farm ID and parcel ID, and runs by season and engine. Never carry readings or playback between fields. Keep per-farm values labelled at farm scope. Preserve explicit unknowns, partial map coverage, offline states, stale warnings, WebGL recovery and permission restrictions.

Simulation starts off. Starting it explicitly adds clearly identified illustrative equipment, motion and readings within the selected geometry, or uses a supported season run for the selected parcel. Show a persistent simulation label, play, pause, day, speed, replay and exit controls. Keep illustrative values separate from backend model results, even inside simulation. Do not pass local examples to real-farm APIs. Example farms support illustrative exploration only, with no invented season forecasts. No writes to real devices, observations, offers or ledger from preview actions. Exit restores field context. No new dependencies, model training, model promotion, LLM downloads or changes to safety gates. Preserve experimental flags and TO VERIFY labels.

## Data distinctions

Generated example polygons remain selectable in 3D and are identified as illustrative shapes. Where an example uses an OpenStreetMap outline, identify the outline source separately from illustrative crops. A registered location with no boundary never receives a generated polygon. The default view shows the farm without simulated equipment.

Label the original water-depth layer as standing water in cm. Show volumetric soil moisture only with a matching source and unit. A satellite water index is a separate dimensionless measurement. A missing source disables that layer with a reason. A farm with a supported season offers both equipment preview and model replay as distinct choices. Run only one at a time, stop the old playback on switch, and tie timeline events to that mode. Preview remains available when a model is unavailable.

## Verification and implementation choices

The builder chooses component boundaries, exact responsive breakpoints, camera fitting, geometry placement and token values. Reuse existing components and consolidate duplicated controls. Check actual handlers and API contracts before retiring the old screen. Cover startup and old saved routes, map selection and back, field switching mid-request, unavailable data, access restrictions and simulation isolation. Verify render budgets, daylight and dark themes, narrow and desktop layouts, keyboard, translated text and reduced motion. Run frontend tests, typecheck and build, the farm verification gate and local API smoke checks with throwaway data. Record pre-existing failures separately. Confirm no overlap at the supplied screenshot sizes, 375 and 1440 pixels, and no repeated map entry or unrelated fixture values.
