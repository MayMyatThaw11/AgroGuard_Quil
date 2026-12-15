# AgriQill handoff · 15 December 2026

[Start the execution plan](../../../docs/superpowers/plans/2026-12-15-agriqill-handoff.md) · [Scope](agent.md) · [Methods and evidence](skills.md)

## What this checkpoint contains

- The original /farmsim/ opens on the ASEAN map. Individual targets use the existing 3D workspace. New work includes imagery and terrain by location, fallback handling, selection on terrain, an optional illustration with aligned generated plots and a session bookmark for returning from the sidebar. There is no cadastral guarantee or durable camera restore. Source outlines and example crops are distinct.
- Explorer, Workflows, Agents, Tests, Knowledge and the lowest status bar changed. The user wants to retain the map row. Check narrow Burmese text on the actual device. The inspector and drawer share limited space.
- Weather requests follow the selection. Manual visual states are a fallback. Rice planning is conditional on eligibility and service availability. Flood levels are scenarios over approximate elevation. ModelResults requests model evidence on demand. A request succeeding does not establish inference.
- Water simulation partitions one selected field across 1–4 virtual drones. The connected D1–D4 control separates individual selection from fleet actions. Tank and fleet changes take effect on Replay, which resets progress. Read-only device data and simulation inputs must stay separate. No physical flights, chemical application, fleet across multiple fields or device commissioning were verified.
- cec795f adds 14 Natural Earth shapes and pure helpers plus a forecast fetcher. No Harvest tab, regional performance service or national live monitoring is shipped. The boundary set groups Nay Pyi Taw with Mandalay. Never use it for legal assignments.
- fc55a89 adds an offline script only. No production backend model change. 2,000 synthetic observations across ten townships, seed 7. Expanding years 2021/22/23 gave crop log loss 0.02045/0.00662/0.00281 for XGBoost against forest 0.09445/0.08109/0.07393. Crop error was worse in 2022. Next township sample yield MAE in t/ha was 1.808/1.782/1.824 against training mean 1.693/1.680/1.701. This is irregular sample order, not a fixed horizon. Do not promote. Source SHA256 5f88125e87f7ef66c7cc3b90a3cc2e5055bee14b5c31d55b64f0a6c2d7fac878.
- At the prior local check, farm_ayeyarwady_demo had 23 model-card entries marked not run and seven paddies without monitoring evidence. Recheck under current authorization. Do not generalize to other farms.

## Verification limits

847 frontend tests passed in the last ordinary suite, which excludes a network acceptance test. Earlier location smoke passed before the latest selector styling. Earlier targeted Python checks passed, but the broad pytest log stopped at 60% with six failure markers and no completed traceback summary. Treat backend status as unresolved. Preserve those failures, reproduce in a clean test context, compare to base and record exact names. Independent review reported no blocker on the inspected changes and flagged Replay clarity. No guarantee of zero defects, hardware readiness or contest impact.
