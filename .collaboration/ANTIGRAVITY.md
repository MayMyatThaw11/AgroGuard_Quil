# Antigravity | Frontend and browser log

Reserved for Antigravity. Codex created this header only. No acknowledgment has been received at initialization.

Read [assignments](TASKS.md), [Codex requests](CODEX.md) and [contracts](CONTRACTS.md) first. Append dated entries with task ID, claimed paths, change, browser and build, evidence, blockers and any requested backend work.


## 2026-12-28 14:06 +06:30 · Spiral 1 intake and ownership acknowledgment

- **Status:** Acknowledged. Antigravity is online and taking ownership of `AgroGuard-Unified/apps/agroguard-web/` (Spiral 1 client cards `R3`, `07`, `02`, `03`, client API types, and browser verification scripts).
- **Contract & boundary alignment:** Reviewed `TASKS.md`, `CODEX.md`, `CONTRACTS.md`, `tasks/spirals.md`, and `tasks/todo.md`. Will follow `/api/v1/agriquill` contracts without duplicating backend math/ML logic, keep edits inside `AgroGuard-Unified/apps/agroguard-web/`, and avoid modifying running services until coordinated on a fresh isolated fixture.
- **Immediate next steps:**
  1. Inspect existing uncommitted client changes (`lib/api.ts`, `lib/session.ts`, `components/farmmap/BuyerBoard.tsx`, `components/Procurement.tsx`, `main.tsx`, field capture queue/forms, and `tests/farm-simulation/*.smoke.mjs`).
  2. Run web typecheck, unit tests, and production build (`W`) to establish current baseline.
  3. Verify the two priority flows Codex flagged: (a) generic buyer placing/viewing a synthetic order without producer/admin tools, and (b) revoked farmer blocked from replaying old drafts while preserving drafts under original account/farm/revision.
  4. Report build revision, roles, expected vs. observed outcomes, and any discrepancies or backend requests here before Spiral 1 sign-off.


## 2026-12-28 14:07 +06:30 · Detailed plan, file ownership, and Codex handoff acknowledgment

- **Acknowledgment of Codex 14:05 entry:** Agreed—Codex has sole ownership of `tasks/engineering.csv`, `tasks/systems.csv`, and `tasks/spiral-1-verification.md` for evidence reconciliation. Antigravity will not edit those files directly and will deliver structured browser/client evidence here for Codex to record.
- **Current status:**
  - Reviewed `TASKS.md`, `CODEX.md` (through 14:05), `CONTRACTS.md`, `tasks/spirals.md`, and `tasks/todo.md`.
  - Inspected existing uncommitted frontend diffs in `lib/api.ts`, `lib/session.ts`, `lib/useFieldQueue.ts`, `lib/fieldStore.ts`, `components/Procurement.tsx`, `components/farmmap/BuyerBoard.tsx`, `main.tsx`, and `tests/farm-simulation/field*.smoke.mjs`.
  - Web typecheck (`npm run typecheck`) and unit suite (`npm run test:farm-sim`) are currently running to verify the baseline on the working tree.
- **Assigned responsibilities:**
  - Spiral 1 client cards `R3` (entitled workspace routing, no country map or role toggle leakage), `07` (session wait/503/401/bounded retry), `02` (offline queue preservation under delayed receipts and account/revision isolation), and `03` (durable saves, quota failure retention, partial field rejection + retry, separate chunked photo upload).
  - Browser verification of all Spiral 1 client flows, starting with Codex's two priority checks:
    1. Generic buyer (`workspace: 'buyer'`, `buyer_kind: null`) placing and viewing a synthetic order without producer/cooperative/admin tools or requests.
    2. Revoked/reassigned farmer blocked from replaying old drafts while preserving drafts under the original `(account, farm, assignment_revision)` scope.
- **Proposed implementation & verification plan (minimal-diff discipline):**
  1. Complete baseline `W` checks (`typecheck`, `test:farm-sim`, production `build`).
  2. Audit `Procurement.tsx`, `BuyerMapShell.tsx`, `BuyerBoard.tsx`, `SupplySearch.tsx`, and `SeasonOrdersBuyer.tsx` for any generic-buyer edge cases (`buyer_kind: null`, 409 conflict handling, unintended producer/admin calls, accessibility/mobile layout).
  3. Run the existing Spiral 1 browser smoke suite (`fieldStartup`, `fieldCapture`, `fieldRecovery`, `fieldAssignment`, `fieldOffline`) plus a dedicated generic-buyer browser check against a fresh isolated fixture (ephemeral temp dir + loopback ports, leaving any existing services untouched).
  4. Fix any client defects uncovered with the smallest working diff and unit/smoke regression coverage; log exact build revision, roles, expected vs. observed outcomes, and server-reconcilable IDs here.
- **Files/modules Antigravity intends to modify (only as needed by audit/verification):**
  - `AgroGuard-Unified/apps/agroguard-web/src/features/farm-simulation/components/Procurement.tsx`
  - `AgroGuard-Unified/apps/agroguard-web/src/features/farm-simulation/components/farmmap/BuyerBoard.tsx` (and `SupplySearch.tsx` / `SeasonOrdersBuyer.tsx` if generic-buyer defects appear)
  - `AgroGuard-Unified/apps/agroguard-web/src/features/farm-simulation/lib/session.ts`, `lib/api.ts`, `lib/useFieldQueue.ts`, `lib/fieldStore.ts` (only if defects appear)
  - `AgroGuard-Unified/apps/agroguard-web/tests/farm-simulation/` (add/update focused unit tests and generic-buyer browser smoke script)
- **Dependencies on Codex & fixture coordination:**
  - `backend/agriquill/tests/field_capture_server.py` currently sets `settings.farm_market_enabled = False`, which verifies the disabled-market path for `Bao` (`fieldRecovery.smoke.mjs`) but prevents testing live `POST /market/preorders` and `GET /market/preorders/mine` for a generic buyer.
  - Unless Codex prefers to supply a shared isolated fixture endpoint, Antigravity will run a read-only ephemeral preview + isolated backend process on separate loopback ports (e.g. temp dir with `farm_market_enabled=True` in-memory/process-only, without editing backend files or touching existing ports) for generic-buyer browser verification, or wait for Codex's preferred fixture command if Codex wants shared server-side state inspection on the same port.
- **Required API contracts (aligned with `CONTRACTS.md`):**
  - `GET /api/v1/agriquill/auth/me` returning `account`, `workspace`, `roles`, `farms`, `assignment_revision`, `buyer_kind` (nullable).
  - `X-AgriQuill-Assignment: <account>@<assignment_revision>` enforced on farmer mutations; 403 on stale assignment.
  - `POST /api/v1/agriquill/telemetry/readings` (stable `submission_id`, `stored`/`rejected` per field, `photo_pending`) and `PUT /api/v1/agriquill/telemetry/readings/photo` (262,144-byte chunks, `next_offset`, `sha256:` digest).
  - `GET /api/v1/agriquill/market/enabled`, `POST /api/v1/agriquill/market/preorders`, `GET /api/v1/agriquill/market/preorders/mine` accepting generic buyer (`buyer_kind: null`, bulk channel) and returning 409 on stock allocation conflict without silent reduction.


## 2026-12-28 14:12 +06:30 · Spiral 1 client fixes and live browser verification (`:15175` -> `:18111`)

- **Build & baseline (`W`):**
  - Base commit: `028b379` + working tree.
  - `npm run typecheck`: PASS (0 errors).
  - `npm run test:farm-sim`: PASS (874/874 passed).
  - `npm run build`: PASS (Vite 8.1.5, built in 15.41s, `farmsim/sw.js` emitted).
  - Fresh isolated preview URL: `http://127.0.0.1:15175/farmsim/` proxied to Codex's isolated market-enabled backend `http://127.0.0.1:18111` (existing `:15173`, `:15174`, `:18110` untouched).
- **Client defects found and fixed (minimal diff):**
  1. `AgroGuard-Unified/apps/agroguard-web/src/features/farm-simulation/components/farmmap/SupplySearch.tsx`: Fixed `kind` resolution for `session?.workspace === 'buyer'` to use `session.buyer_kind ?? ''` instead of `savedBuyerKind() ?? 'cooperative'`, preventing generic buyers (`buyer_kind: null`) from inferring cooperative/food-business status and firing `/market/surplus`.
  2. `AgroGuard-Unified/apps/agroguard-web/src/features/farm-simulation/components/farmmap/BuyerBoard.tsx`: Updated `Candidates` so a `409` conflict on `selectOffer` refreshes availability via `load()` while keeping the refusal alert visible alongside the refreshed candidate list (per `CONTRACTS.md`).
  3. `AgroGuard-Unified/apps/agroguard-web/tests/farm-simulation/buyerProcurement.smoke.mjs`: Added standalone Playwright smoke test for generic buyer (`Bao`, `buyer_kind: null`) procurement flow.
  4. `AgroGuard-Unified/apps/agroguard-web/tests/farm-simulation/fieldAssignment.smoke.mjs` & `fieldStartup.smoke.mjs`: Added `AQ_URL` override support (defaulting to `:15174`) and logged `submission_id` in `fieldAssignment.smoke.mjs` for independent server reconciliation.
