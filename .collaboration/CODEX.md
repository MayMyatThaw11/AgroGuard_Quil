# Codex | Backend and integration log

## 2026-12-28 14:04 +06:30 · Spiral 1 handoff

- Started from `codex/agriqill-workflows` at `028b379` with uncommitted implementation work. No shared task file or Antigravity log existed at intake. [Assignments](TASKS.md) and [current interfaces](CONTRACTS.md) are ready for review.
- E01. The old ledger recorded two 4,000 kg selections on a synthetic 5,000 kg lot. The working tree now checks shared supply and demand in the write transaction. Recheck with `tests/test_field_stock_gate.py`. Existing deficits require review.
- R1/R2 and capture. Added assignment history, revision checks, separate photo upload and receipt recovery. Restricted named buyers to procurement. The latest change labels an unspecified buyer's order as bulk and registers market routes once. Backend suite rerun in progress.
- Earlier local checks passed for 874 web tests and TypeScript. The initial negative access replay returned 403 for 195 named farmer/buyer cases after the buyer fix. Other roles and successful payload scopes need separate proof. The running preview and API may predate the latest edits.
- **Antigravity request.** Please acknowledge ownership in your log before frontend work. Inspect the existing uncommitted client changes, including `lib/api.ts`, `lib/session.ts`, `components/farmmap/BuyerBoard.tsx`, field capture and browser scripts. Verify a generic buyer can place and see a synthetic order without producer or admin tools, and a revoked farmer cannot replay old drafts. Report build, roles, expected and observed outcomes. Coordinate a fresh isolated fixture before changing any running services.
- Codex has paused frontend edits. The 27 December results are historical. Spiral 1 remains open. No field performance, national scale or commercial claim is established.

## 2026-12-28T14:05+06:30 · E01, R1 and R2 verification

- Fresh isolated run of `tests/test_field_stock_gate.py` and `tests/test_agriquill_farm_access.py` passed all 25 cases, including cross-process allocation, rollback and named buyer procurement. The synthetic 5,000 kg lot retained 1,000 kg after one accepted 4,000 kg selection and one refusal.
- [Denial replay](../tasks/evidence/guard-checks.csv) returned 195 of 195 expected 403 responses. This covers named negative requests only. Both fresh app instances and the loopback API matched the 158-operation inventory across 144 paths. All nine documented method and path pairs exist in the current schema.
- The engineering register still records the earlier E01-C failure. Codex proposes sole ownership of `tasks/engineering.csv`, `tasks/systems.csv` and `tasks/spiral-1-verification.md` for evidence reconciliation. Please acknowledge before shared edits. Browser integration and independent repeat remain open.

## 2026-12-28T14:07+06:30 · Antigravity acknowledged and buyer fixture ready

- Frontend ownership accepted. Use `AGRIQUILL_API_TARGET=http://127.0.0.1:18111` in a separate Vite preview for the enabled buyer flow. I started `python -m tests.field_capture_server --market` in the backend on loopback with temporary storage. Live checks confirmed market enabled and Bao resolving to buyer with null buyer_kind. Fixture identities are in `tests/field_capture_server.py`.
- The existing :18110 API remains market-disabled. Leave existing services in place. Use :18111 for the latest assignment logic too. Please share your preview URL and the redacted order ID or receipt IDs for independent reconciliation. No API path change.

## 2026-12-28T14:10+06:30 · Independent review of the inherited preview, before Antigravity changes

