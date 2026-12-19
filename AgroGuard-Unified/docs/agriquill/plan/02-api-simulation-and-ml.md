# 02 · API contracts, simulation rules and model evidence

[Engineering plan](README.md) · [Handoff](HANDOFF.md) · [Data guide](04-data-guide.md)

**Design specification.** Changes below are proposed for a later implementation pass.

Technical proposal for the AgriQill web feature and backend only. References below use AgroGuard-Unified/apps/agroguard-web/src/features/farm-simulation and AgroGuard-Unified/backend/agriquill/agriquill. API paths are relative to /api/v1/agriquill. Verify against OpenAPI and the active test configuration before changing a client. All new routes below are proposals.

## Boundaries and ownership

**Browser.** App.tsx owns the active context, navigation and in-session scenario revisions. Put selectors and validation adapters under lib. Store deterministic replay state in memory. Use one reducer for run, pause, fault, inspection, decision, next reading and reset. Derive queue counts and status from it. Keep the demo clock separate from wall time. Never insert simulated events into real observations or submit them to a real proposal endpoint.

**Farm API.** api/main.py authenticates requests and checks visibility. Domain functions own units, eligibility, validation and calculations. Place new pure computations in sibling modules. Preserve gates.py, safety.py, existing role checks and caller identity verification. Keep contract reads, approvals and harvest records in their existing stores. The proposed scenario evaluator must have no domain write or dispatch capability.

**Research.** research/myanmar stays separate. Publish a small approved read-only snapshot with a schema version, checksum and source metadata. The serving process must not import training code, read arbitrary request paths, contact publishers on a page load or depend on a notebook. Do not commit raw publications, local credentials or restricted artifacts.

## Shared records

- **Context** — mode (example or authorized), farm ID, parcel ID, contract hash when applicable, season ID or explicit scenario interval, crop ID, canonical region ID when verified, scenario ID and revision. Keep the authenticated principal on the server. An unresolved map ID cannot become a farm permission.
- **Evidence** — stable evidence ID, context or regional scope, metric, value or null, unit, origin, method, observation or reference period, availability time when known, retrieval time, freshness status, source locator, uncertainty where supported and missing reason. Preserve original units. Display timestamps in Myanmar time, keep the original offsets and avoid invented day precision.
- **Alert** — rule and version, context, contributing evidence IDs, first and latest timestamps, severity, state, allowed next step and reason. Deduplicate repeat observations by source identity. Group an open issue by context, rule and episode. A new episode can start after resolution. Late data must not reopen a closed episode silently.
- **Decision and follow-up** — proposal or demo event ID, actor, accepted or rejected choice, time, input revision, cited evidence, simulation flag, actuation status and subsequent observation ID if available. Separate acknowledged, decided and followed up. Record an observed change without attributing causation.
- **Scenario revision** — parent revision, field and period, units, input source per value, benchmark ID and immutable source value when used, override, scope of costs, generated outputs and warnings. Recompute with unrounded inputs. Keep a source-linked change log and export mode with the values.

## Reuse existing routes

| Purpose | Existing interface | Required behavior |
|---|---|---|
| Context | GET /contracts and GET /contracts/{farm_id} | Resolve visible contracts and verify the selected parcel against the current revision. |
| Monitoring | GET /contracts/{farm_id}/monitoring and GET /telemetry/latest?device_id=…&metric=… | Verify a device belongs to the selected permitted farm. Keep measured, manual, scout and modeled evidence distinct. |
| Weather | GET /weather/now?lat=…&lon=… | Check the location, provider time and age. A current condition is separate from a forecast. |
| Review | GET /proposals?farm_id=… | Read visible items only. A refresh must never call watch. |
| Authorized writes | POST /contracts/{farm_id}/watch and POST /proposals/{proposal_id}/decision | Watch can persist proposals. Use only for the existing authorized manager flow. The decision body contains decision (approved or rejected) and decided_by matching the caller. On 409 refresh and require review. |
| Outcomes | GET /farms/{farm_id}/lots, /farms/{farm_id}/harvests and /farms/{farm_id}/harvests/score | Complete paging, show exclusions and keep lots distinct from harvest labels. A failed page means incomplete coverage. |
| Model evidence | GET /contracts/{farm_id}/model-card and /contracts/{farm_id}/harvest-reference | Bind results to the contract, metric, baseline and horizon. Missing support requires a visible reason. |

