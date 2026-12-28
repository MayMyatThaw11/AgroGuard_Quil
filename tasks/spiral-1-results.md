> Historical record from 27 December. The stock failure below was reproduced on the earlier revision. See [current verification](spiral-1-verification.md) for the fix and new results.

# Spiral 1 | Account access and field capture

**Keep Spiral 1 open and sales disabled.** The local app now preserves two observations across a lost connection, a closed tab and a change of user. Account reassignment still needs a durable history. The separate stock check reproduced a 3,000 kg shortfall in temporary storage.

**E01-C failed.** At 23:08 local time the [stock regression](../AgroGuard-Unified/backend/agriquill/tests/test_field_stock_gate.py) created one synthetic 5,000 kg tomato listing, two processor orders and two distinct 4,000 kg offers. Even sequential selections persisted 8,000 kg after the storage connections reopened. The required result is one 4,000 kg selection, an explicit refusal and 1,000 kg left. The current selection transaction checks the individual offer. It does not reserve against the shared lot. Cards 06 and 11 must reconcile existing commitments, serialize changes against the same lot across purchase paths and rerun with simultaneous buyers. No actual purchase occurred.

[Plan](plan.md) · [Work cards](todo.md) · [Engineering register](engineering.csv) · [Systems register](systems.csv) · [Access matrix](role-checks.csv) · [Journey matrix](journey-cases.csv)

## What the tests showed

Run on 27 December 2026, Windows, Chrome, Node 24, Python 3.12, working tree based on `028b379`. The production build at 23:04 local time used field cache version `bb1cb81662b85af82fb0c8e02b7307a249ed46e7ebf6cc12987fc53a2823b5d8`. Codex ran and reviewed the tests. No independent human or farmer review has been recorded. All people, device IDs, farms and measurements were test fixtures. The API used temporary SQLite storage and a deliberately unavailable weather provider. The market and background job timers were disabled.

| Case | Expected and observed result | Limits |
|---|---|---|
| E07-A/B/C · startup | Held the first session reply for 2.5 s. Visible progress at 339 ms in English and 277 ms in Burmese. No private API calls before retry. A 503 offered retry. One retry opened the assigned plot and input in 924 ms and 888 ms respectively. A later 401 cleared enrollment and opened sign-in. | Single desktop Chrome observations at 360 × 800 with touch emulation. The script measures when the control was found, including automation overhead. No network percentile or language comprehension claim. |
| ER1-A, ER2-B, ER3-A/B/C · scope | The URL requested farm B and story mode. Ann got farm A only. Ben got farm B. A buyer saw a closed market. An unlinked account got a recovery screen. These sessions loaded no full map bundle. Direct tests denied cross-farm plot and monitoring reads and denied national routes to explicit farmer and buyer accounts. Reassigning the configured farm or removing the code denied the old capture route. | Two named fixture farms. This covers a subset of the 770 proposed role cases. Buyer purchasing, IT delegation, proxy credentials, all legacy roles and account reuse still need coverage. |
| E01-A, E02-A/B/C · delayed receipt | Before the change only the 2 cm request reached the receiver. With the first reply held, 2 and 3 cm now travel with distinct IDs. A late decision receipt cannot remove a replacement decision in the local store. | Browser receiver mocked for response ordering. The decision check exercises local settlement only. No claim of end-to-end decision idempotency. |
| E01-B, E03-A/B/C · storage and partial acceptance | Injected quota failure previously cleared 4 cm. The input now retains 4 and shows an error. A test receiver accepted 7 cm and rejected wind. Reopening retained wind 5 and its reason. Correcting to 4 sent only wind with the original observation time and a new ID. | Injected browser failure and partial result. Repeat on a full physical phone with a photo. The separate 8,000 kg over-allocation in the [baseline](review.md) remains unresolved. |
| SYS-02/03 · offline recovery | Chrome initially reopened to a stalled loader. A cache lookup using the same path as installation fixed the miss. With weather unavailable, two entries of 5 and 6 cm survived closing the tab and opening a new tab offline. After sign-out Ben saw no pending work and sent none. Ann signed back in and received two distinct receipts. The queue emptied. A separate API read returned 6 cm. | Same browser profile, 375 × 812. The worker cached 27 shell and asset URLs. No API responses in Cache Storage. Plot identifiers and sign-in state use local storage. The queue uses IndexedDB. Neither constitutes encrypted device isolation. A closed tab is different from a phone reboot. |
| SYS-04/05/07 · persistence | Two manual observations and a radio reading at the same second survived. Retrying an identical submission returned its receipt. Changing its content gave 409. Simulated interruption after the audit append, reopening storage and running recovery twice produced one reading and one audit entry. | This covers the new keyed manual path and a radio fixture. It does not prove all gateway deduplication, a crash before commit, a host power loss or a background worker lease. |
| SYS-06 · evidence | The browser held the photo request for 7 cm. The server accepted 8 cm before photo release. The client matched the returned digest and cleared pending work. A mismatched digest remained unacknowledged in a unit test. Retrying the same attachment created one linked audit event. | Separate base64 upload. Resumable binary transfer, interruption mid-file and recovery of orphan files remain open. |
| IT regression | The connected scenario passed replay, benchmark transfer, undo, comparison and navigation. Warm switch p95 was 53, 46 and 54 ms at widths 1440, 876 and 375 respectively, 40 switches per width in the last run. | Local browser observations only. No general speedup, national performance or field outcome inferred. |