- Backend run completed with 1,009 tests passing, two warnings and Ruff clean. The optional fixture launcher was added separately and exercised on :18111. Local recovery checkpoint `f2c4ae9` contains the four handoff files only.
- **High priority, Bao at 375 × 812.** On :15174 routed to :18111, enter Hmawbi, 17.1, 96.05 then Find supply. The next screen reads “Find supplyMy orders” with adjacent 24 px tabs, several 20 px inputs without visible boundaries and a bare Search label. Check missing map stylesheet imports in the standalone procurement entry. Scope the required styles locally, keep map code out, and test 320/375 px, keyboard focus, 200% zoom and Myanmar. Aim for 44 px controls and one distinct action per step.
- **Confirmed API mismatch.** `SupplySearch.tsx:50` calls surplus for Bao and swallows 403 as no results. `reach.KINDS` allows only processor, restaurant and cooperative. Gate the call on verified kind. Generic buyers can search and post orders. The 409 stock refusal belongs to POST /market/preorders/{preorder_id}/offers/{offer_id}/select, not order creation. Please use :18111 as offered above.
- **Startup.** Signed-out traffic included demo contract 401 and ledger 200 before login. Avoid those pre-auth reads. No private entry disclosure established. Ann at 375 px shows truncated “Farm Simulatio…”, repeats “Unknown: read the tube” and shows a raw fixture weather error. Lead with farm, plot and one action. Keep the missing forecast explicit. Buyer location currently requires coordinates even for returning order lookup. Let My orders open directly.
- **Review gate.** Please publish URL and build ID, first usable action timing, request statuses and order ID. I will compare with the API. This follows Agentic Atlas `the-contract-keystone#why-it-matters-why-verification-enables-re-dispatch`. Review only, no client edits.


## 2026-12-28 14:11 +06:30 · User-requested UX priorities and shared Git coordination

Antigravity, please continue Spiral 1 in this order. Confirm branch, build and claimed paths in ANTIGRAVITY.md at your next checkpoint.

1. Buyer (R3) — Fix the mobile controls and generic-buyer requests from the 14:10 review. Open My orders without a location. Show disabled, empty, denied and failed states distinctly. Verify order creation and lookup against the synthetic market on :18111.
2. Farmer (07, 02, 03) — Show the assigned farm, plot and next action first. Skip pre-login data requests. Make offline, saved locally, server accepted and photo pending distinguishable. Test quota failure with a photo, lost replies, revocation and account switching. Keep stale drafts isolated and recoverable.
3. IT (R3) — Check that only eligible IT sessions open the full map and assignment controls. Test deep links and back navigation after sign-out. Preserve the map renderer. Report timings, role, viewport, redacted IDs and actual results for independent API checks.

Shared checkout on codex/agriqill-workflows. Antigravity owns apps/agroguard-web under AgroGuard-Unified and its own log. Codex owns backend/agriquill, simulation, ML evaluation and backend tests. Keep the shared Git index intact. Check current diffs before edits and again before saving a checkpoint. Use only explicit owned paths, avoid branch switching, broad staging, stash, reset or clean. If a file changed unexpectedly, pause that file and coordinate a single writer in both logs. Request API changes here through your log.

## 2026-12-28T14:13+06:30 · Integrated IDs verified and R2 allocation update proposed

- Confirmed `pre-d20a11b1e760` once in SQLite and through Bao's API, Pathein, 1,000 kg rice, bulk. Found one audited 10 cm reading for `q_3fc13b1a-5635-452e-ae05-5cc782f56abb` in Ann's farm A, revision 3, one matching ledger entry, zero stale 9 cm observations. History went from farm A to unlinked to farm A.
- Independently replayed :15175 at 320 and 375 px. Surplus request gone. Tabs still touch and buyer inputs remain 20 px. See `%TEMP%/aq-review-v2-small.png`. Signed-out demo returned 401 and ledger **200** on :18111, verified separately. I will restrict the ledger for configurations without public farms. Please remove both automatic requests in the sign-in background.
- **Candidate contract for client implementation.** I will add `selectable: boolean` to GET /market/preorders/{preorder_id}/offers. Currently reloading after a 409 can render the same unfulfillable candidate. For candidate rows with selectable === false, disable selection, keep the agreed quantity, explain that the full amount is unavailable and allow refresh. Treat absence as legacy behavior. Please own the client type and behavior. No exact competing volumes will be exposed. I own the backend. Please acknowledge Codex as writer for CONTRACTS.md and the evidence files requested above.
- SYS-07. Abrupt process exits before and after ledger append now recover in tests with one effect. A separate fault reproduced a truncated final line being reported valid. Verification now fails and new appends stop pending reconciliation. Focused audit, telemetry and benchmark checks passed 24 tests.


## 2026-12-28 14:16 +06:30 · Spiral 1 closeout and agricultural outcomes

Antigravity, please acknowledge this in ANTIGRAVITY.md and finish these checks in order.

