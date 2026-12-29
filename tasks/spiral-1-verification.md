# Spiral 1 verification · 28 December 2026

> Historical run. See the [29 December follow-up](spiral-1-decisions.md) for current counts and regenerated access evidence. The original CSV snapshots remain available at commit cc85899.

**Keep Spiral 1 open.** Codex checked the local Windows build on branch `codex/agriqill-workflows`, implementation `306f39a` over `85c5671`. No deployment, trade, model promotion or physical trial. The [27 December failure report](spiral-1-results.md) records the original regression.

The final production build has field shell version `a696471f3e7df71540a86afca83f0eed239ea02e557bf038eb3b42b0e6840866`. Startup layout captures used `3fc1953f58a155f146ca29dce1f21293f82e4151b1a12eaaa2e519277c6e6ee0` before the buyer conflict message changed. Codex reviewed synthetic evidence from 19:50 onward, Myanmar local time. Chrome on Windows used Playwright with Vite preview 15180 and a temporary production-mode Uvicorn fixture on 18110. Repeated stock races used 15183 and 18113. No real users or physical devices were involved.

## What passed and where to inspect it

| Card | Expected result and observed evidence | Boundary |
|---|---|---|
| 01 | Hold A, save B. The old receiver saw only 2 cm. The new receiver saw 2 then 3 cm with IDs `q_9116f355-5a35-49a3-ac0f-50b4171a7873` and `q_4bc322b1-c85c-496f-a78b-219224effb55`. The former quota failure cleared 4 cm. Repeats kept 4 and the file and allowed a single retry. The former 8,000 kg allocation now stops at 4,000 kg. | The ordered reply and partial wind tests use controlled browser responses. The stock races below used the real local API. |
| R1 | Two assigned growers, unlinked, ambiguous and public-only fixtures, buyer and IT were checked in `test_agriquill_farm_access.py`. The [IT history](evidence/spiral-1/it-revision.png) recorded revocation at revision 2 and restoration at 3 with actor and reason. [Old 9 cm draft](evidence/spiral-1/revoked-draft.png) held. Only 10 cm reached the receiver under revision 3, including clean repeat `q_3861f365-204b-4088-9f8a-fc7e06f32786`. | Local access codes. Federated identities and business delegation remain separate. |
| R2 | [Guard evidence](evidence/guard-checks.csv) maps 706 calls to 548 distinct cases. All 158 signed-out methods plus all operations using both a revoked stamp and the same stale stamp under another identity were exercised. Also tested 60 farmer, 141 buyer and 31 IT requests. Expected statuses matched 531 forbidden, 154 unauthorized, 20 success, one missing claim target. | Exact public health and enabled flag, error field sets, identity scope and unchanged SQLite change counts and ledger size. No private records were returned to signed-out users. Unknown producer claim does not test a real claim. Permitted projections, audit purposes and per-resource device replay remain open. |
| R3 | Ann could only open farm A despite the URL requesting B and story mode. Ben saw no Ann draft. Buyer opened procurement with no map code. IT could open the original map. A demo link now opens the synthetic example without private requests. | The history, company-switch and saved parcel combinations still require separate coverage. |
| 07 | Before retry there were no private requests in the held-session test. A 503 offered retry, one retry opened the field and a 401 returned to sign-in. Unlinked and conflicting assignments reached FARM-ACCESS. | Explicit late-reply racing and the remaining device interactions still need evidence. |
| 02 | Two observations survived tab restart. After switching away and back, 5 and 6 cm arrived once under Ann with distinct IDs, independent latest read 6. `captureReceipts.test.ts` preserved decision v2 after a v1 acknowledgement. | The latter is a local settlement test. Keep a changed decision in flight through reconnect as an integrated case. |
| 03 | [Quota failure](evidence/spiral-1/quota.png) preserved value and attachment with no saved status. After freeing storage and removing the optional photo the retry sent 4 once. [Partial rejection](evidence/spiral-1/correction.png) preserved wind 5 after restart. Correcting to 4 sent wind only, same timestamp and a new ID. An independent 8 cm reading succeeded during a held 7 cm photo. | Forced quota error and partial response, genuine local binary upload. Physical storage exhaustion remains untested. |