Avoid the season-run write path for replay. It can cache results. Reuse the pure computation in rehearse.py only when its required inputs are present. Keep replay outcomes local. An approval in either flow does not establish equipment movement.

## Proposed new interfaces

### GET /regional/benchmarks

Accept region_id, crop_id, reporting_period and optional season. Support a bounded regional list and exact record lookup by benchmark_id. Return snapshot version, coverage, available reporting periods, rows and warnings. A row carries original and canonical area names, region ID, crop, season or unspecified, period, harvested hectares, production in metric tonnes, yield per harvested hectare, source ID, checksum, table, page, quality, revision and publication or catalog date with its meaning. Valid filters with no matching data return an empty list and reason. A missing or corrupt snapshot returns unavailable. Never substitute a national statistic.

### POST /simulations/compare

Accept one independent scenario and one candidate, each bound to the same field and accounting interval. Include context, request revision, usable area and source, harvested paddy area by cycle, species, quantities, survival, weights, prices and itemized costs with units. An optional benchmark reference includes ID, version, target input and any explicit override. Resolve the original value server-side. The client supplies no trusted source label. A compatible aggregate can be used only as a stated assumption. Reject cross-crop, incompatible unit, unresolved region, future-as-of and season mismatches. An unspecified season is eligible only for an explicitly aggregate scenario assumption. Keep annual rows with unspecified seasons labelled aggregate. Never describe them as measured seasonal inputs.

Return input revision, normalized quantities, costs by category, revenue, operating margin, margin difference, break-even and sensitivity outputs, missing fields, warnings, calculation version and lineage. Always mark the result simulated. Return null with a reason for a partial economic result. Reject negative area or price, nonfinite quantities, invalid survival or impossible allocation with a field-specific 422. A changed snapshot or contract yields 409 and requires a new preview. Recheck owner visibility for owned farms. Restrict examples to the example context. Use 401 or 403 as appropriate, with no hidden-farm data in the response.

### POST /simulations/water

For explicit rehearsal only, accept context, revision, declared input origin, dated depth projection bands, weather sequence, proposed action day, target, floor and area with units. Validate ordered dates, equal horizons, ordered bands, bounds and action index before calling rehearse. Return hold and response projections, horizon, assumptions, missing inputs, model version and simulation flag. A stale or untrusted reading blocks a current-data recommendation. A separate labelled replay may continue on preset data. If the service is down, retain the last result with its revision and disable recomputation. No silent substitution.

**Trust boundary.** Client-supplied readings, bands and origin labels support hypothetical replay only. For any current-data recommendation the service must independently resolve authorized records, verify farm, field, device, source, units, freshness and revision, then derive the projection from those records. If verification fails, return an inspection or unavailable state. Test a forged source label and a device belonging to another farm.

## Simulation invariants

**Sensor failure.** Reuse existing source-specific freshness policy for real monitoring. Verify timezone, unit, device mapping and timestamp order. Missing, stale, future, duplicate, uncalibrated or disconnected readings get explicit states. An offline source never becomes a zero reading. An inspection requires a new valid observation before resuming a current-data recommendation. Manual input changes provenance and cannot impersonate a sensor.

**Water and fleet.** Reuse lib/farmview/fieldLab.ts for motion and flow mathematics without changing the original map renderer. Wrap it in a Workflows-only scheduler keyed by scenario, field and job. Validate 1–4 virtual units with the supported simulated tank profiles. Split passes without overlap or queue each field once. Surplus units idle. Busy fields cannot be assigned twice. Multiple fields require verified geometry within the same permitted scenario. Reject unsupported geometry visibly. Preserve pending assignments until replay starts.

Use bounded positive time steps and existing controller limits. Stop flow on pause, empty tank, sensor loss, non-work travel, invalid data or cancellation. Reset accumulated control state before resuming. Verify starting water plus refills equals remaining plus applied water within numerical tolerance. No double counting after pause, seek or restart. The display represents virtual water only. No real fleet capability, chemical treatment or product rate is implied.