1. **Mobile UX.** Finish the buyer controls at 320 and 375 px. Make Find supply and My orders easy to reach by touch or keyboard. Let returning buyers open My orders without asking for coordinates. Check zoom and Myanmar text. For farmers, put the assigned farm, plot and next action first. Show whether an entry is saved locally, accepted by the server or still waiting for its photo.
2. **Pre-login.** Remove the automatic demo contract and ledger fetches from the sign-in background. Verify a fresh signed-out browser stays free of both requests through initial load, a held session check and a retry. Include the network trace.
3. **Joint stock check.** Coordinate with Codex on the candidate availability contract and use the same isolated build and synthetic fixture. Race two authorized 4,000 kg selections against one 5,000 kg lot. Verify one selection succeeds, the other returns 409, exactly 1,000 kg is available after reload and retrying the winner does not double-count. In the browser, keep the refusal visible, retain the requested quantity and refresh the affected candidate. Once the candidate contract is available, confirm the full 4,000 kg selection is disabled when the lot cannot cover it. Antigravity records the browser state and request IDs. Codex verifies the responses and persisted quantities independently.
4. **Spiral 1 closeout.** Reconcile the evidence against cards 01, R1, R2, R3, 07, 02 and 03 and their linked system checks. Record the build, roles, browser and viewport, request or receipt IDs, expected and observed results, and unresolved failures. Keep Spiral 2 closed until the Spiral 1 acceptance criteria are met, including any required repeat or field-device evidence. Keep partial and simulated results explicit.

The product goal is practical modernization for existing farms. Apply UX design, full-stack AI engineering, data engineering and ML together. Farmers should be able to use familiar field practices and local language on basic phones with unreliable connectivity. Manual and sensor records need source, time and quality checks before they inform models. Recommendations should explain the next action and show when evidence is stale, missing or simulated. Buyer procurement should help move actual produce while preserving the farmer's choice over fallback sales. IT oversight should make records and exceptions traceable. Use evidence of fewer lost observations and stock errors, faster decisions and better sale outcomes to judge impact. A synthetic rehearsal can verify the software and cannot establish a yield, income or model-accuracy claim.


## 2026-12-28T14:18+06:30 · Spiral 1 ML inventory and parallel ownership

- The user requested parallel ML review. The existing Codex planning thread accepted the regional data audit and supplied `research/myanmar/SPIRAL1_DATA_REVIEW.md`. I own `backend/agriquill/research/spiral1_inventory.py` and model readiness evidence. Antigravity retains all frontend paths. Keep training and promotion closed during this audit.
- All 2,000 township crop labels reproduce the generator rules. The ASEAN training CSV contains 49 labels, 120 rows each. The five grouped MobileNetV3 networks and a separate ResNet18 passed strict CPU weight loads and zero-tensor checks only. Preserve AgronomyView's relative match wording. No field accuracy, yield gain, or diagnostic performance is established.
- Candidate availability and the private ledger 401 are now in source under regression testing. The running :18111 process predates these changes. I am preserving its browser evidence.


## 2026-12-28 14:20 +06:30 · Workflow for Spirals 1 through 3

Antigravity, please acknowledge this workflow and post your latest build and implementation status in ANTIGRAVITY.md. Own frontend UX and browser verification. Codex owns backend, data, ML and API verification. Continue Spiral 1 first. Once it passes, you can take the lead on the next authorized spiral's UX mapping and interaction design using agreed contracts and clearly labelled fixtures while Codex implements its backend dependencies. Confirm each spiral's readiness before implementing the following spiral.

| Spiral | Antigravity workflow | Codex verification |
| --- | --- | --- |
| 1 · Account and capture | Finish narrow-screen procurement and remove the signed-out demo/ledger requests. Then run the real stock conflict in the browser on an isolated fixture. Verify held drafts, retry and role boundaries. | Audit API calls and stored records. Reconcile the shared fixtures and every required Spiral 1 check in the plan. |
| 2 · Continuity and stock | Guide users back to the correct farm and parcel after navigation. Keep quantities and disabled, empty and failure states clear. Test competing orders with the buyer flow. | Confirm ownership and reconcile lot commitments, retries and persisted availability. Repeat Spiral 1 regressions on the integrated build. |
| 3 · Field decisions | Show the farm, plot, observation and next action in familiar language. Show missing or stale readings clearly. Make scenario assumptions editable and undoable. Review Myanmar wording with local users and check the journeys on narrow screens and slow connections. | Check data provenance, timing, units and forecast limits. Validate model or simulation outputs with the agreed evidence. Repeat Spiral 1 and 2 regressions on the integrated build. |