### Simultaneous stock allocation

Each fresh store used one grower, distinct buyers Bao and Bea, 5,000 kg rice, and two 4,000 kg offers. The test held both browser requests at a barrier and released them together. IT listing creation returned 403. One winner returned 200, its retry returned 200, and the [losing buyer saw a refusal](evidence/spiral-1/stock-conflict.png) after 409 with refreshed selectable false. After each fixture stopped, Codex closed pooled database connections, read listings and offers again, and checked the selected ID and residual quantity.

| Listing | Only selected offer | Refused offer | Selected kg | Remaining kg |
|---|---|---|---:|---:|
| lst-3a6dba3179dc | off-10ee83c1932a | off-2fe03f302577 | 4,000 | 1,000 |
| lst-3d5c2efdd91e | off-2d0a8abd4342 | off-955aa2ebd7fb | 4,000 | 1,000 |

The browser regression checks both customers and the grower. Separate `test_field_stock_gate.py` tests exercise concurrent processes, rollback, relisting, delivery, historical deficits and source migration. The production market remains outside this verification.

### Storage and workers

- SYS-01 and SYS-03 remain in progress. Stale submission denial, shared-device switching and offline reopen passed in Chrome. The service worker cached 26 resources without private API routes or admin map bundles. Hardware, full private access review and a real elapsed interval remain outstanding.
- SYS-02 forced legacy import interruption. The source IDs `old-one` and `old-two` remained recoverable. Exactly those two records were held for ownership review after two restarts.
- SYS-04 and SYS-05 in `test_agriquill_telemetry.py` preserved concurrent manual and radio readings of 2, 3 and −9 cm, deduplicated a radio replay, refused conflicting content and recovered one receipt after a lost response. Aborting the worker insertion left zero receipts, readings and ledger effects.
- SYS-06 verified the owner, receipt, binary content digest, rejected corrupt continuation, and recovered the final receipt after reopening without duplicating evidence. SYS-07 exercised worker exit before and after audit append, claim expiry and terminal review. These tests cover the local transactional store and worker only.
- [90 saved records](evidence/spiral-1/offline-90.png), [expired access](evidence/spiral-1/offline-expired.png) and [reconnected account](evidence/spiral-1/offline-recovered.png) show one emulated device. The test used 30 small photos, three tab restarts and a clock jump. A suspended open tab and a cold reload both locked without deleting entries. All 90 original IDs and 30 attachment IDs matched after retry. The final local run took 14,839 ms from reconnect through verification. Older unowned drafts remained separate. This does not establish the 72-hour or concurrent recovery targets.

## Screens and performance

[Screen directory](evidence/spiral-1) · [English sign-in](evidence/spiral-1/P-en-signin.png) · [Burmese sign-in](evidence/spiral-1/P-my-signin.png) · [Farm](evidence/spiral-1/P-en-field.png) · [Burmese farm](evidence/spiral-1/P-my-field.png)

For UX-01 conditions 1–3 use the opening, signin and outage captures respectively. UX-02 conditions 1–3 use field, conflict and unlinked. UX-03 condition 2 used the unauthorized story and farm B deep link and landed on the field. File names begin with profile and language. Progress appeared while the 2.5 second hold was active. Retry time ends at the visible depth input, including browser automation. These are individual measurements in ms.

| Profile | English progress / retry | Burmese progress / retry |
|---|---:|---:|
| P · 360 × 800 touch | 527 / 980 | 391 / 1,004 |
| T · 768 × 1024 then rotate with 7 cm entered | 401 / 936 | 384 / 961 |
| K · 1440 × 900 keyboard | 550 / 1,037 | 350 / 1,002 |
| Z · 640 × 400 CSS pixels at scale 2 | 454 / 994 | 483 / 1,147 |