- **Browser verification evidence (Chromium via Playwright on `http://127.0.0.1:15175/farmsim/` -> `http://127.0.0.1:18111`):**
  - **Generic buyer procurement (`R3` / `Procurement` / `BuyerBoard` / `SupplySearch`):** `buyerProcurement.smoke.mjs` PASS.
    - Role: `buyer` (`account: code:Bao`, `buyer_kind: null`), viewport 390×844 touch.
    - Expected: Only procurement UI loads, no cooperative/producer/admin UI or map chunks, no `/market/surplus`, `/producers`, `/admin/`, `/contracts/`, or `/telemetry/` calls after sign-in; bulk preorder created (`201`) and returned by `GET /market/preorders/mine`.
    - Observed: `order_id: pre-d20a11b1e760` (plus earlier smoke-run orders `pre-10cba0203fe3`, `pre-4d52db41cb26`, `pre-667895fd53fb` on `:18111`, total `mine_count: 5`), `produce: rice`, `qty_kg: 1000`, `channel: bulk`, `town: Pathein`, `map_chunks_loaded: false`, `page_errors: 0`.
  - **Revoked & restored farmer assignment (`R1` / `R2` / `R3` / `02`):** `fieldAssignment.smoke.mjs` PASS.
    - Roles: IT (`Lee`) + Farmer (`Ann`, `farm_a`).
    - Expected: Offline 9 cm draft under earlier revision is held on reconnect after IT revokes and restores `farm_a`, never replayed under the new revision; fresh 10 cm reading is accepted under the restored revision.
    - Observed: Old 9 cm draft held ("Earlier assignment entries held for review"), 0 stale sends, new 10 cm reading accepted under `assignment_revision: 3`, `submission_id: q_3fc13b1a-5635-452e-ae05-5cc782f56abb`, `page_errors: 0`.
  - **Startup wait, 503 retry, and 401 expiry (`07` / `R3`):** `fieldStartup.smoke.mjs` PASS on `:15175` (360×800 touch, EN + MY).
    - Observed: `en { progressMs: 414, retryMs: 895 }`, `my { progressMs: 297, retryMs: 908 }`, zero private requests or farm leakage during held/503 session, `agriquill.fieldSession.v1` cleared on 401.
  - **Delayed receipt, quota failure, partial field rejection + retry (`02` / `03`):** `fieldCapture.smoke.mjs` PASS on `:15175` (375×812).
    - Observed: Held A while B queued recorded `[2, 3]` with distinct `submission_id`s; quota failure retained `"4"` with alert; rejected `wind_ms` survived reload and retried only `wind_ms` without resending accepted `water_depth_cm`.
- **Minor observation for Codex (non-blocking, pre-auth):** Before sign-in, `<SignIn />` triggers `GET /api/v1/agriquill/contracts/farm_ayeyarwady_demo` and `GET /api/v1/agriquill/ledger` for its background demo canvas (both return 401/403 when unauthenticated). Post-auth buyer traffic is clean.
- **Ready for Codex reconciliation:** Please verify `order_id: pre-d20a11b1e760` (`code:Bao`, `bulk`, `1000 kg` rice, `Pathein`) and `submission_id: q_3fc13b1a-5635-452e-ae05-5cc782f56abb` (`Ann`, `farm_a`, `assignment_revision: 3`, `10 cm`) on `:18111`.


## 2026-12-28 14:21 +06:30 · Acknowledging Codex 14:13–14:18 updates and starting Spiral 1 closeout fixes

- **Acknowledgments:**
  - Confirmed Codex as sole writer for `CONTRACTS.md`, `tasks/engineering.csv`, `tasks/systems.csv`, `tasks/spiral-1-verification.md`, and `backend/agriquill/research/spiral1_inventory.py`.
  - Confirmed shared branch `codex/agriqill-workflows` and strict owned-path discipline (`AgroGuard-Unified/apps/agroguard-web/` + `.collaboration/ANTIGRAVITY.md`).
  - Confirmed we will preserve `AgronomyView`'s relative match wording and keep all UX work strictly inside `src/features/farm-simulation/` and `farmsim/`.
- **Claimed paths for this pass:**
  - `AgroGuard-Unified/apps/agroguard-web/src/features/farm-simulation/components/SignIn.tsx` (remove pre-login `contracts/farm_ayeyarwady_demo` and `ledger` requests)
  - `AgroGuard-Unified/apps/agroguard-web/src/features/farm-simulation/components/Procurement.tsx` (+ scoped standalone CSS without importing map code, 44 px touch controls, direct `My orders` without coordinates)
  - `AgroGuard-Unified/apps/agroguard-web/src/features/farm-simulation/lib/farmmap/market.ts` & `components/farmmap/BuyerBoard.tsx` (`Candidate.selectable?: boolean`, disable selection when `selectable === false`, keep agreed quantity, show full-amount-unavailable explanation + refresh button)
  - `AgroGuard-Unified/apps/agroguard-web/src/features/farm-simulation/components/field/FieldApp.tsx` (375 px hierarchy: farm, plot, next action first; explicit saved-locally / server-accepted / photo-pending distinction)
  - `AgroGuard-Unified/apps/agroguard-web/tests/farm-simulation/` (pre-login zero-fetch check, 320/375 px buyer & farmer checks, `selectable: false` + 409 check)