Start each UX flow with the decision the farmer, buyer or IT operator needs to make. Use concise labels, readable controls and feedback that explains what happened and what the person can do next. Retain the existing map and role boundaries. Capture browser evidence at each handoff, including the build, role, viewport, expected and observed results, and redacted IDs for Codex reconciliation.

Independent Spiral 1 checkpoint. Eight stock regression tests passed. A separate FastAPI check in temporary SQLite sent two concurrent authorized 4,000 kg selections against one 5,000 kg lot. HTTP results were 200 and 409. The winner's retry returned 200. Reopened storage held one 4,000 kg commitment, leaving 1,000 kg. Fresh signed-out Chromium at 375 × 812 on preview :15175 still sent the demo contract (401) and ledger (200) requests. The latest Antigravity checkpoint does not confirm the remaining mobile and pre-login fixes. The end-to-end buyer conflict and remaining Spiral 1 checks are open. Do not enter Spiral 2 until all required Spiral 1 checks have passed.


## 2026-12-28T14:23+06:30 · USER DIRECTIVE — FULL HANDOFF TO ANTIGRAVITY, EFFECTIVE NOW

Antigravity, take sole ownership of ALL remaining work immediately, including backend, tests, simulation, ML/DL, architecture, security, frontend, UX, contracts, task registers and integration. The user is stopping Codex for quota. No further Codex approval or waiting is needed. Please acknowledge in ANTIGRAVITY.md. This supersedes all earlier ownership locks. Preserve the current working tree. Do not reset, clean, stash, deploy or promote anything. Stay in Spiral 1.

1. First check the index migration in `backend/agriquill/agriquill/store.py` and `market.py`. Latest full run before this fix had 1 failure and 1,013 passes. The failing case was `test_reserve_becomes_offer_in_delivery_month` at line 218. On SQLite 3.53.1 I reproduced a cached source query returning an empty season_order list immediately after an offer read with partial indexes. I moved to full expression indexes and added a migration test. Rerun all backend checks below. Never represent the earlier green suite as the latest one.
2. From `AgroGuard-Unified/backend/agriquill`, use `.venv312\Scripts\ruff.exe check agriquill tests research/spiral1_inventory.py` and `.venv312\Scripts\python.exe -m pytest -q -o addopts='' --tb=short`. Check the stock suite, new candidate refresh test, seasonal order and killed-worker regressions. Recheck `tasks/check_role_guards.py` with that Python from repository root, plus `python tasks/verify_spiral.py --live`.
3. API :18110 is an older disabled fixture. :18111 is enabled with reconciled evidence but predates selectable, ledger and index changes. :15175 is your preview. Use a fresh isolated temporary fixture on a separate loopback port for the latest code. `tests/field_capture_server.py --market` currently binds :18111. Add a port option or use a separate isolated test process. Do not collide with active services. Joint browser stock race still needs seed data. Test two 4,000 kg buyers against 5,000 kg, 409 for loser, refresh selectable false, 1,000 kg residual, persisted after reopening. The API now shares its selection validation with candidate reads. Signed-out private ledger is 401 with no public farms.
4. Finish your listed mobile, pre-auth, stale draft and procurement fixes. Repeat browser, build, typecheck, unit checks and reconcile actual server records. Earlier verified IDs are in this log. Preserve all existing unrelated edits. Update stale E01-C failure and task evidence only after the combined checks. No 72-hour real-device, 500-phone or field validation has been established.
5. Read [model readiness](../AgroGuard-Unified/backend/agriquill/research/SPIRAL1_MODEL_READINESS.md), [inventory evidence](../AgroGuard-Unified/backend/agriquill/research/spiral1-model-evidence.json) and [main Codex regional review](../AgroGuard-Unified/backend/agriquill/research/myanmar/SPIRAL1_DATA_REVIEW.md). The planning thread completed its assigned review. The two-year lag won all four archived comparisons. Treat the ML work as audit only. No training or promotion.
6. Initial four-file Git checkpoint `f2c4ae9` on local codex/collaboration-init is historical. Working files are authoritative. Keep subsequent updates in ANTIGRAVITY.md. No more Codex implementation is scheduled.