The English P and K startup cases include checks for horizontal overflow, translated status and recovery, private requests, visible keyboard focus or touch action. T kept the selected plot, focus and 7 cm through rotation. Z tested reflow, not native browser zoom. Keep incomplete profile checks and all Burmese comprehension reviews open. UX-04 and UX-06 through UX-10 have partial related browser evidence at other sizes. UX-09 condition 2 needs actual elapsed time.

The 16 JavaScript and CSS files referenced by the initial HTML total 372,931 bytes compressed individually with gzip, excluding images, fonts and optional chunks. The largest was the translation bundle at 236,213 bytes. The connected scenario ran 40 warm switches at each width with p95 of 73, 67 and 68 ms at 1440, 876 and 375 px respectively. These measure automation to visible target, not field INP. No production latency claim.

### Cold startup budget

[20 fresh Chrome contexts](evidence/spiral-1/startup.json) on a 375 × 812 emulated touch viewport used the final preview, 4 Mbps down, 1 Mbps up, 120 ms configured latency, no CPU throttle and blocked external HTTPS. The 15th ordered sample gave **1,645 ms p75 to visible sign-in inputs** and **996 ms p75 from form submit to the enabled plot**. Both met the 2,500 and 2,000 ms targets on this one English lab profile. The corrected harness required a successful identity response, farm A heading and enabled plot inside the assigned field list. It tapped the plot and checked the depth input on every run. An early timing that could match the signed-out example plot was discarded. This test-only correction supersedes the initial timing script in `306f39a`.

The screenshot helper removes the mask only when the access field is empty. The two phone sign-ins were visually reviewed and all eight sign-in captures had zero exact magenta samples on a 5 px grid. The field's secondary text against its background measured 5.22:1 light and 7.27:1 dark using Zovo. This covers two color pairs only.

## Verification and remaining work

- Backend full pytest returned 1,016 passing. An independent focused rerun returned 44 passing across the farm access, telemetry and stock gate modules. Ruff passed on the changed Python files. Pytest emitted a future asyncio loop-scope warning on the repeat.
- The production build, TypeScript, 882 farm unit checks, 9 provider integration checks, the separately invoked network acceptance case, and the connected scenario passed. Provider results concern public test coordinates only. No model accuracy or agronomy validation follows.
- Run `tasks/check_role_guards.py` with the backend Python environment from the repository root. Run `python tasks/verify_spiral.py --live` with the fixture on port 18110. It checks 158 operations on 144 paths and register integrity only. Use `python -m tests.field_capture_server --port 18110` from the backend and set `AGRIQUILL_API_TARGET` for a production web preview. Point `AQ_URL` at the local preview with the trailing `/farmsim/`. Set `AQ_EVIDENCE` to an isolated output folder. Run the Node scripts under `tests/farm-simulation`. Use market disabled for fieldRecovery, fieldOffline and fieldBudget. Restart with `--market` for stockConflict, buyerProcurement and fieldAssignment. Use fresh stores when repeating races. The connected scenario requires the synthetic IT fixture. Do not point this suite at real accounts.
- Spiral 1 has 407 passed, 244 in progress, 406 open and 8 blocked out of 1,065. Each open row remains a requirement. Unverified actor cases include permitted IT projections, audit records, tenant-owned resources and positive operations after account switching. The next browser work covers back navigation, late replies, interrupted decision changes, company switching and the remaining screen combinations. No result from a different viewport was promoted to a matching device pass.
- The physical 72-hour run, 500 simultaneous reconnecting phones and 100 sensor workload have no physical evidence here. The required backlog is 45,000 records and 15,000 photos before sensor traffic, averaging at least 25 records/s and 0.695 photos/s to clear within 30 minutes and 6 hours respectively, excluding verified downtime. Real photo sizes, device storage pressure and upload capacity still matter. Native speaker review and actual-device behavior require independent observation. Do not advance to Spiral 2.