**Hybrid accounting.** Define total usable land and the same accounting interval before comparing options. Deduct the union of confirmed exclusions once. Within each cycle rice area plus exclusive refuge, pond and other uses cannot exceed usable area. Fish sharing rice water do not require a second copy of the shared land. Multiple harvests require explicit cycles and time compatibility. Do not silently annualize a partial cycle.

- Paddy tonnes = scenario t/harvested ha × harvested paddy ha. Convert tonnes to kg before multiplying by MMK/kg. Keep paddy separate from milled rice.
- Aquaculture kg = stocked count × survival fraction × harvest weight in kg. Treat species, salinity, cycle, feed and mortality assumptions as editable and unverified. Keep shrimp and fish parameters separate. Use a separate flock cycle and sale unit for poultry. Never apply a fish conversion factor to poultry.
- Operating margin = sales − included operating costs. Count seed, stock, feed, field inputs, labor, water, energy, transport and shared costs once. Disclose capital and excluded costs separately. Missing costs cannot default to zero. mixfarm.margin currently covers a narrower seed and feed calculation. Do not add its subtotal to the same itemized costs.
- Break-even price for one product = (included costs − other product revenue) ÷ marketable quantity. For zero saleable output return unavailable. When other revenues cover the costs, explain this explicitly. Report the difference from the original margin separately. Show user-controlled price and survival scenarios without probabilities. Never promise profit.

## Data and AI pipeline

**Inventory.** At planning time the local validated CSVs contained 3,143 crop rows, 27 event rows, 341 weather rows, 22 price rows and 24 economy rows. Row counts say nothing about nationwide coverage. Review source rights and each export’s suitability separately. Keep the 7,300 vintage rows as historical versions, never additional independent farms.

**Build the export.** Validate publisher, SHA-256, source page, applicability and availability before exposing a row. Normalize names through the reviewed crosswalk. Keep unresolved boundaries separate. Never merge Nay Pyi Taw with Mandalay because a map polygon does. Test conflicting revisions, missing years, partial periods, zero harvested area and crop-specific conversion units. Deduplicate by canonical geography, crop, season, reporting period and compatible definition with an explicit revision rule. Quarantine conflicts. Aggregate yield as total tonnes divided by total harvested hectares on comparable coverage.

**Public history.** Keep 2015 disaster damage and production losses separate. Tanintharyi is missing from the assessment table. Never add crop area losses to financial damage. Separate the recent authorized 30-day harvest lot view from historical events. Count flagged and measured lots against eligible lots, disclose missing counts and keep overlapping indicators separate. A point rainfall forecast cannot verify lot moisture.

**Two independent evaluation tracks.** For farm evidence, inspect the existing model card by target. For a reading forecast, freeze issue time and horizon, compare against persistence and score only matched subsequent evidence. Replay demonstrates behavior only. For regional yield, reproduce the offline temporal and regional holdout runs using the same release cutoffs, features, train-only preprocessing and seeds. Retain latest-available yield, historical mean and ridge baselines alongside XGBoost, the four-layer network and their averaged prediction. Do not choose whichever candidate wins after seeing the answer.

**What to show.** Include a read-only historical evaluation snapshot with run ID, target, units, horizon or reporting-label lag, validation and test sizes, cutoff, feature availability, warning counts, MAE, RMSE and WAPE with denominator handling. Report supported region and crop slices with sample sizes. Label catalogue date proxies and convergence warnings. Check data-release timing separately from observation timing. Missing or unreliable cutoffs exclude the row from prospective performance claims.

**Promotion rule.** Keep the current offline candidates isolated. Require additional independent time origins, a predeclared metric and baseline, walk-forward improvement, region checks and a shadow evaluation before proposing a live model. A model outage never triggers an unvalidated fallback. If supported, offer a named baseline with its limitations. Otherwise abstain.

**Future evidence gates.** Monthly area loss needs at least 48 comparable consecutive reports for a fixed cohort before evaluating the existing helper. A farm outcome requires dated lost area or reconciled margin with separate coverage. Count the union once per farm and period. Missing reports are unknown. GRDP analysis also requires appropriate regional value-added records, price basis, fiscal calendar and a defensible counterfactual. Neither simulated margins nor national GDP can fill these gaps.