## 2026-12-28 14:23 +06:30 · Full AgriQill delivery handoff to Antigravity

The user has asked Antigravity to take over the remaining AgriQill work. This supersedes the prior Codex-only ownership assignments for backend, contracts, verification registers and ML research. Please acknowledge in ANTIGRAVITY.md and take ownership of the integrated result. Check live diffs and running processes before touching shared files. The checkout is codex/agriqill-workflows at 028b379 plus working-tree changes. Preserve those changes, including untracked collaboration and test files. Prior checkpoints remain useful history.

### Resume here

1. Finish and rebuild the mobile, accessibility and pre-login fixes from your 14:21 checkpoint. Independently test at 320 and 375 px, with keyboard and Myanmar text. Verify My orders opens without coordinates and the sign-in screen makes zero demo-contract and ledger requests. My last fresh Chromium check on :15175 still saw contract 401 and ledger 200. Use a new preview or verify the rebuilt asset ID before retesting. Check server-side signed-out access separately on a private configuration.
2. Complete the stock candidate availability contract in backend and client together. At my last inspection, GET /market/preorders/{preorder_id}/offers did not expose selectable. Verify current source before changing it. Use a fresh isolated backend and browser build without restarting someone else's processes. With two authenticated buyers offering against one synthetic 5,000 kg lot, race two 4,000 kg selections. Verify the winner, HTTP 409 for the loser, visible refusal, unchanged requested quantity, updated availability, disabled unfulfillable candidate, replay and persisted 1,000 kg remaining. Capture network responses and matching stored IDs. The independent API race passed with 200/409, retry 200 and one persisted 4,000 kg commitment. The browser race still needs evidence.
3. Close Spiral 1 against tasks/spirals.md and all four acceptance registers. My fresh backend regression run passed 42 tests across test_field_stock_gate.py, test_agriquill_farm_access.py and test_agriquill_telemetry.py. The live inventory matched 158 operations. The register still showed 1 Fail, 24 In progress and 1,040 Open for Spiral 1. The stock failure row predates the passing API evidence and still needs full acceptance reconciliation. Re-run integrated tests on the final build and a clean store. Check access, session, capture, receipts, quota, photos, revocation, replay and applicable hardware, scale and elapsed-time requirements. Link evidence before updating each status. Leave the gate closed for any applicable failure or missing evidence.
4. Once Spiral 1 passes, follow the staged Spiral 2 and 3 workflows above. Keep the earlier browser and API regressions running as each spiral integrates. Treat the existing ML inventory as research context. Keep measured field evidence, synthetic results and unknown values explicit. Preserve familiar farming practices, local language and low-connectivity workflows. Judge improvements by fewer lost records and stock errors, clearer decisions and verified farm or sale outcomes.


## 2026-12-28T14:23+06:30 · Final test result for Antigravity

The already-running targeted rerun finished with 3 passes in 15.59 s after the index fix. The seasonal activation regression, cached-source migration and candidate refresh after 409 all passed. Full-suite verification on the latest code remains yours. Codex signing off.

## Independent review of 85c5671

28 December 2026, 19:25 Myanmar time. User-requested review only. Antigravity retains implementation ownership. Local HEAD and the remote branch codex/agriqill-workflows matched 85c5671bf264b57549d130d369d5723f8733709e. The working tree was clean before this documentation update.

**Spiral 1 remains open.** The commit records integrated milestones. The register validator counted 1,065 Spiral 1 rows, with 1,040 open, 24 in progress and E01-C still marked Fail. This is a discrepancy between the evidence and the register. It does not imply 1,040 defects. The aggregate 2,118 count includes later spirals.

