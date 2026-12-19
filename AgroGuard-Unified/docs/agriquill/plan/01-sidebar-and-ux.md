# 01 · Sidebar workflows and interaction design

[Engineering plan](README.md) · [Handoff](HANDOFF.md) · [Data guide](04-data-guide.md)

**Design specification.** Changes below are proposed for a later implementation pass.

Proposed interaction specification for /farmsim/ at 5223466. Keep the original map, 3D scene, selection controls, credits and map status row intact. Changes live in the AgriQill shell, sidebar destinations and lowest footer. Keep the current icon order and keyboard navigation.

## One field across six destinations

The manager needs to see what changed, what evidence is current and which action can be rehearsed. The planner needs to see which areas are comparable and what the records cover. The farm owner needs to see which input changes the result. These are design hypotheses to test with users.

**Navigation proposal.** Inside Workflows, replace the pipeline illustration as the default page with a Hybrid farming workspace. Keep equipment, calendar and a compact flow history reachable there. Put regional records in Knowledge, with a direct link from the alert and the comparison. Keep the original destination IDs. This avoids a second map, a new rail icon and duplicate controls.

**Example path** · Existing farm map → selected rice field → Agents → water alert → Workflows → water rehearsal → simulated decision → Knowledge → Ayeyarwady paddy → Workflows → compare rice with rice–fish → Tests → inspect evidence.

## Shell and selection

Start in App.tsx, components/ActivityBar.tsx and Sidebar.tsx. The map owns selection. The shell already holds a `FarmBookmark` ref with kind, id, field and contract. A ref mutation does not rerender React. Snapshot it on navigation away from the map when available. Some exit paths clear the bookmark before the shell receives control. Use the chooser in that case. Leave the map’s bookmark untouched. Revalidate the snapshot against the current example catalog or authorized farm and parcel list. Preserve normal map return behavior. Test paths that clear the bookmark, including the explicit Ops return.

**Missing or conflicting context.** A URL, demo default, fleet field ID or onOpenOps argument cannot establish ownership or parcel identity. If the exact field cannot be verified, open a field chooser in the destination, scoped to permitted choices. Never auto-select parcel one. Show an explicit example selector separately. A denial clears restricted results and offers a return to selection. No automatic switch to an example.

**Session behavior.** Key drafts and pending requests by user scope, mode, farm, field, season and scenario revision. Separate examples from owned data even if IDs coincide. On navigation preserve unsaved inputs for that session. On context change cancel prior requests and discard late responses. On sign-out clear scoped memory. Ask before discarding edits. Do not promise restoration after a browser restart.

## Page-by-page work

### Agronomy · Understand field conditions

In components/agronomy/AgronomyView.tsx keep the existing crop and leaf tools accessible through their current integration. Add a concise field summary, current condition, source, observed time and next check. Use existing fieldOptions.ts as a starting point for management constraints. Clearly label rules, model outputs, illustrative values and user entries. An unsupported crop, absent image or unavailable provider gets a specific explanation. Never present a placeholder diagnosis.

Keep weather and irrigation together. Prefer the selected location’s dated provider data. When unavailable offer manual scenario input, clearly marked and removable. Put units above full-width inputs in Burmese. For flood context separate current elevation, assumed water level and terrain uncertainty. Preview depth as a hypothetical change. Never turn a terrain estimate into an official warning. Link to existing field tools without modifying the scene.

### Explorer · Inspect and compare inputs

Preserve the editor, boundary preview, scenario source, line navigation, lint diagnostics and unsaved draft. Separate example files from authorized contracts. Show source and revision next to an input difference. Preview a change before applying it. Link affected fields to Tests and return focus to the edited line. A regional yield transfer changes a scenario input only. Never rewrite an .agri file implicitly.

Display gross area, confirmed exclusions and usable area only when available. With no reviewed exclusion geometry, show unknown usable area or ask for an explicitly simulated area. Drawing holes, classifying obstacles and changing terrain are outside this release.

### Workflows · Rehearse operations and compare farms

