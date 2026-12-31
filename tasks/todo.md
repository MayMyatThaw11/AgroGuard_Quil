# Farm map delivery checklist

Spiral 1 stays open for rows that need people, real devices or fresh evidence, and the user has asked for Spirals 2 to 5 to begin. A tick means the card's own proof passed, not that its spiral is closed. [Verified work and remaining risks](spiral-1-decisions.md) · [Plan](plan.md) · [Review and replay instructions](review.md) · [Calculation cases](impact.md)

Use the [spiral sequence](spirals.md) to order the work. Filter [engineering tasks](engineering.csv), [systems work](systems.csv), [role checks](role-checks.csv) and [journey cases](journey-cases.csv) by parent. All begin open.

Start each card with a failing behavior test. S covers one or two files and M covers three to five including focused tests. Paths use F for `AgroGuard-Unified/apps/agroguard-web/src/features/farm-simulation`, C for F/components, Mapp for C/farmmap, B for `AgroGuard-Unified/backend/agriquill/agriquill`. Test files named as new are proposals. Each owner supplies the named proof to the full-stack integrator. Where owners share components, merge in the listed order. The owning scopes below exclude unrelated features.

**Verification key.** W runs the web typecheck, farm unit suite and production build. A runs the Python suite and Ruff. Cx runs the connected smoke script against an isolated preview plus the stated manual or browser case. N runs both provider suites. See [commands](review.md#reproduction). Use isolated accounts, synthetic orders and test devices. Important field claims remain unvalidated. Revert an isolated presentation change to the last verified view when a check fails. For writes, stop the writer and reconcile IDs. Never erase queued work, allocations or receipts on rollback.

## First gate · One farmer account, one farm

| Done | Card, owner, size and dependency | Owned work and boundary | Acceptance and proof |
|---|---|---|---|
| [x] | R1 · Verify account assignments · Backend · M · none | B/api/main.py, account assignment store, session contract and tests. Separate IT administration from crew, manager, buyer and demo identities. | A. Two growers resolve to distinct verified farms. Missing, public-only, ambiguous and revoked assignments grant no farm workspace. An IT administrator can link and unlink accounts with a recorded actor and reason. |
| [ ] | R2 · Enforce farm scope · Backend · M · R1 | Shared B/api/main.py checks, B/api/scenario.py, B/market_api.py and access matrix tests. Use the API inventory to classify each operation by resource owner. | A. Test list, direct ID, device, export, market, job and report paths with two growers, a buyer and an admin. No unrelated row or aggregate leaks. Public demo access never grants a real assignment. Fail closed on any unclassified private operation. |
| [x] | R3 · Open only the entitled app · Web · M · R2 | F/lib/session.ts, F/main.tsx, C/field/FieldApp.tsx, role-specific browser and session tests. Lazy-load the admin shell separately. | W/Cx. Check deep links, browser history, story, cached role, sign-out and reconnect. Farmer loads no full map or other farm index and cannot toggle to admin or buyer. Buyer opens procurement. Only IT opens country tools. |

- [ ] **Access checkpoint.** Keep the previous Dev walkthrough as a separate training fixture. Run actual restricted accounts in an isolated test store. Revoke one while offline, switch the device user and verify queued work stays private. Block rollout on any cross-farm access. A rollback must preserve server restrictions.

## Milestone 1 · Prevent lost records and false promises

| Done | Card, owner, size and dependency | Owned work and boundary | Acceptance and proof |
|---|---|---|---|
| [x] | 01 · Preserve the failing cases · QA · M · none | New field queue and market regression tests, connected smoke fixtures. No live writes. | W/A/Cx. Demonstrate A held while B queues, storage failure, and two 4,000 kg selections from 5,000 kg. Assert final identities, server totals and persisted state. Keep failures visible until the relevant fix. |
| [x] | 02 · Keep new observations during sync · Web · M · 01 | F/lib/useFieldQueue.ts, fieldQueue.ts, focused tests. Acknowledge exact item ID and version against the latest queue. | W/Cx. Delay A, add B, acknowledge A. B remains recoverable or sends once. Repeat for a changed decision and a reconnect. Never replay under another account. |
| [x] | 03 · Confirm durable field saves · Web · M · 02 | F/lib/fieldQueue.ts, useFieldQueue.ts, C/field/TubeReadingForm.tsx and tests. Preserve old queue reader. | W/Cx. Quota failure keeps photo and values visible. No saved message. Partial depth acceptance keeps rejected wind and reason after reopening. Retry only unresolved fields. |

### Offline acceptance checks

The following checks extend cards R3, 02 and 03. Use the [agreed outage profile](system-design.md#agreed-72-hour-outage). Keep evidence from simulated and physical devices distinct.

- [ ] **OFF-01 · Field app owner, R3.** Set up one authorized phone online. Disconnect, close the browser and reopen from the home screen. Prove the assigned farm and capture form load without fetching the global map.
- [ ] **OFF-02 · Field app owner, 03.** Each day for three days, save 30 entries and 10 photos per phone offline. Reopen after restart and reconcile 90 entries and 30 photo links. Repeat with files at the server limit. Record peak storage use and space remaining.
- [ ] **OFF-03 · QA, 03.** Fill local storage during capture. Keep the unsaved input, offer photo removal or retry, and verify the oldest pending record is intact.
- [ ] **OFF-04 · Access owner, R3.** Revoke the assignment during disconnection. On reconnect check permission before upload. A different user signing in cannot view or send the original queue.
- [ ] **OFF-05 · Device lead, 02.** Disconnect the gateway uplink with sampling active. Reconcile 288 expected reports per source. For each unsupported hardware path, document gaps and block the 72-hour reliability claim.
- [ ] **OFF-06 · API owner, 02.** Replay identical radio packets, a corrected reading and a manual reading sharing a timestamp. Retain separate evidence, flag conflicting values and avoid duplicate downstream effects.
- [ ] **OFF-07 · Data lead, 02.** Replay older observations after a fresh reading. Check original times, latest display, warning state and daily rollups. Repeating the replay leaves totals unchanged.
  - [ ] Reconnect at 08:00 and accept a 07:50 wind reading at 08:25. Verify the receipt counts toward recovery and the 35-minute-old observation stays out of current on-site wind guidance. Repeat with a cached report.
- [ ] **OFF-08 · Operations, 02–03.** Run the [regional recovery test](system-design.md#phone-reconnection-scenarios) after 72 hours offline.
  - [ ] Start 500 phones together with 45,000 manual entries, 15,000 photos and a separate backlog of 28,800 sensor reports. Keep new readings and orders flowing.
  - [ ] Stall a photo and send a newer entry from the same phone. Confirm the new entry can sync while the original photo remains pending and evidence requirements stay in force.
  - [ ] Restart a worker between receipts and drop a photo confirmation. Retry and reconcile all 73,800 record IDs and 15,000 photo links by farm. Reject duplicate effects and cross-farm links.
  - [ ] After 30 minutes of counted record sync time, match all 73,800 valid records to durable receipts by ID and revision. Flag even one missing item. A queued job alone cannot pass.
  - [ ] After 6 hours of counted photo sync time, match all 15,000 photos to verified files, correct links and phone confirmations. List any unresolved IDs. Retries never reset the clock.
  - [ ] Repeat with an empty cache. Save per-phone waits, queue age, bytes and separate record and photo completion times. Report full elapsed waits and [verified pauses](system-design.md#overlapping-outages) alongside each deadline result.
- [ ] **OFF-09 · Farmer reviewer, 03.** Cross hour 72 still disconnected. Explain what is saved, what is still pending and whether an order is confirmed. Verify nothing expires or deletes solely because the target duration passed.

- [ ] **Checkpoint A.** Integrator and farmer reviewer witness the three-day test. Require W and Cx results, phone evidence and a gateway replay record. A short accelerated fixture can check queue logic. Require an elapsed 72-hour trial before claiming three days on real hardware. Keep unsupervised capture on hold if unresolved.

| Done | Card, owner, size and dependency | Owned work and boundary | Acceptance and proof |
|---|---|---|---|
| [ ] | 04 · Match market actions to availability · Full stack · M · 01 | Mapp/FarmMapView.tsx, FarmerTopBar.tsx, TodayCard.tsx, FarmDetail.tsx and smoke test. Reuse the server flag. | W/Cx. Off, pending, unavailable and on states differ. Off makes zero gated calls, directions remain usable and Buyer explains why. On opens the sourcing panel directly. |
| [ ] | 05 · Require the correct seller · Full stack · M · 04, R3 | Mapp/MarketPanel.tsx, C/field/FieldApp.tsx, B/market_api.py and tests. Open from a verified lot. | A/W/Cx. No map-center fallback or cross-farm listings. Before harvest show readiness only. Offer sale or fallback channels once a lot is released. Revocation stops a pending submission. |
| [ ] | 06 · Reserve without overselling · Backend · M · 01, 05 | B/market.py, store.py, season_match.py, additive reservation schema and tests. Keep legacy commitments separately reconcilable. | A. Two competing 4,000 kg claims on 5,000 kg cannot exceed 5,000 selected. Exercise parallel buyers, repeated requests, expired holds, product mismatch and seasonal commitments. Reject conflicts or request explicit partial consent. |

- [ ] **Checkpoint B.** Integrator checks schema restore and old-reader compatibility on a copy. Compare per-lot and per-order balances before and after retries. Reconcile old orders manually if ambiguous. No new commitments on failure.

## Milestone 2 · Start and resume

| Done | Card, owner, size and dependency | Owned work and boundary | Acceptance and proof |
|---|---|---|---|
| [x] | 07 · Explain the wait · Web · M · 01 | Web farmsim/index.html, F/main.tsx, lib/sessionGate.ts, lib/api.ts and test. Preserve access checks. | W/Cx. With a held session request show translated progress, no farm data, and bounded retry. A 401 reaches login. A 503 reaches retry. A late result cannot replace a newer session. |
| [ ] | 08 · Delay expensive views · Web · M · 07 | F/main.tsx, App.tsx, C/SignIn.tsx, CSS entry and build check. Preserve the renderer. | W/Cx. Measure the built entry graph, first useful form and first working task on the review profiles. Meet the proposed budgets or document a measured exception. Failed map chunks leave field list and sign-out available. |
| [ ] | 09 · Keep the farm consistent · Web · M · 04, 08, R3 | C/GlobalTopBar.tsx, ScenarioDesk.tsx, F/App.tsx, Mapp/useOwnFarms.ts and smoke. Restrict independent presets to training. | W/Cx. No false empty state during a slow contract list. Header, case, parcel and export target agree. A farmer returns from an order to the assigned farm. |
| [ ] | 10 · Recover interrupted comparisons · Web · M · 03, 09 | C/Hybrid.tsx, ScenarioDesk.tsx, F/lib/scenario.ts and tests. No shared drafts across users. | W/Cx. Save 4.1, reload, reauthorize and offer restore to the same parcel and revision. A changed contract requires review. Explicit discard and sign-out remove access to local private drafts. |

- [ ] **Checkpoint C.** Repeat phone, tablet, desktop, keyboard, reduced motion, large text, Burmese and slow/offline checks. Review first-use recordings with role representatives. Revert preload changes alone if time to first action worsens.

| Done | Card, owner, size and dependency | Owned work and boundary | Acceptance and proof |
|---|---|---|---|
| [ ] | F1 · Give one useful next action · Farmer experience · M · 03, 09 | C/field/FieldApp.tsx, TubeReadingForm.tsx, F/lib/i18n/my.ts, en.ts and tests. Use reviewed phrases and existing field facts. | W/Cx. Test stale water, missing rain, leaf symptoms and machine timing. Explain action, local plot, timestamp and uncertainty. No diagnosis, unsafe instruction or inferred booking. |
| [ ] | F2 · Follow up on a blocked task · Farm lead · M · F1 | C/field/FieldApp.tsx, field queue, existing task history and tests. Preserve the reason and owner. | A/W/Cx. “No fuel” stays open after reconnection. A repeated sync creates one request. Mark complete only with evidence. A second farm cannot read it. |

- [ ] **Language checkpoint.** Require review of each phrase, action and unit by local speakers and an agronomist. Apply the [measurement criteria](impact.md#5--measurement-criteria) to controlled examples. Keep unreviewed variants disabled and fall back to approved neutral wording on misunderstanding.

## Milestone 3 · From harvest to settlement

| Done | Card, owner, size and dependency | Owned work and boundary | Acceptance and proof |
|---|---|---|---|
| [ ] | 11 · Release verified saleable stock · Farm data · M · 06, 09 | B/lots.py, harvests.py, Mapp/RecordsSection.tsx, HarvestRecords.tsx and tests. Extend allocation records. | A/W. Split and combine harvests with measured moisture and documented losses. No double counting across lots. Switching parcel clears stale plan linkage. Unknown quantities cannot become verified stock. |
| [ ] | 12 · Check the buyer’s specification · Procurement · M · 11 | B/market.py, market_signals.py, Mapp/BuyerBoard.tsx, MarketPanel.tsx and contract test. | A/W/Cx. Distinguish paddy from milled rice. Require agreed grade, tolerance, evidence and window. A leaf alert creates an inspection need only. Missing or rejected evidence cannot silently qualify a lot. |
| [ ] | 13 · Show buyer cost risk · Backend and web · M · 12 | B/supply.py, haul.py, Mapp/SupplySearch.tsx and tests. Preserve the old response during transition. | A/W. At a 1,035 ceiling, 1,035–1,056 shows possible overrun. Separate missing, reference, estimated and quoted. Test capacity, partial acceptance, zero accepted kg and a stale quote. |

- [ ] **Checkpoint D.** Procurement and operator reconcile a multi-farm order, incompatible grade, disappeared supplier and partial fulfillment. Check authorization, geographic privacy and identical kg totals on both sides.

| Done | Card, owner, size and dependency | Owned work and boundary | Acceptance and proof |
|---|---|---|---|
| [ ] | 14 · Offer the farmer a fallback · Web and farm lead · M · 11–13 | Mapp/MarketPanel.tsx, RoutePanel.tsx, new comparison helper and tests. No automatic publication or sale. | W/Cx. Reproduce the three net amounts in the impact sheet. Handle no matches, missing freight, a cancelled pickup and condition expiry. Explain loss reduction and record consent before widening the search. |
| [ ] | 15 · Reconcile delivery · Logistics · M · 06, 12–14 | B/haul.py, market_api.py, Mapp/CandidateTransport.tsx, HaulShare.tsx and tests. Keep demo transport explicit. | A/W/Cx. A 5,000 kg receipt with 250 rejected shows 4,750 accepted and a reason. Duplicate receipt changes nothing. Disputed goods remain unavailable until disposition. |
| [ ] | 16 · Confirm settlement · Finance workflow · M · 15 | B/season_match.py, market_api.py, Mapp/MarketPanel.tsx, BuyerBoard.tsx and tests. No external fund transfer. | A/W/Cx. Apply partial receipts, credit, correction and duplicate reference. Both parties see the same outstanding amount. A paid marker alone cannot verify funds. |

- [ ] **Checkpoint E.** Farmer and buyer independently explain net proceeds, delivered cost and balance. The integrator reconciles one cancelled, pooled, partially rejected order through settlement. Freeze new writes on mismatch.

## Milestone 4 · Improve technique and evidence

| Done | Card, owner, size and dependency | Owned work and boundary | Acceptance and proof |
|---|---|---|---|
| [ ] | 17 · Trust the field location · Map team · M · 09 | C/GoogleEarthImportModal.tsx, onboard/OnboardFarmDialog.tsx, Mapp/TraceDetail.tsx, B/api/main.py and tests. | A/W/Cx. Generated, mapped and reviewed boundaries differ visibly. A broken reading row gives an import receipt. Retry creates no duplicate farm, parcel or device. |
| [ ] | 18 · Protect a daily water decision · Agronomy · M · 03, 17 | C/ops/FarmOpsView.tsx, F/lib/agronomist.ts, C/FieldMonitoring.tsx, WaterReplay.tsx and tests. Leave hard gates intact. | W/A/N. Test missing depth, stale sensor, flowering restriction and aquatic-animal constraints. Unknown never reads as zero. Rehearsal cannot dispatch or populate a measured outcome. |
| [ ] | 19 · Compare techniques honestly · Agronomy · M · 10, 18 | C/Hybrid.tsx, B/comparison.py, F/lib/farmmap/flowSummary.ts, Mapp/FlowView.tsx and tests. | A/W. Match 3.6 t and 40 kg. Missing costs keep margin unknown. Reorder unequal parcels with incomplete nitrogen, verify stable weighted values or explicit gaps. |

- [ ] **Checkpoint F.** An agronomy reviewer checks units, crop stage, water source, mixed-species assumptions and missingness. No model promotion or operational advice from a simulated accuracy score.

| Done | Card, owner, size and dependency | Owned work and boundary | Acceptance and proof |
|---|---|---|---|
| [ ] | 20 · Separate rehearsal from action · Simulation team · M · 18 | C/twin/TwinWorkspace.tsx, FleetReplay.tsx, F/App.tsx, C/CommandPalette.tsx and tests. | W/Cx. Fixture API, simulated transfer, lost sensor, unavailable imagery and real readings retain distinct provenance. Profile refresh names the actual data fetched. No device write. |
| [ ] | 21 · Verify regional comparisons · Data lead · M · 19 | B/api/benchmarks.py, C/RegionalRecords.tsx, research/myanmar/export_benchmarks.py and source tests. Rebuild via the exporter only. | A/W. Recount 2,678 prior matches and 71 gaps on the same release. Missing release blocks transfer only. Require as-of splits and reproducible shadow evidence before replacing the baseline. |
| [ ] | 22 · Export the right evidence · Records lead · M · 11, 20 | B/evidence_pack.py, Mapp/RecordsSection.tsx, C/GitLedger.tsx, LotEvidence.tsx and tests. | A/W/Cx. Two seasons, two parcels, page-two alert, voided record and failed page. Scope and incomplete coverage match in UI, CSV and HTML. Example history cannot pass as a verified shipment. |

- [ ] **Checkpoint G.** Compare API, UI and exports on the same evidence set. Reviewer checks missing providers, sample claims, file privacy, authorization and provenance. Withdraw incompatible export paths until corrected.

## Milestone 5 · Operate and validate

### Dashboard acceptance checks

Run these checks during [regional recovery](system-design.md#report-timing) and in ordinary operation. Save the committed revision, role, expected result, visible time and any missed deadline. Use separate accounts and synthetic data.

- [ ] **DASH-01 · Field app, R3 and 02.** Keep the farmer's field open while a second authorized source updates it. Require a visible change within 15 seconds. Switch accounts mid-request. Confirm the prior farm stays hidden.
- [ ] **DASH-02 · Procurement, 06 and 11.** Publish, reduce and withdraw an eligible lot. Verify each buyer view within 60 seconds. Submit an order against the earlier quantity during that interval and prove the current balance wins.
- [ ] **DASH-03 · Operations, 23.** Within 60 seconds show a recorded sync rejection on the IT screen. Keep silent phones distinct from confirmed empty queues. Verify the incident link reaches only the affected farm.
- [ ] **DASH-04 · Reporting, N1–N3.** Commit a late harvest correction just after a report cutoff. Require revised national totals within 3,600 seconds. Reconcile coverage and earlier periods. Keep the official GDP release, prior forecast and unrelated crops unchanged.
- [ ] **DASH-05 · Integration, DASH-01–04 and OFF-08.** Repeat with 500 reconnecting phones, a dropped update notice, a slow stale response and Redis unavailable. Check the visible revision, record every late item and verify both recovery deadlines independently.

### Database recovery checks

Use an isolated copy with synthetic records. [Time the full recovery](system-design.md#server-failure) from host loss through verified service. Keep evidence for each failed run.

- [ ] **DB-01 · Operations, 23.** Lose the primary immediately after confirming a reservation. Verify the alert reaches a backup operator when the first does not respond. Log elapsed time before acknowledgement.
- [ ] **DB-02 · Database owner, DB-01.** Block the former primary from writing, activate one replacement and verify a second durable copy before confirming new writes. Reconnect the old host. Show that at most one writer and one scheduler were active at any time.
- [ ] **DB-03 · API and procurement, DB-02 and 06.** Reconcile receipts, farm permissions, photo references, ledger entries, orders and payment references. Replay the reservation and one interrupted job. Confirm one deduction and one job effect.
- [ ] **DB-04 · Integration, DB-03 and OFF-08.** Reconnect 500 phones during host failure. Record unavailability for each upload path, receipt times, visible dashboard delays and end-to-end waits. Require verified online service within 3,600 seconds. Never reopen unsafe writes to meet the deadline.
  - [ ] Verify a one-hour outage on both paths at 08:00 yields 09:30 record and 15:00 photo deadlines. Show the full wait and excluded interval on the IT report.
  - [ ] Disable only photo uploads from 08:10 to 08:30. Keep the 08:30 record deadline and require verified photos by 14:20. Preserve the original photo links during retries.
  - [ ] Merge duplicate and overlapping incident reports. Exclude no time for unaffected farms, an isolated phone failure, a slow queue or an incident starting after the deadline.
  - [ ] Test a failed upload while the health endpoint responds OK. Require evidence for each pause and verify the database and dashboard clocks keep running.
- [ ] **DB-05 · Operations, DB-03.** Restore independent backups in isolation. Compare the recovered database, audit history and photo files to the expected set. Report the last recoverable transaction, missing IDs and elapsed restore time separately from the standby drill.

### Integration requirement

Repeat the incident, dashboard and recovery checks in card 24. Preserve failing traces alongside the corrected run.

### Operations and country reporting

| Done | Card, owner, size and dependency | Owned work and boundary | Acceptance and proof |
|---|---|---|---|
| [ ] | 23 · Give IT a recovery view · Operations · M · 07, 16, 22 | B/api/main.py, existing job status source, C/StatusBar.tsx, operator panel and tests. Use existing request IDs. | A/W/Cx. From healthy API plus unavailable market, stale feed or rejected sync, identify affected scope and recover safely. Mask personal data. Demonstrate duplicate-free retry and rollback. |
| [ ] | N1 · Trace all enrolled farms · Admin team · M · R3, 23 | B/api/main.py, reporting query, admin directory, report detail and tests. Reuse user, farm and parcel IDs. | A/W/Cx. IT drills from country to a user and report. Count a farm with three users once. Show unresolved geography separately. Check export scope and access logs. |
| [ ] | N2 · Forecast harvest capacity · Data lead · M · N1, 21 | Existing harvest and season sources, forecast aggregation, admin report and tests. No live model promotion. | A/W. Compare vintage against actuals. Reproduce the 55 t outlook, 15 t capacity gap and 51 t revision. A missing feed lowers coverage without implying crop failure. |

- [ ] **Country checkpoint.** Independently reconcile national totals to unique parcels, regions and the unassigned group. Verify that restricted accounts cannot obtain the admin report or its exports.

| Done | Card, owner, size and dependency | Owned work and boundary | Acceptance and proof |
|---|---|---|---|
| [ ] | N3 · Compare official GDP and farm results · Economic data lead · M · N1 | Versioned official-series importer, calculation helper, country report and tests. Keep publication vintages and sector definitions. | A/W. Reproduce [18 million MMK for two farms](impact.md#national-accounts-and-forecasting). A third incomplete return, a duplicate resale or mismatched periods cannot inflate the result. Keep unsupported national projections unavailable. |
| [ ] | N4 · Investigate linked field incidents · IT operations · M · N2, F2 | Admin case view, existing jobs, field task references and tests. Reuse linked IDs. | A/W/Cx. Distinguish shared sensor failure from confirmed low water. Assign one accountable reviewer. Send each affected farmer only their own follow-up. Verify resolution on the case timeline. |
| [ ] | N5 · Rehearse a safe rollout · Release owner · M · N4, 23 | Release manifest, current deployment workflow, health report and rollback test. No additional platform. | A/W/Cx. A faulty language pack pauses expansion. Restore the prior version with an offline device and unsent readings. Reconnect without lost or duplicated records. Verify rollback in the admin audit history. |

- [ ] **Operations checkpoint.** A second reviewer traces one incident, checks the economics labels and repeats the rollback. Keep manual release controls until the rehearsal passes.

| Done | Card, owner, size and dependency | Owned work and boundary | Acceptance and proof |
|---|---|---|---|
| [ ] | 24 · Verify the integrated system · Integration owner · M · 01–23, R1–R3, F1–F2, N1–N5 | Closed rehearsal using named test accounts, a synthetic harvest, queued readings and interrupted services. | All suites and three linked journeys. Compare permissions, receipts, quantities, timing and version history before and after recovery. Reproduce from a clean test store. |

- [ ] **Completion review.** Apply the [closure rules](spirals.md). Reopen the owning spiral for any failed requirement, missing evidence or unresolved defect. Keep external actions disabled.
