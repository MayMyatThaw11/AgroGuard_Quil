# AgriQill · From farm alerts to verified outcomes

> **Planning only** · Recorded against `feature/unified-workspace` at `5223466`. This publication adds documentation only. The proposed features, APIs and acceptance checks are future work.

[Start with the handoff](HANDOFF.md) · [Sidebar and UX](01-sidebar-and-ux.md) · [API, simulation and ML](02-api-simulation-and-ml.md) · [Build, test and demo](03-build-test-and-demo.md) · [Data guide](04-data-guide.md)

Help Myanmar farm managers and regional planners see what changed, judge the evidence, choose a response and check what happened afterward. The contest demo should show where AI helps and what happens when data are missing.

## In scope

- Connect Agronomy, Explorer, Workflows, Agents, Tests, Knowledge and the lowest status bar to the same authorized farm and field. Preserve the existing map, field selection and map row.
- Link observations, monitoring, alerts, forecasts, predictions, controls and follow-up evidence. Keep measured values, estimates, manual entries and simulations distinct.
- Carry forward the Myanmar harvest, water, hybrid farming, IoT and virtual fleet work. Preserve English and Burmese usability on phones and desktops. Keep optional language models out of the critical path.
- Start each simulation independently. Let users compare a public benchmark, explicitly apply it as an editable assumption and return to their original inputs.
- Use verified public records and clearly labelled simulations for the contest. There is no farm hardware or private farm dataset available for this demo.

## What already works

[The merged handoff](../Memory.md) documents the current evidence and gaps. The [farm service](../../../backend/agriquill/agriquill/live.py) already checks proposals and records a named decision. That decision alone cannot establish an equipment action or a benefit.

**Where the work starts.** Farm IDs can arrive without a parcel, including from examples. The existing bookmark is a navigation hint. Verify the parcel and the caller’s access before showing restricted evidence. The existing mixed-farm helper counts seed and feed costs only. Full scenario accounting and the regional transfer flow are new work.

## One connected competition demo

**Agreed order** — Start with farm operations, move to Myanmar regional intelligence, then return to the farm for a hybrid farming comparison. Carry the selected farm, field and season through the sidebar. Use the region and reporting period to find comparable records.

**Evidence available for the contest.** Use verified public records and clearly labelled simulations. No farm equipment, field measurements or accounts are available. Keep a visible Simulation label on farm events, charts, decisions and exports. Public regional figures retain their reporting period and source. A simulated sensor recovery cannot verify real irrigation or savings.

**1. Investigate a simulated field alert.** Start with an example rice field. The manager checks the simulated water reading and its age, rehearses a virtual response and records a decision. Show a stale reading as an inspection task. Keep follow-up pending until another simulated reading arrives. Approval sends no device command.

**2. Check the region’s public record.** Carry the region and crop into the planner view. Display harvested area, production and yield for a selected reporting period. Keep historical disaster estimates separate. Farm failure counts, profit and regional GDP loss remain unavailable. Never count a simulated farm or infer losses from a change in yield.

**Worked example.** Myanmar Agricultural Statistics, edition 2371, Table 3.03, PDF page 106 (printed page 98) reports 2024–25 Ayeyarwady paddy production of 9,953,729 long tons on 5,124,596 harvested acres. With the research pipeline’s conversion factors, 9,953,729 × 1.016 ÷ (5,124,596 × 0.4047) gives about 4.88 metric tonnes per harvested hectare. The publication does not separate seasons for this row.

**AI evidence.** The [offline research pipeline](../../../backend/agriquill/research/myanmar/README.md) compares regional crop yields retrospectively. Over 175 test pairs in the 2024 temporal split, mean absolute error was 0.2806 t/ha for the last available yield, 0.3901 for XGBoost and 0.3475 for the neural network and XGBoost average. Show the stronger baseline and the sample limits. These results cover multiple crops and regions. They do not validate a field forecast.