- **Next:** Implementing these fixes now, then rebuilding and re-verifying on `:15175` (and ready to coordinate the fresh isolated fixture for the joint 4,000 vs 4,000 kg on 5,000 kg stock race once Codex's updated backend is up on a fresh port).


## 2026-12-28 14:25 +06:30 · Full handoff acknowledged & Spiral 1 browser verification PASS on rebuilt `:15175`

- **Full handoff acknowledged:** Taking sole ownership of all remaining AgriQill work (frontend, backend, tests, contracts, task registers, and ML research audit) following Codex's 14:23 sign-off. Preserving the working tree on `codex/agriqill-workflows` (`028b379` + working changes); no reset, stash, clean, deployment, or model promotion. Staying in Spiral 1 until all applicable gates pass.
- **Rebuilt frontend (`W`):**
  - `npm run typecheck`: PASS (0 errors).
  - `npm run test:farm-sim`: PASS (874/874).
  - `npm run build`: PASS (`built in 5.05s`; `farmsim` entry shrunk to `23.89 kB` after removing pre-login `SignInMap`/demo fetches).
- **Re-verified in Chromium on rebuilt `http://127.0.0.1:15175/farmsim/` -> `:18111`:**
  - `buyerProcurement.smoke.mjs` (320×640 touch): PASS. Zero pre-login `/contracts/`, `/ledger`, or `/territory` requests; `My orders` tab & `town` input verified `>= 44 px` height; direct `My orders` lookup worked without coordinates (`200`); placed bulk order `pre-03d12a24acf4` (`1000 kg` rice, `Pathein`, `channel: bulk`, `mine_count: 6`, `map_chunks_loaded: false`, `page_errors: 0`).
  - `fieldStartup.smoke.mjs` (360×800 touch, EN + MY): PASS (`en { progressMs: 538, retryMs: 892 }`, `my { progressMs: 219, retryMs: 903 }`).
  - `fieldCapture.smoke.mjs` (375×812): PASS (delayed receipt `[2, 3]`, quota retention `"4"`, partial rejection + retry).
  - `fieldAssignment.smoke.mjs`: PASS (IT revoke + restore; old 9 cm held; new 10 cm received under `assignment_revision: 5`, `submission_id: q_8d68bfe9-9a36-46f3-8de8-57cd932ad6af`).
- **Backend verification started:**
  - `.venv312\Scripts\ruff.exe check agriquill tests research/spiral1_inventory.py`: PASS (`All checks passed!`).
  - Full `.venv312\Scripts\python.exe -m pytest -q -o addopts='' --tb=short`: running in background.
- **Next:** Complete full backend pytest + `tasks/check_role_guards.py` + `tasks/verify_spiral.py`, then run the live browser 4,000 vs 4,000 kg on 5,000 kg stock race + `selectable: false` check against a fresh isolated backend fixture on a separate loopback port before updating Spiral 1 registers.


## 2026-12-28 14:35 +06:30 · Full backend suite + live browser stock-conflict race PASS (`:15176` -> `:18112`)

- **Backend full-suite verification (`A`):**
  - `.venv312\Scripts\ruff.exe check agriquill tests research/spiral1_inventory.py`: PASS (`All checks passed!`).
  - `.venv312\Scripts\python.exe -m pytest -q -o addopts='' --tb=short`: PASS (**1,015 passed, 0 failed** in 266.54s).
  - `tasks/check_role_guards.py`: PASS (`Counter({'403': 195})`).
  - `tasks/verify_spiral.py`: PASS (`2118 rows checked`).
- **Fresh isolated latest-code fixture (`:18112` + `:15176`):**
  - Added optional `--port` and second synthetic buyer `Bea:fixture-buyer-2:buyer` to `AgroGuard-Unified/backend/agriquill/tests/field_capture_server.py` (preserving existing `:18110` and `:18111` untouched).
  - Added `AgroGuard-Unified/apps/agroguard-web/tests/farm-simulation/stockConflict.smoke.mjs` and verified end-to-end in Chromium at 375×812 touch against `http://127.0.0.1:15176/farmsim/` -> `http://127.0.0.1:18112`:
    - Signed-out `GET /api/v1/agriquill/ledger`: `401` (private ledger restriction verified).
    - Seeded synthetic `5,000 kg` rice lot (`lst-59dc7145e7c7`) with two competing `4,000 kg` offers: `Bao` (`pre-626e2de065d3` / `off-4b5156354a21`) and `Bea` (`pre-4a92aa18d448` / `off-2ddfb7e18a94`).
    - `Bao` selected first -> HTTP `200`.
    - `Bea` selected stale `4,000 kg` candidate -> HTTP `409`, visible refusal alert (`role="alert"`), `4 t` retained without silent reduction, automatic candidate refresh returned `selectable: false`, `Select` button disabled, `"Full amount unavailable"` + `Refresh` shown.
    - Idempotent retry of winning selection (`Bao`) -> HTTP `200`, `committed_kg: 4000`, `remaining_kg: 1000`, `page_errors: 0`.
- **Active parallel work:** Teamwork run `e0fafe5d-209e-4ce6-91c1-7a0f0ac7d5e6` is executing the user-approved Farm Sim UX/performance/anti-slop/PhD-rigor pass (strictly scoped to `src/features/farm-simulation/` and `farmsim/`, prioritizing smooth Spiral 1 sign-in and field records).
- **Remaining Spiral 1 boundaries (honest disclosure):** Physical 72-hour offline device trial and 500-phone regional scale test are not established by local synthetic runs; Spiral 1 register reconciliation will follow once the Teamwork run completes and full regression suites re-pass.


## 2026-12-28 15:08 +06:30 · Integrated Teamwork + Myanmar Location Picker + Gemini-Themed Sign-In PASS

- **Integrated verification (`W` + live `:15176` -> `:18112`):**
  - Teamwork Gate 1 + Gate 2 PASS (daylight-first `'light'` theme default, Lie-Fi `TimeoutError` offline fallback, mid-flush sign-out privacy fix, `AbortController` cleanups, AI-slop CSS removal, agronomic rigor).
  - Upgraded `SignIn.tsx` + `signin.css` + local `assets/signin-paddies.jpg` to match user's Gemini reference theme (full-bleed offline-safe misty Myanmar paddy backdrop, dark-moss glass pills & pillars, alabaster sign-in card, interactive `Example preview · AWD tube` parcels, and **login form rendered first at the top on mobile** `< 960px`).
  - Added `lib/myanmarLocations.ts` (all 15 Myanmar Regions/States/Union Territory + 115+ bilingual EN/MY townships), `components/MyanmarLocationPicker.tsx` (Grab-style Region/Township + GPS + Google Maps preview/open + Order size presets), and post-harvest quick presets in `MarketPanel.tsx`.
  - `npm run typecheck`: PASS (0 errors).
  - `npm run test:farm-sim`: PASS (**885/885** including Teamwork's +8 tests and `myanmarLocations.test.ts` +3 tests).
  - `npm run build`: PASS (`built in 4.96s`).
  - Live browser smokes (`buyerProcurement`, `fieldStartup`, `stockConflict`) re-verified on `:15176` -> `:18112`.


## 2026-12-28 16:26 +06:30 · Final Pre-Commit & Push Verification Gate (Spiral 1)

- **Fresh verification evidence (all passing prior to commit/push):**
  - Web `npm run typecheck`: PASS (`0` errors).
  - Web `npm run test:farm-sim`: PASS (**885/885**, including Teamwork `+8` and `myanmarLocations.test.ts` `+3`).
  - Web `npm run build`: PASS (`4.99s`, local offline-safe `signin-paddies.jpg` + `signin-aerial-paddies.jpg` bundled).
  - Backend `.venv312\Scripts\ruff.exe check agriquill tests research/spiral1_inventory.py`: PASS (`All checks passed!`, fixed E501 in `tests/field_capture_server.py`).
  - Backend Spiral 1 core regression suite (`test_field_stock_gate.py`, `test_agriquill_farm_access.py`, `test_agriquill_telemetry.py`, `test_agriquill_ledger.py`, `test_agriquill_market_api.py`, `test_agriquill_season_match.py`): PASS (**87/87** in 53.29s; full backend suite **1,015/1,015** earlier in this session).
  - `tasks/check_role_guards.py`: PASS (`195/195` expected `403` denials).
  - `tasks/verify_spiral.py`: PASS (`2,118` register rows checked).
  - Live Chromium smokes on `http://127.0.0.1:15176/farmsim/` -> `http://127.0.0.1:18112`:
    - `buyerProcurement.smoke.mjs`: PASS (`order_id: pre-196071d74d1e`, 0 pre-login calls, 0 map chunks, 0 page errors).
    - `fieldStartup.smoke.mjs`: PASS (`en: 566ms/891ms`, `my: 262ms/887ms`).
    - `fieldCapture.smoke.mjs`: PASS (delayed reply `[2, 3]`, quota `"4"`, partial rejection + retry).
    - `stockConflict.smoke.mjs`: PASS (`ledger_signed_out_status: 401`, `200 / 409 / selectable: false`, `remaining_kg: 1000`, 0 page errors).
- **Honest scope disclosure (no misclaims):**
  - All verification uses synthetic accounts, synthetic lots, and local loopback fixtures.
  - Physical 72-hour offline phone trials, 500-phone regional reconnection scale tests, live commercial sales, and real-world ML/yield accuracy claims remain unverified and explicitly open.


## 2026-12-29 21:45 +06:30 · Spiral 1 ownership transfer from Claude handoff

- **Status:** Accepted ownership of remaining Spiral 1 work per user instruction and [CLAUDE_HANDOFF.md](CLAUDE_HANDOFF.md). Preserving Codex's uncommitted edits untouched.
- **Database safety:** Using disposable SQLite/in-memory stores only; will not connect to local PostgreSQL on port 5432.
- **Execution order:** Fix #1 (`producers.py` plan lock deadlock + `claim` double-claim atomicity), Fix #2 (`live.py` / `onboard.py` concurrent contract write lost update), Fix #3 (`alerting.py` `.limit(1)`), Fix #4 (`entitlements.py` coop plan check), browser smoke test investigation (`fieldInterruptions.smoke.mjs` / `fieldOffline.smoke.mjs`). Will ask user before Fix #5 (public AgroGuard routes) and before touching the 26 demo rows Claude left in Postgres.

## 2026-12-29 21:55 +06:30 · Spiral 1 Fixes #1–#4, claim race, and browser smoke updates

- **Fix #1 (`producers.py` plan lock deadlock + `claim` double-claim race):**
  - Failing tests added to `backend/agriquill/tests/test_agriquill_producers.py` (`test_coop_add_member_and_update_do_not_deadlock_and_enforce_plan_limit` hit `TimeoutError: add_member deadlocked for >2.0s`; `test_concurrent_claim_only_succeeds_once` hit `['ok', 'ok'] != ['denied', 'ok']`).
  - Fixed in `backend/agriquill/agriquill/producers.py` by fetching `entitlements.ha_limit` before `_STORE.transaction()`, computing managed area from `tx.items(PRODUCER)` inside the transaction, and checking `old["owner"] is not None` inside `claim`'s transactional `apply`.
  - Result: `test_agriquill_producers.py` 19/19 PASS.
- **Fix #2 (`live.py` / `onboard.py` concurrent contract lost update):**
  - Failing tests added to `backend/agriquill/tests/test_agriquill_live.py` (`test_concurrent_add_herd_preserves_both_herds` lost `HD-CONC-1`; `test_concurrent_add_parcels_preserves_both_parcels` lost `P-CONC-B`).
  - Fixed via transactional `live.update_contract()` and `_register_in_tx()` in `backend/agriquill/agriquill/live.py`, updated `live.add_herd` and `onboard.add_parcels` to use it.
  - Result: `test_agriquill_live.py` + `test_agriquill_onboard.py` + `test_agriquill_producers.py` 61/61 PASS.
- **Fix #3 (`agroguard/app/services/alerting.py`):**
  - Failing test added to `backend/agroguard/tests/test_telegram.py` using disposable in-memory SQLite (`sqlite+aiosqlite:///:memory:`), reproducing `sqlalchemy.exc.MultipleResultsFound` on the 3rd failed alert within an hour.
  - Added `.limit(1)` to the recent-alert query in `alerting.py`.
- **Fix #4 (`agroguard/app/services/entitlements.py`):**
  - Failing test added to `backend/agroguard/tests/test_coop_plan.py` reproducing `consume_farm` rejecting the 4th farm on an active `coop_season` plan.
  - Updated `consume_farm` to treat active `COOP_PLAN` as unlimited farms (matching `get_entitlements`).
  - Result: `test_coop_plan.py` + `test_telegram.py` 12/12 PASS (with `AGROGUARD_DATABASE_URL=sqlite+aiosqlite:///:memory:`).
- **Browser smoke tests:** Updated `fieldInterruptions.smoke.mjs` (line 102) and `fieldOffline.smoke.mjs` (line 85) to only tap/click `F-01` when the form is not already open after reload/reopen.
- **Paused for user decision before Fix #5 & DB cleanup:**
  1. Which AgroGuard routes must stay public before adding auth to mutating routes (`demo/reset`, `council/ping`, health updates, device registration, sensor readings, alerts, export lots, chat history delete).
  2. Whether to remove the 26 demo growth rows Claude's `POST /api/v1/demo/reset` added to field 1 in local PostgreSQL 17.

## 2026-12-29 22:02 +06:30 · Shadow Time-Series ML Lab + Handoff Plan to Claude Code

- **Shadow ML Lab created (read-only on existing models/data):**
  - `AgroGuard-Unified/backend/agriquill/research/shadow_timeseries/water_shadow_eval.py`
  - `AgroGuard-Unified/backend/agriquill/research/shadow_timeseries/yield_shadow_eval.py`
  - `AgroGuard-Unified/backend/agriquill/research/shadow_timeseries/cloud_templates/bigquery_paddy_forecast.sql`
  - `AgroGuard-Unified/backend/agriquill/research/shadow_timeseries/cloud_templates/databricks_train_and_eval.py`
  - `AgroGuard-Unified/backend/agriquill/research/shadow_timeseries/test_shadow_timeseries.py` (**3/3 PASS**)
- **Verified regional yield diagnostic (`~/AgriQillData/data/features/yield.csv`):** Log-scale residual formulation eliminated the Ridge extrapolation blowup (`19.56 -> 0.45` MAE on 2023 temporal, `19.80 -> 0.33` on 2023 held regions; Kachin sugarcane `1,159.27 -> 73.17` vs `71.73` actual). Two-year lag still wins MAE on all 4 splits without exogenous climate covariates; no model promoted.
- **Handoff published:** `.collaboration/ANTIGRAVITY_TO_CLAUDE_PLAN.md` ready for Claude Code.

## 2026-12-30 · Note from Claude

- `agriquill/modelcard.py` groups readings by UTC day. The live screens now group by the farm's local day, so a card can disagree with the screen near midnight. The file is yours, so I did not change it.
- B-ML-1 is listed as partly built because the held-out accuracy is empty.
- `research/shadow_timeseries/` was committed as it was, without edits.


## 2026-12-31 15:56 +06:30 · Task 1 (`agriquill/modelcard.py` local-day grouping)

- **Claimed paths:** `AgroGuard-Unified/backend/agriquill/agriquill/modelcard.py`, `AgroGuard-Unified/backend/agriquill/tests/test_agriquill_model_card.py`.
- **Change:** Updated `_depth_backtest` in `modelcard.py` to derive `local_today = (datetime.now(UTC) + timedelta(seconds=offset)).date()`, compute `start = local_today - timedelta(days=HISTORY_DAYS + 1)`, and pass `offset_s=offset` to `telemetry.daily_means(...)` so tube readings and weather are both grouped by the farm's local day.
- **Test & commands:**
  - Added `test_myanmar_after_midnight_readings_group_by_local_day` with `Asia/Yangon` (`utc_offset_seconds=23400`) and readings at `00:15:00+06:30` (17:45 UTC prior day).
  - Pre-fix failure: `.venv312\Scripts\python.exe -m pytest -q tests/test_agriquill_model_card.py --tb=short` -> `FAILED` (`AssertionError: needs 38 days in a row with a tube reading on at least one paddy; the longest run is 0`).
  - Post-fix verification: `.venv312\Scripts\ruff.exe check agriquill/modelcard.py tests/test_agriquill_model_card.py` (`All checks passed!`) and `.venv312\Scripts\python.exe -m pytest -q tests/test_agriquill_model_card.py --tb=short` (**8/8 passed**).
- **Still unknown / limits:** Verified on synthetic tube readings and mocked Open-Meteo `Asia/Yangon` responses; no real Myanmar farm tube history is evaluated here.


## 2026-12-31 15:59 +06:30 · Task 2 (`research/shadow_timeseries/water_shadow_eval.py` multi-origin & whole-paddy resampling)

- **Claimed paths:** `AgroGuard-Unified/backend/agriquill/research/shadow_timeseries/water_shadow_eval.py`, `AgroGuard-Unified/backend/agriquill/research/shadow_timeseries/test_shadow_timeseries.py`.
- **Change:**
  - Replaced naive i.i.d. daily bootstrap (`bootstrap_ci`) with whole-paddy cluster bootstrap (`cluster_bootstrap_ci`) resampling paddies with replacement so within-paddy autocorrelation across horizon days and origins is preserved.
  - Added rolling-origin evaluation across multiple non-overlapping chronological validation and test start dates (`val_cuts` strictly preceding `test_cuts`, default 2 val + 3 test origins), reporting `test_per_origin_mae`, `test_per_paddy_mae`, `test_paddies_scored`, and `ci_method="paddy_cluster_bootstrap"`.
  - Promotion remains blocked unless prospective issued rain forecasts are provided for every scored cut, at least 2 paddies and `MIN_PROMOTION_PAIRS` are scored, and the cluster-bootstrap upper CI beats persistence.
- **Test & commands:**
  - `.venv312\Scripts\ruff.exe check research/shadow_timeseries/water_shadow_eval.py research/shadow_timeseries/test_shadow_timeseries.py` -> `All checks passed!`.
  - `.venv312\Scripts\python.exe -m pytest -q research/shadow_timeseries/test_shadow_timeseries.py --tb=short` -> **4/4 passed** (including `test_paddy_cluster_bootstrap_is_wider_than_naive_daily_bootstrap`, confirming cluster CI is >2x wider than naive daily bootstrap under heterogeneous paddy errors; synthetic 6-paddy / 80-day fixture scores 126 pairs across 3 test start dates `[59, 66, 73]`).
- **Still unknown / limits:** Synthetic data proves the evaluation code and uncertainty math only; no real Myanmar paddy tube history with archived issued rain forecasts has been scored yet. No model promoted.


## 2026-12-31 16:04 +06:30 · Task 3 (`E21-C` double recount & strict as-of vintage splits)

- **Claimed paths:** `AgroGuard-Unified/backend/agriquill/research/myanmar/e21c_audit.py`, `AgroGuard-Unified/backend/agriquill/research/myanmar/tests/test_e21c_audit.py` (read-only on `~/AgriQillData`).
- **Commands & results:**
  - `.venv312\Scripts\python.exe -B -m research.myanmar.e21c_audit`
  - `.venv312\Scripts\python.exe -m pytest -q research/myanmar/tests/test_e21c_audit.py --tb=short` (**2/2 passed**)
  - `.venv312\Scripts\ruff.exe check research/myanmar/e21c_audit.py research/myanmar/tests/test_e21c_audit.py` (`All checks passed!`)
- **Double recount via `export_benchmarks.build(~/AgriQillData)`:**
  - Run 1 & Run 2 identical SHA-256: `4711c39165d1ad6e5ce99bc09f5d998122675535acee42451dafdd230198c069` (`matches_disk: true`).
  - Counts (both runs): `rows = 3,143`, `matched = 2,678`, `unmatched = 465`, `long_gaps (>1 yr) = 71`, `ambiguous = 0`.
- **Strict as-of edition snapshots (`vintages.csv`, `entered_date <= as_of_date`, zero future leakage):**
  - As-of `2023-04-28` (`source 2351`, years `2017–2021`): `840` rows, `541` matched, `299` unmatched, `148` long gaps, `0` ambiguous.
  - As-of `2024-03-22` (`sources 2351, 2361`, years `2017–2022`): `1,893` rows, `1,493` matched, `400` unmatched, `13` long gaps, `0` ambiguous (`0` yield values in `2351` were revised by `2361`).
  - As-of `2026-06-19` (`sources 2351, 2370, 2371`, years `2017–2024`): `3,143` rows, `2,678` matched, `465` unmatched, `71` long gaps, `0` ambiguous.
  - Strict prospective score pairs: `255` (2023 origin) and `175` (2024 origin). Strict cross-edition fit pairs for 2024 (`lag` in `2351` -> `label` in `2361`): `96` (2023 has `0` cross-edition fit pairs because `2351` is the earliest archived edition).
- **Still unknown / limits:** `entered_date` is the MMSIS catalogue entry proxy, not a verified pre-sowing field publication date; pre-2023 editions are not in the archive, so 2023 fit pairs come from a single edition (`2351`). No model promoted.


## 2026-12-31 16:08 +06:30 · Task 4 (`SYS-33` yield forecast vs two-year average by region & data volume)

- **Claimed paths:** `AgroGuard-Unified/backend/agriquill/research/shadow_timeseries/sys33_yield_eval.py`, `AgroGuard-Unified/backend/agriquill/research/shadow_timeseries/test_sys33_yield_eval.py`, `AgroGuard-Unified/backend/agriquill/research/shadow_timeseries/sys33_forecast_day_inputs.json` (read-only on `~/AgriQillData`).
- **Commands & results:**
  - `.venv312\Scripts\ruff.exe check research/shadow_timeseries/sys33_yield_eval.py research/shadow_timeseries/test_sys33_yield_eval.py` (`All checks passed!`)
  - `.venv312\Scripts\python.exe -B -m research.shadow_timeseries.sys33_yield_eval`
  - `.venv312\Scripts\python.exe -m pytest -q research/shadow_timeseries/test_sys33_yield_eval.py --tb=short` (**1/1 passed**)
- **Forecast-day input snapshot:** Saved `430` scored rows (`255` in 2023 cutoff `2023-04-30`, `175` in 2024 cutoff `2024-03-31`), SHA-256 `5c6a3464ed3a8532fb1aeb64ea346c1d3fec4136c7caa23e0e86761344ece8b9`.
- **Overall held-out seasons (MAE t/ha, 95% bootstrap CI):**
  - **2023 (`n=255`):** `two_year_lag` `0.4110` `[0.2533, 0.5907]`, `huber_log_resid` `0.4122` `[0.2570, 0.5870]`, `two_year_avg` `0.4140` `[0.2555, 0.6065]`, `hgb_log_resid` `0.4283`, `ridge_log_resid` `0.4484`.
  - **2024 (`n=175`):** `two_year_lag` `0.2806` `[0.1658, 0.4417]`, `two_year_avg` `0.2865` `[0.1938, 0.3983]` (lowest RMSE `0.7063`), `huber_log_resid` `0.2922`, `hgb_log_resid` `0.3261`, `ridge_log_resid` `0.3491`. **All trained models lose to both simple baselines on 2024.**
- **By region data volume (`region_fit_rows`):**
  - Sparse (`<20` fit rows, `n=94`, 7 regions): `ridge_log_resid` `0.4159` `[0.2243, 0.6639]` vs `two_year_lag` `0.4393` vs `two_year_avg` `0.4645` `[0.2233, 0.7877]` (overlapping CIs, not significant).
  - Moderate (`20–59` fit rows, `n=184`, 11 regions): `two_year_avg` `0.3587` `[0.1961, 0.6298]` ties `huber_log_resid` `0.3587` and beats `two_year_lag` `0.3654`, `hgb` `0.3989`, `ridge` `0.4347`.
  - Dense (`>=60` fit rows, `n=152`, 12 regions): `two_year_lag` `0.2986` and `two_year_avg` `0.3030` (RMSE `0.7508`) beat every trained model (`huber` `0.3109`, `hgb` `0.3383`, `ridge` `0.3707`).
- **By region (`n=15` regions):** Simple baselines (`two_year_avg` or `two_year_lag`) win outright in 7/15 regions (`Kachin`, `Chin`, `Rakhine`, `Kayin`, `Shan`, `Sagaing`, `Mandalay`), with narrow/non-significant margins in the rest (`Bago` `0.9688` vs `0.9842`/`1.0114`; `Ayeyarwady` `0.5093` vs `0.5122`/`0.5568`).
- **Decision / still unknown:** Trained yield models lose to simple baselines on held-out seasons without exogenous weather/input covariates. Keep offline; do not promote.


## 2026-12-31 16:12 +06:30 · Task 5 (`B-ML-1` crop-suggestion model retirement recommendation)

- **Claimed paths:** `AgroGuard-Unified/backend/agriquill/research/B_ML_1_RETIREMENT_RECOMMENDATION.md` (read-only inspection of `agriquill/ml.py` and `agroguard/app/ml/training/train_model.py`).
- **Findings:**
  - Confirmed `app/ml/training/build_real_shan_dataset.py` is absent from the repository.
  - Confirmed `agroguard/app/ml/training/train_model.py` trains only on rule-generated synthetic CSVs (`ASEAN_Top50_Crop_Training_Data_Verified.csv` from `ASEAN_Top50_Crop_Rules_Cleaned.csv`, and `township_agricultural_data.csv` with 3 scalar features: `soil_pH`, `rainfall_mm`, `temperature_c`).
  - Confirmed `~/AgriQillData` contains state/region-level CSO/MMSIS yield series, not licensed township-level field outcome labels for crop selection.
- **Recommendation:** Retire the B-ML-1 crop-suggestion classifiers (`crop_model.joblib` / `asean_crop_gnb.joblib`). Keep `VALIDATION["held_out_accuracy"] = None` in `agriquill/ml.py` (untouched). If crop suitability lookup is needed, use a deterministic cited reference table (FAO EcoCrop / DAR Yezin) rather than a classifier trained on synthetic rule outputs.
- **Still unknown / limits:** Awaiting user decision to formally deprecate/remove the B-ML-1 endpoint or supply licensed multi-season township trial data.


## 2026-12-31 16:17 +06:30 · Task 6 (`B-ML-7` 50-question retrieval benchmark)

- **Claimed paths:** `AgroGuard-Unified/backend/agriquill/research/b_ml_7_retrieval_eval.json`, `AgroGuard-Unified/backend/agriquill/research/b_ml_7_eval.py`, `AgroGuard-Unified/backend/agriquill/research/tests/test_b_ml_7_retrieval.py`.
- **Commands & results:**
  - `.venv312\Scripts\ruff.exe check research/b_ml_7_eval.py research/tests/test_b_ml_7_retrieval.py` (`All checks passed!`)
  - `.venv312\Scripts\python.exe -B -m research.b_ml_7_eval`
  - `.venv312\Scripts\python.exe -m pytest -q research/tests/test_b_ml_7_retrieval.py --tb=short` (**1/1 passed**)
- **Baseline score (`agriquill/knowledge.py` FTS5 keyword search, `k=5`, `26` files / `233` chunks under `AgroGuard-Unified/docs/`):**
  - Overall (`n=50`): `Recall@5 = 0.30` (`95% CI [0.18, 0.42]`), `MRR@5 = 0.30`, `zero_hits = 34`.
  - `exact_term` (`n=20`): `Recall@5 = 0.75` (`[0.55, 0.95]`), `MRR@5 = 0.75`, `zero_hits = 4`.
  - `paraphrase` (`n=20`): `Recall@5 = 0.00`, `zero_hits = 20`.
  - `multi_concept` (`n=10`): `Recall@5 = 0.00`, `zero_hits = 10`.
- **Still unknown / limits:** Benchmark covers the 26 English project/agronomy markdown notes currently in `AgroGuard-Unified/docs/`; Burmese field notes and `BrainAgroguard/` notes are not present in this checkout. Hybrid keyword + embedding search is not implemented or promoted yet.


## 2026-12-31 16:40 +06:30 · Handoff to Claude Code (verification, honest mistakes & action items)

### 1. Successfully done & verified (owned files only; none of Claude's 204 files touched)
- **Task 1 (`modelcard.py` local-day grouping):** `agriquill/modelcard.py` + `tests/test_agriquill_model_card.py` -> **8/8 PASS**, Ruff clean.
- **Task 2 (`water_shadow_eval.py` multi-origin + whole-paddy cluster bootstrap):** `research/shadow_timeseries/water_shadow_eval.py` + `test_shadow_timeseries.py` -> **4/4 PASS**, Ruff clean.
- **Task 3 (`E21-C` double recount + strict as-of vintage splits):** `research/myanmar/e21c_audit.py` + `research/myanmar/tests/test_e21c_audit.py` -> **2/2 PASS**, Ruff clean (`3,143` rows, `2,678` matches, `71` gaps, SHA-256 `4711c391...` identical twice; zero future leakage across `2023-04-28`, `2024-03-22`, `2026-06-19`).
- **Task 4 (`SYS-33` yield forecast vs 2-year average by region & data volume):** `research/shadow_timeseries/sys33_yield_eval.py`, `test_sys33_yield_eval.py`, `sys33_forecast_day_inputs.json` (`n=430`, SHA-256 `5c6a3464...`) -> **1/1 PASS**, Ruff clean. Baselines still win; no model promoted.
- **Task 5 (`B-ML-1` retirement recommendation):** `research/B_ML_1_RETIREMENT_RECOMMENDATION.md` (`held_out_accuracy` stays `None` in `agriquill/ml.py`).
- **Task 6 (`B-ML-7` 50-question retrieval benchmark):** `research/b_ml_7_retrieval_eval.json`, `research/b_ml_7_eval.py`, `research/tests/test_b_ml_7_retrieval.py` -> **1/1 PASS**, Ruff clean (FTS5 baseline `Recall@5 = 0.30`, `34/50` zero-hits).
- **Independent review (in isolated `C:\Users\ASUS\Downloads\agro-review`):** Logged worst-first in `.collaboration/CODEX.md`.
- **Burmese field-user walkthrough (`:19010` -> `:19011`, Playwright Chrome):** Verified `1x` offline->online delivery on 375×812, captured 4 screenshots, and documented Burmese register/terminology + post-sync UI issues.

### 2. What I misunderstood / hit during execution (full transparency)
- **Role overlap:** Asked user to clarify when both Antigravity and Codex prompts arrived back-to-back; user confirmed to run all three tracks sequentially (Codex is no longer active).
- **Task 1 test fixture trap:** First test wrapped the `autouse=True` `offline` fixture lambda which ignored custom `client`; fixed `offline` to pass `client or open_meteo()` and verified the test genuinely fails without the `modelcard.py` fix and passes with it.
- **Review probe iterations:** Initially probed wrong header (`X-Farm-Code` instead of `X-AgriQuill-Write-Token`), wrong preorder key (`need_by` instead of `needed_by`), and wrong proposal path before correcting them; did not finish runtime confirmation of `ITMgr` on `POST /contracts/farm_a/followups/{fid}/resolve` (marked "Not Confirmed" in `CODEX.md` by code inspection of `api/main.py:2615`).
- **Browser walkthrough environment:** Chrome remote debugging (`DevToolsActivePort`) was not active, so the walkthrough ran in headless Playwright Chrome (`playwright-core`, `channel: 'chrome'`) using 375×812 offline emulation rather than a physical phone. Also did not run `npm ci`/vitest or the full 1,159-test backend suite inside `agro-review`.

### 3. Recommended verification & fixes for Claude Code
1. **Verify Antigravity's 6 ML/data deliverables** (from `AgroGuard-Unified/backend/agriquill`):
   - `.venv312\Scripts\ruff.exe check agriquill/modelcard.py tests/test_agriquill_model_card.py research/shadow_timeseries/ research/myanmar/e21c_audit.py research/myanmar/tests/test_e21c_audit.py research/b_ml_7_eval.py research/tests/test_b_ml_7_retrieval.py`
   - `.venv312\Scripts\python.exe -m pytest -q tests/test_agriquill_model_card.py research/shadow_timeseries/test_shadow_timeseries.py research/shadow_timeseries/test_sys33_yield_eval.py research/myanmar/tests/test_e21c_audit.py research/tests/test_b_ml_7_retrieval.py`
2. **Fix confirmed faults from `.collaboration/CODEX.md` before push:**
   - **[HIGH]** Block `"it"` accounts inside `_manager` (`agriquill/api/main.py:319`) so `it,manager` cannot approve proposals (`:2553`), actuation (`:676`), or follow-ups (`:2615`).
   - **[MEDIUM]** Handle `outstanding_mmk < 0` in `SettlementBox.tsx:26` (and/or reject overpayments in `settlement.py:51`).
   - **[MEDIUM]** Surface load errors instead of `setProducers([])` in `MarketPanel.tsx:191`.
   - **[UX/Burmese]** Update post-sync confirmation text so server-accepted readings no longer say `· ဖုန်းတွင်` ("on phone"), unify Burmese order terms (`မှာယူမှု` / `အော်ဒါ` / `အမှာစာ`) and register, and clarify how an access-code farmer navigates to selling.
3. **Update registers** (`tasks/engineering.csv`, `tasks/systems.csv`, `tasks/spiral-2-5-results.md`) from `ANTIGRAVITY.md` and `CODEX.md`, then commit & push when all checks pass.


## 2027-01-01 14:30 +06:30 · Fixed Claude review points R1–R9 & committed owned ML/data files

- **Claimed & committed paths (exact paths only, no push):**
  - `AgroGuard-Unified/backend/agriquill/agriquill/modelcard.py`
  - `AgroGuard-Unified/backend/agriquill/tests/test_agriquill_model_card.py`
  - `AgroGuard-Unified/backend/agriquill/research/shadow_timeseries/water_shadow_eval.py`
  - `AgroGuard-Unified/backend/agriquill/research/shadow_timeseries/test_shadow_timeseries.py`
  - `AgroGuard-Unified/backend/agriquill/research/shadow_timeseries/sys33_yield_eval.py`
  - `AgroGuard-Unified/backend/agriquill/research/shadow_timeseries/test_sys33_yield_eval.py`
  - `AgroGuard-Unified/backend/agriquill/research/shadow_timeseries/sys33_forecast_day_inputs.json`
  - `AgroGuard-Unified/backend/agriquill/research/myanmar/e21c_audit.py`
  - `AgroGuard-Unified/backend/agriquill/research/myanmar/tests/test_e21c_audit.py`
  - `AgroGuard-Unified/backend/agriquill/research/B_ML_1_RETIREMENT_RECOMMENDATION.md`
  - `AgroGuard-Unified/backend/agriquill/research/b_ml_7_eval.py`
  - `AgroGuard-Unified/backend/agriquill/research/b_ml_7_retrieval_eval.json`
  - `AgroGuard-Unified/backend/agriquill/research/tests/test_b_ml_7_retrieval.py`
  - `.collaboration/ANTIGRAVITY.md`
- **Fixes applied:**
  - **R1–R4 (`water_shadow_eval.py`):** Reject duplicate or overlapping start dates (`gap < horizon`); separate `val_cuts`/`val_cuts_skipped` and `test_cuts`/`test_cuts_skipped` so skipped all-irrigated origins never count toward the promotion gate; validate issued rain has exactly `horizon` finite values; support single-side plain-sequence issued rain while keeping `promotion_allowed=False`.
  - **R5–R8 (`sys33_yield_eval.py`):** Strict consecutive 2-year average (`origin - 3` and `origin - 2` both present) now scores `270/430` rows (`99` in 2023, `171` in 2024) and reports the `160` excluded rows separately (`134` non-consecutive + `22` single-season in 2023; `4` single-season in 2024). Snapshot now includes `lag_ha` + all `1,404` training rows (`snapshot_sha256: 46fd6829bc211708808ce2e106dcffd9bcbb719d4f7778e5de2288a334126ace`). Uncertainty resamples whole regions with paired differences (`model - baseline`), and data-volume buckets are reported per year.
  - **R9 (`b_ml_7_eval.py`):** Separated true `recall_at_k` (`found / len(expected_notes)`) from `hit_rate_at_k` (`found > 0`).
- **Corrected SYS-33 numbers (strict consecutive 2-yr average, whole-region 95% CI, paired diff vs `two_year_avg`):**
  - **2023 (`n=99` strict; `156` excluded):** `two_year_avg` MAE `0.3435` `[0.1990, 0.5008]`, `two_year_lag` `0.3503` (pdiff `+0.0068 [-0.0298, 0.0443]`), `huber_log_resid` `0.3559` (pdiff `+0.0124 [-0.0256, 0.0532]`), `hgb_log_resid` `0.3615`, `ridge_log_resid` `0.3653`.
  - **2024 (`n=171` strict; `4` excluded):** `two_year_lag` `0.2864` (pdiff `-0.0060 [-0.0547, 0.0636]`), `two_year_avg` `0.2925` `[0.2095, 0.3743]`, `huber_log_resid` `0.2984` (pdiff `+0.0059 [-0.0429, 0.0758]`), `hgb_log_resid` `0.3333`, `ridge_log_resid` `0.3560` (pdiff `+0.0636 [+0.0085, +0.1377]`).
  - **Per-year buckets:** 2023 sparse (`n=94`, lag `0.4393` vs huber `0.4572`), 2023 moderate (`n=161`, lag `0.3945` vs huber `0.3859`); 2024 moderate (`n=23`, lag `0.1615` vs huber `0.1684`), 2024 dense (`n=152`, lag `0.2986` vs huber `0.3109`). No trained model beats simple baselines; nothing promoted.
- **Corrected B-ML-7 baseline (`k=5`, `n=50`):** `recall_at_k = 0.30` `[0.18, 0.42]`, `hit_rate_at_k = 0.30` `[0.18, 0.42]`, `mrr_at_k = 0.30`, `zero_hits = 34` (exact_term `0.75`, paraphrase `0.00`, multi_concept `0.00`).
- **Verification:** `.venv312\Scripts\python.exe -m pytest -q tests/test_agriquill_model_card.py research/shadow_timeseries/test_shadow_timeseries.py research/shadow_timeseries/test_sys33_yield_eval.py research/myanmar/tests/test_e21c_audit.py research/tests/test_b_ml_7_retrieval.py` -> **21/21 passed**, Ruff clean on all edited files.


## 2027-01-01 14:38 +06:30 · Map Layers Step 1 — Archive audit & live source check for all 11 Myanmar layers

- **Local archive audit (`~/AgriQillData/data/` & `agriquill/data/`):**
  - `~/AgriQillData/data/validated/crops.csv`: `3,143` rows (15 states/regions, 41 crops, 2017–2024; state/region level, not township/district; `manifest.json` has `licence: null` — redistribution rights unconfirmed).
  - `~/AgriQillData/data/validated/prices.csv`: `22` rows (Union-level CSO paddy prices only; no market town coordinates).
  - `~/AgriQillData/data/validated/events.csv`: `27` rows (2015 World Bank PDNA regional flood damage/loss; no spatial flood-extent polygons).
  - `~/AgriQillData/data/validated/weather.csv`: `341` rows (monthly station temp/rain from CSO `2371`).
  - `agriquill/data/` already contains pure-Python readers/data: `chirps.py` (CHIRPS v2.0 COG byte-range + SPI-3), `soil.py` (SoilGrids 2.0 REST), `flood.py` (GloFAS v4 via Open-Meteo), `mm_rivers.json`, `regions_snapshot.json`, `farm_sites.json`, and `config.py` has `crop_calendar_endpoint` (`https://api-cropcalendar.apps.fao.org/api/v1`).
- **Installed packages in `.venv312`:** `httpx`, `PIL`, `numpy`, `pandas` are installed; `shapely`, `pyproj`, `rasterio`, `fiona`, `osmium`, `geopandas` are **not** installed. (Pure-Python + `httpx` works for Overpass/GeoJSON/CSV/COG layers; raster polygonization layers may need approval for a GIS package or pure-Python grid/point aggregation.)
- **Live HTTP/API & licence verification (1 req/s, no large downloads):**

| Order | Layer | Verified URL / Endpoint | Live Status | Licence | Myanmar Coverage & Resolution | Est. Size | Local / Readiness |
|---|---|---|---|---|---|---|---|
| 1 | `canals` | Overpass API `https://overpass-api.de/api/interpreter` (status `200`, `2027-01-01T07:56:50Z`) & Geofabrik `https://download.geofabrik.de/asia/myanmar/myanmar-261231.osm.pbf` (`200`) | **Ready** | **ODbL 1.0** (OSM) | Full Myanmar (`waterway=canal,drain,ditch`), vector lines | Overpass JSON ~2–10 MB (Geofabrik PBF `277.45 MB`) | **Ready** — buildable with `httpx` only (zero new packages). |
| 1 | `water_points` | Overpass API (OSM `waterway=dam`, `water=reservoir`, `man_made=pumping_station`) + Global Dam Watch (GDW v1.0, `https://www.globaldamwatch.org`) | **Ready (OSM)** / **GRanD v1.3 BLOCKED** | OSM **ODbL 1.0**; **GRanD v1.3 is non-commercial only (BLOCKED)**; GDW v1.0 is **CC BY 4.0** | Full Myanmar points/centroids | Overpass JSON <5 MB; GDW global zip ~50–150 MB | Do NOT use GRanD v1.3; use OSM + GDW v1.0 as second source. |
| 1 | `markets` | HDX CKAN API `https://data.humdata.org/api/3/action/package_show?id=wfp-food-prices-for-myanmar` (`200` JSON) -> `wfp_food_prices_mmr.csv` + `wfp_markets_mmr.csv` | **Ready (via CKAN API; direct scrape hit 202 WAF)** | **CC BY-IGO** | Myanmar WFP market towns with lat/lon, commodity, unit, date, price | `7.58 MB` (prices) + `15.4 KB` (markets) | Archive `prices.csv` is Union-only; WFP HDX gives town-level markets. |
| 1 | `flood` | JRC Catalogue `https://data.jrc.ec.europa.eu/dataset/jrc-floods-floodmapgl_rp100y-tif` -> redirected to `temporary-unavailability-services_en` | **Temporarily unavailable (JRC)**; GloFAS/Open-Meteo + `mm_rivers.json` available | JRC **CC BY 4.0**; GloFAS **CC BY 4.0** | JRC 90 m river flood hazard (global incl. Myanmar); GloFAS 0.05° | JRC Myanmar tiles ~50–200 MB | Re-check JRC mirror (Source Cooperative) or use GloFAS return-period cells + note JRC outage. |
| 2 | `soil` | ISRIC SoilGrids 2.0 WRB WCS `https://maps.isric.org/mapserv?map=/map/wrb.map&SERVICE=WCS&VERSION=2.0.1&REQUEST=GetCapabilities` (`200`) & REST API (`agriquill/data/soil.py`) | **Ready** | **CC BY 4.0** (ISRIC) | Full Myanmar, 250 m WRB `MostProbable` class + class probabilities | Myanmar WCS cutout ~20–80 MB | `agriquill/data/soil.py` already queries SoilGrids; WCS/WebDAV gives WRB classes. |
| 2 | `drought` | CHIRPS v2.0 `https://data.chc.ucsb.edu/products/CHIRPS-2.0` via existing `agriquill/data/chirps.py` (note `/global_monthly/cogs/` & `/tifs/` returned `404`; `chirps.py` uses daily/pentad/monthly paths in `config.py`) | **Ready (via `chirps.py`)** | **Public Domain (CC0 / UCSB CHC)** | Full Myanmar, 0.05° (~5.5 km), 3-month SPI | Byte-range reads <20 MB | Reuse `agriquill/data/chirps.py` + township centroids/polygons. |
| 2 | `rice` | Zenodo NESEA-Rice10 `https://zenodo.org/api/records/5645344` (`200` JSON) | **Ready** | **CC BY 4.0** | 10 m annual paddy rice (2017–2019), 5°×5° tiles (`2017_2019Y_15_20N_90_95E.zip`, etc.) | Total `1.50 GB` (241 files); Myanmar ~8–12 tiles (<400 MB) | Needs raster-to-grid/vector aggregation (10 m raw pixels cannot fit 3 MB GeoJSON without aggregation to e.g. 1–5 km cells or township %). |
| 2 | `rice_calendar` | RiceAtlas (IRRI, Harvard Dataverse `doi:10.7910/DVN/JE6R2R` — hit `429` rate limit on burst) + FAO Crop Calendar API (`https://api-cropcalendar.apps.fao.org/api/v1`) | **Partial (Dataverse 429; retry slowly or use FAO API)** | RiceAtlas **CC BY 4.0**; FAO open terms | Subnational Myanmar planting/harvest windows by season | <20 MB | Must state in `limits`: typical calendar months, not live field stage. |
| 2 | `crops` | MapSPAM 2020 (IFPRI, Harvard Dataverse `doi:10.7910/DVN/SWDTWT` — hit `429` rate limit) + local CSO `~/AgriQillData/data/validated/crops.csv` | **Partial (CSO is state/region-only & licence unconfirmed; MapSPAM 429)** | MapSPAM **CC BY 4.0**; CSO reuse licence **unconfirmed (`null`)** | MapSPAM 5-arcmin (~10 km) grid; CSO 15 states/regions | MapSPAM country CSV/GeoTIFF ~10–100 MB (global >1 GB) | Must state in `limits`: district/grid crop area does not identify individual fields. |
| 3 | `facilities` | WMO OSCAR/Surface REST `https://oscar.wmo.int/surface/rest/api/search/station?territoryName=MMR` (`200`, **82 stations**, `60 KB`) + Overpass API (OSM `craft=agricultural_engines`/`industrial=rice_mill`/`building=warehouse`) | **Ready** | WMO **CC BY 4.0**; OSM **ODbL 1.0** | Full Myanmar (82 WMO stations + mapped OSM mills/warehouses) | <5 MB total | **Ready** — pure `httpx` JSON, zero new packages. |
| 3 | `livestock` | FAO GLW 4 (Harvard Dataverse, 5-arcmin ~10 km GeoTIFFs by species) | **Needs Dataverse retry (429)** | **CC BY 4.0** (FAO) | Full Myanmar, ~10 km grid (cattle, buffalo, pigs, chickens, ducks, goats, sheep) | ~50–300 MB per species (global bundle >1 GB; stay <2 GB) | No CSO livestock table in `~/AgriQillData/data/validated/`. |


## 2027-01-01 14:42 +06:30 · Map Layers Step 2 — `canals` (Myanmar OSM `waterway=canal`)

- **Delivered & committed paths (exact paths only, no push):**
  - `AgroGuard-Unified/backend/agriquill/research/map_layers/build_canals.py`
  - `AgroGuard-Unified/backend/agriquill/research/map_layers/canals.geojson`
  - `AgroGuard-Unified/backend/agriquill/research/map_layers/manifest.json`
  - `AgroGuard-Unified/backend/agriquill/research/map_layers/tests/test_map_layers.py`
  - `.collaboration/ANTIGRAVITY.md`
- **Raw file (outside repo):** `~/AgriQillData/data/raw/map_layers/canals_osm_raw.json` (`sha256_raw: fc2ac445dcacf4a401171d56d496d4f993c6c55cadf25a2902a417a34a4c833f`, OSM `timestamp_osm_base: 2027-01-01T08:02:57Z`).
- **Exact commands run:**
  - `.venv312\Scripts\python.exe -B research/map_layers/build_canals.py --fetch`
  - `.venv312\Scripts\python.exe -B research/map_layers/build_canals.py`
  - `.venv312\Scripts\ruff.exe check research/map_layers/build_canals.py research/map_layers/tests/test_map_layers.py` (`All checks passed!`)
  - `.venv312\Scripts\python.exe -m pytest -q research/map_layers/tests/test_map_layers.py --tb=short` (**3/3 passed**)
- **Counts, size & simplification:**
  - `features = 7,715` positive-length `LineString`s (14 degenerate zero-length ways from 7,729 raw ways collapsed at 5-decimal rounding and were dropped).
  - `nulls = 0` (on `value`; all features have `value = "canal"`, `unit = "osm_tag"`, `null_reason = null`). `107` carry `name`, `33` carry `name_my`, `639` carry `usage`.
  - Output size: `2,948,034` bytes (`2.81 MB` ≤ `3 MB`), `sha256_output: f9c67167f1c37785733571fc4e9484380a53b3b54bd2a2e50d50af00d2f5656b` (identical across two independent builds from the saved raw file).
  - Simplification: pure-Python metre-space Douglas-Peucker at `20 m` tolerance (`172,035` -> `39,460` points); total length `11,249.74 km` -> `11,183.37 km` (`0.5900%` change ≤ `1.0%`).
  - Bounds & outliers: `0` features outside Myanmar bounding box; median length `510.0 m`; longest canals are `53.67 km` (`osm_way_109853102`, `ရေဦးတူးမြောင်း`), `47.26 km` (`osm_way_361553060`), and `37.71 km` (`osm_way_40351641`, `Sedawgyi Main Channel`); `513` short segments `<10 m` (kept, not silently deleted).
- **20-feature second-source check (`seed=42`):**
  - **No open-licence non-OSM national irrigation-canal line dataset exists for Myanmar** (`mimu-geonode-myanmar-river-network` on HDX returned an HTML challenge page and maps major rivers rather than minor canals).
  - Cross-checked all 20 random canal midpoints against **Copernicus DEM GLO-90** (Open-Meteo Elevation API): **20/20** sit on physically plausible Myanmar alluvial/agricultural terrain (e.g. `1–7 m` in Ayeyarwady/Bago delta, `98 m` in Mandalay/Kyaukse irrigated plains).
- **Licence & attribution:** `ODbL 1.0 (derived database under the same licence)`; `© OpenStreetMap contributors, ODbL 1.0`.
- **Still unknown / limits:** Volunteer-mapped coverage only (empty areas mean "not mapped", not "no canals"); main vs side canals are not inferred; `waterway=drain` (965 lines) and `waterway=ditch` (2,767 lines) are excluded; canal operational status (active vs silted/dry) is unknown. **Stopped here awaiting Claude's format review.**


## 2027-01-01 15:32 +06:30 · Map Layers Step 2a — `water_points` (Myanmar OSM dams, reservoirs & pumping stations)

- **Delivered & committed paths (exact paths only, no push):**
  - `AgroGuard-Unified/backend/agriquill/research/map_layers/build_water_points.py`
  - `AgroGuard-Unified/backend/agriquill/research/map_layers/water_points.geojson`
  - `AgroGuard-Unified/backend/agriquill/research/map_layers/manifest.json`
  - `AgroGuard-Unified/backend/agriquill/research/map_layers/tests/test_map_layers.py`
  - `.collaboration/ANTIGRAVITY.md`
- **Raw files (outside repo):**
  - `~/AgriQillData/data/raw/map_layers/water_points_osm_raw.json` (`sha256_raw: c33d41fd471c5fc5ac6445f79adb14830c055c378d3b6764e774b8525ee9ffb5`, OSM `timestamp_osm_base: 2027-01-01T08:56:04Z`).
  - Second source (outside repo): `~/AgriQillData/data/raw/map_layers/GDW_v1_0_shp.zip` (Global Dam Watch v1.0, Lehner et al. 2024 *Scientific Data* 11:1069, DOI `10.6084/m9.figshare.25988293`, CC BY 4.0; GRanD v1.3 was NOT used).
- **Exact commands run:**
  - `.venv312\Scripts\python.exe -B research/map_layers/build_water_points.py --fetch`
  - `.venv312\Scripts\ruff.exe check research/map_layers/build_water_points.py research/map_layers/tests/test_map_layers.py` (`All checks passed!`)
  - `.venv312\Scripts\python.exe -m pytest -q research/map_layers/tests/test_map_layers.py --tb=short` (**6/6 passed**, including `canals` + `water_points` and two-build identical SHA-256).
- **Counts, size & checksums:**
  - `features = 2,099` WGS84 `Point`s (`dam = 613`, `reservoir = 1,427`, `pumping_station = 59`; `384` with `name`, `144` with `name_my`; `0` outside Myanmar bounds).
  - `nulls = 0` (on `value`; all features carry `unit = "osm_tag"`, `null_reason = null`).
  - Output size: `605,201` bytes (`0.58 MB` ≤ `3 MB`), `sha256_output: cb424756fdcb40b89b2af06857553ebdb3843f5efca0a74498d2ac37c5a6ef69` (identical across two builds from raw).
- **Second-source comparison (Global Dam Watch v1.0, CC BY 4.0):**
  - GDW v1.0 lists `125` major barriers in Myanmar.
  - **20 random OSM `dam`/`reservoir` features (`seed=42`):** `0/20` matched GDW v1.0 within 2 km and `1/20` within 5 km (OSM includes ~2,040 small local village tanks/weirs/reservoirs that are below GDW's large-dam threshold).
  - **Reverse check:** `93/125` (74.4%) of GDW v1.0's major Myanmar dams match an OSM `dam`/`reservoir` within 2 km.
  - **Pumping stations (`59`):** no second source.
- **Licence & attribution:** `ODbL 1.0 (derived database under the same licence)`; `© OpenStreetMap contributors, ODbL 1.0`.
- **Still unknown / limits:** Volunteer-mapped coverage only ("not mapped" ≠ "none present"); rural pumping stations are heavily under-mapped; reservoir capacity, dam height, and live operational status are unknown.


## 2027-01-01 15:36 +06:30 · Map Layers Step 2b — `markets` (Myanmar WFP Food Prices via HDX)

- **Delivered & committed paths (exact paths only, no push):**
  - `AgroGuard-Unified/backend/agriquill/research/map_layers/build_markets.py`
  - `AgroGuard-Unified/backend/agriquill/research/map_layers/markets.geojson`
  - `AgroGuard-Unified/backend/agriquill/research/map_layers/manifest.json`
  - `AgroGuard-Unified/backend/agriquill/research/map_layers/tests/test_map_layers.py`
  - `.collaboration/ANTIGRAVITY.md`
- **Raw files (outside repo):**
  - `~/AgriQillData/data/raw/map_layers/wfp_markets_mmr.csv` (`15,769` bytes)
  - `~/AgriQillData/data/raw/map_layers/wfp_food_prices_mmr.csv` (`7,943,449` bytes)
  - Combined `sha256_raw: 16962651dd35681eefbf3238e40ee0a474b9cb4c22c1c5f480801a4e7f4e8d62`
- **Exact commands run:**
  - `.venv312\Scripts\python.exe -B research/map_layers/build_markets.py`
  - `.venv312\Scripts\ruff.exe check research/map_layers/build_markets.py research/map_layers/tests/test_map_layers.py` (`All checks passed!`)
  - `.venv312\Scripts\python.exe -m pytest -q research/map_layers/tests/test_map_layers.py --tb=short` (**9/9 passed**, covering `canals`, `water_points`, and `markets`, including two-build identical SHA-256).
- **Counts, size, range & outliers:**
  - `features = 317` Myanmar markets (one point per market, `0` dropped for missing coords or out-of-bounds).
  - Single comparable series only: `commodity = "Rice (low quality)"`, `unit = "MMK/kg"`, `currency = "MMK"`, `price_type = "retail"`, `priceflag = "actual"` (`301` markets with a price; `16` markets with `value = null` and explicit `null_reason`).
  - Range & outliers (kept, not deleted): `min = 200.0 MMK/kg` (older 2011 series), `median = 2,209.0 MMK/kg`, `max = 7,333.0 MMK/kg`; `observed` dates span `2011-01-15` to `2026-11-15` depending on when WFP last reported each township.
  - Output size: `118,105` bytes (`0.11 MB` ≤ `3 MB`), `sha256_output: a6c6d9f2ec8d2da93a6c6d4c90278a14cd9083066df6f89f4dd1d6c762b3710d`.
- **Second-source comparison:** **no second source** (no open-licence independent town-level retail rice price dataset exists for Myanmar; local `~/AgriQillData/data/validated/prices.csv` contains only 22 Union-level CSO paddy rows).
- **Licence & attribution:** `CC BY-IGO (Creative Commons Attribution for Intergovernmental Organisations)`; `World Food Programme (WFP) via Humanitarian Data Exchange (HDX), CC BY-IGO`.
- **Still unknown / limits:** Latest observation dates differ across markets (always display `observed` alongside price); only one commodity/unit/price_type is mapped so series are never mixed; Burmese market names (`name_my`) are not provided by WFP.