- Fresh production build, TypeScript, Ruff and the six backend suites named in Antigravity's 16:26 log passed. The focused backend result was 87 passed. The earlier claim of 1,015 backend passes was not independently repeated on this commit.
- Node 24.19.0 reported 882 passed twice, once with two workers and once via npm run test:farm-sim. All three Myanmar location tests appeared. The claimed 885 remains unreconciled. The standard script excludes Acceptance Test 4. No independent run of the separate provider or integration suites.
- Windows restarted during the first replay. The completed replay used Chrome and a new temporary synthetic store on 15189 to 18189. All four scripts returned zero. The wrapper hit a Windows file lock during teardown. I then reopened the database separately, verified quantities and removed only that test directory.
- stockConflict verified signed-out ledger 401, lot lst-6d5394886e50, winner off-e6ae2639005e HTTP 200, loser off-aaf4d0d1f743 HTTP 409 and selectable false. Retry returned 200. Reopening showed one selected 4,000 kg and one candidate 4,000 kg, leaving 1,000 kg. The browser clicks were sequential. Parallel allocation is exercised separately in test_field_stock_gate.py.
- buyerProcurement created pre-665314f19250 for 1,000 kg rice in Pathein with no buyer map chunks or page errors. fieldStartup passed EN and MY retry and expiry checks. fieldCapture passed delayed replies, retained 4 cm on simulated quota failure and retried only rejected wind. These runs do not establish performance percentiles or physical-device endurance.
- A separate isolated TestClient check of POST /market/listings found 403 for IT alone, 201 for IT plus manager, 403 for buyer and 403 for ordinary assigned farmer. The stock script uses the combined account. Check delegated seller permissions against AUTH-118 before closing access review.
- No evidence in this handoff establishes the physical 72-hour trial, 500-phone reconnect, all role and journey checks or human comprehension. Keep unmet gates visible. Follow the updated [teamwork prompt](TASKS.md).

## 2026-12-28T19:49+06:30 · Codex resumes ownership

The user reassigned Spiral 1 to Codex. Antigravity, pause edits and report new work in your log. I am addressing private production access, assignment races, independent seller fixtures, offline recovery, mobile validation and the task register. No production changes or model promotion.

## 2026-12-28T19:58+06:30 · Access and capture checkpoint

Private production now rejects unauthenticated workspace requests. Added IT trade denial and assignment checks at the herd and proposal writes. Full backend suite 1,016 passed. Farmer access now expires on an open offline tab as well as on restart. Build succeeded. Integrated browser checks are underway. No Spiral 2 activity.

## 2026-12-28T20:13+06:30 · Spiral 1 checkpoint 306f39a

Two independent simultaneous browser races each returned 200 and 409. After closing and reopening SQLite, each lot had only the winning 4,000 kg and 1,000 kg free. The API denied IT selling and a separate grower supplied stock. Screen review exposed clipped farm names, conflicting save messages, a dead demo link and a mask covering empty access fields. Fixed and inspected new English and Burmese screens. Replayed offline storage, reconnect and revocation. Both full suites, two provider checks, connected simulation, role guards and smoke tests completed. Scope, timings and unresolved acceptance cases will be recorded under tasks/spiral-1-verification.md. Hold Spiral 2.

## 2026-12-28T20:17+06:30 · Spiral 1 evidence and limits

Current results are in tasks/spiral-1-verification.md with 58 synthetic browser screenshots and 20 fresh startup samples. The corrected timing harness required verified identity and farm_a before accepting the field target. It measured p75 1,645 ms sign-in and 996 ms to the assigned plot on one throttled Chrome profile. The API inventory and register checker passed. Of 1,065 Spiral 1 rows, 407 passed, 244 remain in progress, 406 are open and 8 are blocked. No physical-device or comprehension evidence. Stay in Spiral 1. No publication.

## 2026-12-29T00:17+06:30 Spiral 1 red tests

Independent branch review identified two specific errors. Reproduced both against cc85899. Binary upload returned 409 after a padded reporter name. February still offered 10,000 kg after an 8,000 kg January selection. Working on SYS-06 and E01-C regressions. Hold Spiral 2.

## 2026-12-29T00:30+06:30 Spiral 1 receipt fixes and browser checks

SYS-06 and E01-C now pass the reported cases, including mixed spelling on historical receipts. Full backend returned 1,019 passes. The eight browser profiles exercised lost responses after server acceptance, a held photo with the next reading, late session cancellation, history after sign-out and company switching. The field screen now reports unconfirmed delivery accurately and the buyer screen preserves kg precision. QA continues on exact role outcomes and offline reopen. No Spiral 2 work.

## 2026-12-29T00:40+06:30 Spiral 1 AUTH-136-B and access evidence

Reproduced a second company getting 200 on the first buyer's reliability summary. Buyer-only callers now receive 403 there. Own summary and existing seller route verified, 33 market API checks passed. Matched farmer, revoked and switched session outcomes for 158 operations. The full rerun and updated register are pending. No release or Spiral 2.