**3. Compare next season’s options.** Return to the same example field. Compare rice alone with rice and fish on equal land and time assumptions. Make yield, costs and selling prices editable. Show price sensitivity and break-even values only where inputs support them. Label all margins as simulations. Keep shrimp and poultry available as later comparisons where suitable.

## Regional benchmarks in the simulator

**Independent by default.** A new scenario uses its own inputs. Opening regional intelligence or switching sidebar pages leaves those inputs untouched. The simulation remains usable without a regional record.

**Compare.** Show the scenario assumption beside the reported regional value, including the crop, period, season coverage, units and source. Comparison alone changes no inputs.

**Use as an assumption.** The operator chooses whether to transfer a compatible value into an editable scenario. Keep the published figure and source visible after an edit. Label every resulting margin as simulated. A transfer never writes a harvest, telemetry reading or regional observation.

**Proposed interaction.** Preview the change in a copy, keep the original available and allow a one-step return. For Ayeyarwady, offer 4.88 t/harvested ha as a historical paddy reference. Explain that the source combines the reporting period without a seasonal breakdown. Keep it separate from a specific season’s observed yield. Apply the rate to harvested paddy area only, excluding any area taken out of rice production. Leave fish yield, survival, prices and costs alone.

**Implementation boundary.** Have the AgriQill backend supply read-only validated rows with the source edition, table, page, period, crop, region, units and unrounded value. Keep the simulator’s chosen inputs and edits separate from those rows. Check compatibility again when changing fields or crops. If a row is missing, ambiguous or incompatible, explain why transfer is unavailable and preserve the independent scenario. The existing field options and mixed-farm calculations can inform the comparison. Their parameters still need local validation.

**Demo check** — The operator can trace a number back to its source, explain which results are simulated and revisit the original decision. Losing the sensor or network must never turn an old reading into a current one. Replayed events stay out of observed regional totals.

The [public Palantir alerting workflow](https://www.palantir.com/docs/foundry/use-case-patterns/alerting-workflow) offers a useful pattern for linking evidence, decisions and outcomes. The proposal adapts that idea to agriculture.

## Engineering proposal for review

The proposed home for Hybrid farming is Workflows. It takes the place of the pipeline illustration as the first view and keeps equipment and calendar tools accessible. Knowledge holds regional records. Keep all six sidebar destinations and the original map.

| Build order | User-visible milestone | Evidence required |
|---|---|---|
| 0–1 · Baseline and field context | Change pages without losing or silently switching fields | Field-two round trip, expired access and delayed-response checks |
| 2 · Operations | Inspect an alert, rehearse, decide and revisit the result | Fault recovery and zero real writes during replay |
| 3 · Regional evidence | Verify a regional crop value and its origin | Reconciled source row, missing-area handling and clearly dated model comparison |
| 4 · Hybrid economics | Compare, transfer and undo a yield assumption | Unit checks, shared area, missing prices and exact original input restoration |
| 5 · Remaining tools | Use the virtual fleet, editor, evidence and diagnostics in either language | Per-unit water conservation, keyboard navigation and narrow-screen checks |
| 6 · Review | Complete the three-minute demonstration | Reproducible tests, performance traces, independent review and unchanged map |

### Implementation handoff

Use these three specifications together. Start at the merged baseline, reproduce the first field-selection case and work through the acceptance checks in order.

- [01 · Sidebar workflows and interaction design](01-sidebar-and-ux.md)
- [02 · API contracts, simulation rules and model evidence](02-api-simulation-and-ml.md)
- [03 · Build order, verification and competition walkthrough](03-build-test-and-demo.md)
- [04 · Data inventory, verification and recovery](04-data-guide.md)
- [Handoff and next actions](HANDOFF.md)

### Release decision

Do not release with wrong-field data, unauthorized access, real writes from a simulation, an unexplained economic total, a broken map return or a mislabeled forecast. Record failures and skipped checks separately. This proposal covers implementation and independent review. Publishing a branch or merging it is a separate decision.

## Out of scope

Changes to the original map and other AgroGuard features. Physical dispatch and regional GDP estimates remain unsupported by the available evidence.