**Regression checks.** 993 Python tests passed. Two existing XML truth-value deprecation warnings came from `data/pinksheet.py`. Ruff, TypeScript, the production build, 874 web tests and the four browser scripts below passed. The original sign-in contract test now asserts the account and workspace fields explicitly. The 154 registered operations match the local schema across 141 paths. Added AUTH-153 and AUTH-154 with five actor cases each.

## What remains, in dependency order

1. **01 and R1** — Keep the stock failure visible and record an independent repeat with redacted IDs. Implement an IT link, unlink and reassignment record with an immutable account ID, actor, reason, timestamp and monotonically increasing revision. Today named configuration supplies the assignment and a name-based account identifier. Duplicate names and removal followed by regrant need explicit handling.
2. **SYS-01 and R2** — Bind every queued request and receipt to that revision. Revoke while offline, reassign the device and retry. Quarantine outdated work for owner review, even when the same farm is later restored. Check public demo farms, legacy wildcard and shared credentials, producer tokens, gateway identities, exports, jobs, device ownership and market projections across the full matrix. Keep the IT role separate from trading permission.
3. **R3 and 07** — Repeat through history navigation, another tab, expired enrollment, failed offline installation, an enabled buyer market, and genuine low-end phones. Surface offline readiness and support assisted delivery-location entry. Review Burmese prompts with local speakers. The new buyer screen uses a typed delivery point and shows route endpoints only.
4. **02 and 03** — Test interruption before commit, lost replies and simultaneous tabs. Bind corrections to their original revision on the server. Add durable decision and producer receipts, bounded retries and clear record versus photo counts. Verify the original 4 cm input, photo and every older record survive actual quota exhaustion.
5. **SYS-02 through SYS-07** — Older unowned local-storage rows are preserved with a notice. Add a restartable owner-verified import without automatic replay. Validate cold restart through 72 real hours, phone storage pressure, binary upload resume, media retention, gateway identity, durable worker claims, retry limits and terminal review. Startup replay only repairs pending manual audit entries.
6. **Repeat before advancing** — Run the unchanged and fault-injected cases again from clean storage with independent review. Test 500 phones × 90 manual entries plus 100 sensors × 288 readings, or 73,800 records, and 15,000 photos. Measure 30 minutes for records and six hours for photos. Pause only affected clocks during verified server downtime. Verify dashboard freshness and one-hour database recovery separately. Capacity, Redis, national reports, GDP attribution and commercial impact remain unverified.

The register has **1 failed, 24 in progress and 2,073 open**. No complete card has been signed off. The 1,045 Spiral 1 rows include 28 engineering steps, 7 systems tasks, 770 role cases and 240 journey cases. Focused test success is recorded above. The matrix requires distinct role and screen evidence before sign-off. Keep Spirals 2–6 gated.

## Reproduce in the isolated workspace

Use PowerShell from the repository root. In one terminal start the fixture API.

```powershell
Set-Location AgroGuard-Unified/backend/agriquill
.venv312\Scripts\python.exe -m tests.field_capture_server
```

In another terminal build and start the local preview. Use a new output directory for a clean build.

```powershell
Set-Location AgroGuard-Unified/apps/agroguard-web
$env:AGRIQUILL_API_TARGET = 'http://127.0.0.1:18110'
$out = Join-Path $env:TEMP ('field-check-' + [guid]::NewGuid())
npm run build -- --outDir $out
npm run preview -- --host 127.0.0.1 --port 15174 --strictPort --outDir $out
```

In a third terminal run the verification. The login values below work only against the synthetic server. Close and restart the fixture API to get a fresh temporary store.

```powershell
python tasks/verify_spiral.py --live
Set-Location AgroGuard-Unified/backend/agriquill
.venv312\Scripts\ruff.exe check agriquill tests
.venv312\Scripts\python.exe -m pytest -q -o addopts='' --tb=short
.venv312\Scripts\python.exe -m pytest -s -q -o addopts='' --tb=short tests/test_field_stock_gate.py
Set-Location ../../apps/agroguard-web
npm run typecheck
npm run test:farm-sim
$env:AQ_URL = 'http://127.0.0.1:15174/farmsim/'
$env:AQ_USER = 'Lee'
$env:AQ_PASS = 'fixture-ops'
node tests/farm-simulation/fieldStartup.smoke.mjs
node tests/farm-simulation/fieldCapture.smoke.mjs
node tests/farm-simulation/fieldRecovery.smoke.mjs
node tests/farm-simulation/connectedScenario.smoke.mjs
```

The explicit stock gate is separate from default test discovery and currently exits with a failure. Retain the quantity assertion and run it as part of acceptance until it passes. The standard Python suite alone cannot establish stock correctness.

[Fixture API](../AgroGuard-Unified/backend/agriquill/tests/field_capture_server.py) · [Startup](../AgroGuard-Unified/apps/agroguard-web/tests/farm-simulation/fieldStartup.smoke.mjs) · [Capture](../AgroGuard-Unified/apps/agroguard-web/tests/farm-simulation/fieldCapture.smoke.mjs) · [Recovery](../AgroGuard-Unified/apps/agroguard-web/tests/farm-simulation/fieldRecovery.smoke.mjs) · [Connected scenario](../AgroGuard-Unified/apps/agroguard-web/tests/farm-simulation/connectedScenario.smoke.mjs)