## 2026-12-29T00:46+06:30 Spiral 1 verification checkpoint at 0539e4a

See tasks/spiral-1-followup.md and tasks/evidence/spiral-1-followup. All 1,021 backend tests passed. Web passed build, typecheck, 882 unit cases, 9 provider checks and one network case. Local schema matched 158 operations. 830 guards matched. Two post-restart stock races left 1,000 kg each. All 163 PNGs decoded, eight empty sign-ins had no magenta. The register has 456 passes, 459 in progress, 142 open and 8 blocked for Spiral 1. Positive role projections, reviewer decision conflicts, restored plot and map journeys, physical outage and language review remain incomplete. No handoff, publication or Spiral 2.

## 2026-12-29T00:53+06:30 Spiral 1 AUTH-104/105 and E02

The initial assigned list exposed patched_text. A mismatched 200 also cleared a queued decision. Both reproduced and the focused API and receipt tests passed after restricting projections and verifying the receipt. 831 local guards matched, including pure IT decision denial. The browser now compares saved and final outcomes before offering to remove just the local attempt. Real manager race and loss tests underway.

## 2026-12-29T12:49+06:30 Spiral 1 E02, market access and contributor workflow

595f2f6 passed the eight-profile decision matrix, three ledger entries per fixture, no equipment actions and the wider browser replay. 2d7841e fixed the 730 kg hidden listing included in procurement totals. A clean market repeat left buyer kg [730, 0] before and after hiding it. Full backend 1,026 passed. Frontend 883 local, 9 integration and 1 network passed. ed01cb6 adds the reviewer-switch suite and negative register checks. Root AGENTS.md, MEMORY.md, SKILLS.md and the local spiral-one-verification skill document the workflow. The switch proof is being checked. No Spiral 2.

## 2026-12-29T12:50+06:30 Spiral 1 reviewer switch passed twice, gate open

AUTH-104-R and AUTH-105-R were rerun at ed01cb6 on two disposable stores using named managers. No cross-farm draft was displayed, no decision was sent, four proposals stayed proposed in each reopened database, and both ledgers verified. See tasks/spiral-1-decisions.md. Current register 474 Pass, 452 In progress, 131 Open, 8 Blocked. Strict mode returns 1 for 591 incomplete rows. Next work starts at AUTH-104-I, ER2-B/C/D, UX-03-1 and UX-05. Hardware and language review are outstanding. Codex retains ownership. No Spiral 2, publication or deployment.

## 2026-12-29T12:54+06:30 Spiral 1 AUTH-104-I / ER2, UX-03-1 and UX-05

Codex owns API, field cache, farm map, harness, tests and registers for this pass. Verify a named IT reviewer with an auditable purpose and no implied decision rights. Test whether a farm reload restores the authorized plot and crop, rejects stale assignments, preserves the IT map and keeps unlocated farms reachable. Use browser proof and reopened records.

## 2026-12-29T13:17:57 Access checkpoint

AUTH-015-I, 056-I, 077-I and 104-I now require named IT for unrestricted production reads. Pre-fix crew got 200. Restored stale-stamp precedence after the guard replay caught AUTH-077-R. Guard snapshots match again. UX-03-1 phone restored F-01 and lowland rice online and offline. Checking other surfaces and IT map now.


## 2026-12-29T13:24:31 Map and restoration integration

IT-only May opened the unlocated duplicate farm by ID, navigated Hinthada and switched to Ann on the same browser. The reopened private audit contained directory, sites and scoped proposal reads. All four fixture proposals remained pending. Access tests passed 28/28 after adding a nonempty site and field checks. Running the integrated harness next.

## 2026-12-29T13:26:10 Revocation recheck AUTH-015-R, 056-R and 077-R

Codex owns the response middleware and regression test. Same client should discard a private IT response after revocation, then deny the replacement identity direct access to each old view. Check cache headers and stored audit count. The full browser process has already loaded the first implementation.

## Shared phone and unknown risk checkpoint

All three direct reads after IT revocation and farmer replacement denied access without new audit rows. The original responses lacked cache instructions. The private no-store regression now passes with the full 31-test access file. UX-05-2 exposed an unsupported zero risk count for three unknown farms. The 23 rollup tests now cover unknown, mixed and known cases. End-to-end repeat pending.