Use one primary control panel for Hybrid farming, Water, Fleet and Calendar. Show the active scenario, pending changes and the next permitted action. The equipment preview must read the same scenario state as its controls. Keep the existing workflow explanation available as ordered steps with inputs, result and reason. Remove duplicate switches and disconnected demo statuses.

Default to an independent scenario. Rice and rice–fish share the same total land and accounting window. Offer separate shrimp and poultry worksheets with explicit costs and cycle assumptions. The comparison shows production, input gaps, operating margin, change from original and break-even. Never rank incomplete options as profitable. Link water restrictions and species assumptions to their source or TO VERIFY note.

Fleet controls use a connected selector with text such as Drone 1, a clear selected state and per-unit status. Offer water-only simulation, one unit per eligible field or one unit queued across fields. Show assigned, waiting, paused, refilling, blocked and complete. Keep pending configuration separate from applied configuration until Replay. No physical dispatch or mixing guidance.

### Agents · Triage alerts and record decisions

In AgentStudio.tsx and Sidebar.tsx lead with a queue of evidence-backed tasks. Keep role descriptions available as secondary information. Each item shows field, reason, first and last occurrence, evidence age, state and next action. Distinguish an empty queue from unavailable data. A stale sensor leads to inspection. A valid water case can open a rehearsal. Show what a decision recorded and whether follow-up evidence has arrived. Avoid decorative percentages, fabricated activity and duplicate alerts.

Make the contest replay work without a language model. Any optional explanation must cite the specific input rows, abstain when unavailable and never change alert priority, permissions, equipment state or safety rules.

### Tests · Show what passed and what remains unknown

Keep ScenarioChecks.tsx, ModelResults and OutputDrawer.tsx. Separate draft lint, simulation invariants, historical model evaluation and external test runs. Each result names its input version, scope, run time when known, and reason. Offer jump-to-line for editor issues. Show Unchecked, Blocked, Failed and Passed distinctly. Never turn API availability into a test pass. No invented runtimes, certification or hardware assertions.

### Knowledge · Investigate the region

In BrainVault.tsx retain crop, standard and harvest notes. Add a regional records view with a compact table for the 14 states and regions plus Nay Pyi Taw separately. Let users select a period, crop and area, then inspect the original publisher, table, page, units and transformations. Keyboard, click and touch must reach everything shown on hover. Keep selection when returning from a comparison. Reload only on an intentional filter change.

Use adjacent sections for crop statistics, historical disaster estimates and authorized post-harvest lots. Each section states its coverage and time window. A missing area stays visible with an explanation. Show reference-point rainfall apart from lot measurements. Add Compare with my scenario, then Preview assumption and Undo. No region-wide failure score, live ranking or GDP estimate.

## Lowest footer and responsive behavior

Change components/StatusBar.tsx and scoped workbench styles only. Retain the visible-tab health check, diagnostics shortcut and accessible Sources popover. Keep the map’s StatusStrip.tsx unchanged. Proposed desktop reading order is mode, service health, last evidence time, issues and Sources. At phone widths move secondary details into Sources. Retain the mode and an accessible offline indicator even when space is tight.

Use the existing dark surface and light text tokens. Reserve green for selected or verified success, amber for attention, red for a block and muted blue for reference data. Pair color with text or shape. Avoid a rainbow per drone, ornamental gradients and condensed monospace body copy. Use tabular figures, script-appropriate line height, plain-language labels and scalable controls. Reuse verified crop assets through one crop-ID lookup. If originals are missing, keep a text or existing icon fallback.

At 1440 px allow an inspector beside the task only if the task remains usable. At 876×686 and 830×686 keep one main task and at most one overlay. At 375 px use a single column, stacked form labels and a dismissible detail sheet. Move focus into an opened sheet, close with Escape, restore the trigger and respect reduced motion. Check 200% zoom, text contrast, keyboard order and Burmese glyph clipping. Do not hide failures by truncating values or masking overflow.

## Design acceptance

A first-time tester can find a stale reading, identify its source, compare a published yield, undo the change, explain why a margin is missing and return to the same field. Test in English and Burmese. Log task completion, wrong turns, time and any confusion between simulation and observation. Record the number of testers. Until tested, these remain goals.
