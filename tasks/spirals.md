# AgriQill Farm Sim | Build and verify in six spirals

[Main plan](plan.md) · [Observed failures](review.md) · [Delivery cards](todo.md) · [Data flow](system-design.md) · [Impact examples](impact.md)

**First outcome.** A farmer signs in, saves two field observations while the network is slow, closes the app and recovers both on the correct farm. A different account using the same device cannot see them. A farmer can reach the form without loading the country map.

Keep every spiral in a closed environment. Use invented farms, buyers and orders. Disable external dispatch, publication, real sales, funds transfer and model promotion. A working rehearsal proves software behavior only. Leave real-world claims unverified until supported independently.

## How to run each spiral

1. **Choose one costly mistake.** Identify the person, the decision, the relevant record and the measurable harm. Use the [current evidence](review.md) as the starting point. Repeat the claim on the current revision before treating it as a current defect.
2. **Compare options.** Prefer the smallest change that fixes the cause for every caller. Write a failing test first for an existing bug. For new behavior, capture a fixture, expected state and a clear failure condition.
3. **Build one complete path.** Follow the action from the screen through authorization, persistence and worker effects to the next screen. Record which operation can acknowledge success and which evidence is still missing.
4. **Break and recover it.** Exercise duplicate, delayed, missing and conflicting inputs. Restart the relevant process. Read back the stored result with another authorized session. Test the failure path under the other roles.
5. **Review and repeat.** Compare the complete journey with the original evidence. Add every discovered regression to the owning case. Repeat until the closure conditions hold. Start the next spiral with the earlier tests still running.

## Sequence

| Spiral | Cards in dependency order | First integration proof | Risk that sends work back |
|---|---|---|---|
| 1 · Account and capture | 01, R1, R2, R3, 07, 02, 03 | Hold the reply to A while saving B. Restart, retry and switch accounts. Two receipts, two distinct observations and no disclosure. | Blank session, farm inferred from the map, false save, lost edit or exposed draft. |
| 2 · Continuity and stock | 04, 05, 06, 08, 09, 10 | Restore the correct parcel after navigation. Race two synthetic orders against one verified 5,000 kg lot. | Different farm in the header and order, disabled market still accessed, overselling or silent partial acceptance. |
| 3 · Field decisions | 17, 18, F1, F2, 19, 20, 21 | Replay a stale reading alongside a new tube check. Explain the next action, then compare rice and fish with missing costs and undo. | Missing appears as zero, local wording reverses meaning, simulated data becomes measured or a restriction disappears. |
| 4 · Harvest to payment | 11, 12, 13, 14, 15, 16, 22 | Replace the synthetic lot with a recorded test harvest. Cancel a buyer, compare the optional fallback, receive a partial shipment and reconcile balances. | Unverified grade, hidden freight, duplicate stock, involuntary listing or disputed funds shown as paid. |
| 5 · IT and national reports | 23, N1, N2, N3, N4, N5 | Trace a late correction from farm to country. Investigate missing devices, restore a failed host and reverse a broken update. | Duplicate output, forecast leakage, official GDP overwritten, untraceable access or unverified recovery. |
| 6 · Whole-system review | 24 | Run all three roles on one synthetic season. Run again after upgrade, interruption and rollback. Compare clean and upgraded stores. | Any earlier gate fails, evidence cannot be reproduced or a limitation is concealed. |

Start each spiral with a small fixture. A later dependency can use a recorded test double only if it is labelled and replaced by an integrated test when available. For example, stock tests in spiral 2 require no live harvest. Spiral 4 must rerun them through harvest release. Start the 72-hour device test early enough to observe real elapsed time.

## First working session

Current results and remaining work: [Spiral 1](spiral-1-decisions.md), [Spirals 2 to 5](spiral-2-5-results.md) · Repeat the register check with `python tasks/verify_spiral.py` from the repository root. Add `--live` when the isolated API is listening on port 18110.

| Work | Evidence to save before moving on |
|---|---|
| E01-A and E01-B | A delayed field response, a full device store and two competing buyers reproduce independently. Keep redacted request IDs, initial and final quantities, and the visible message. |
| ER1-A through ER3-D | Create isolated assignments for two growers, a buyer and IT. Compare the returned farm scope with the screen after sign-in, revocation and a shared-device switch. Record whether the farmer loaded any country data. |
| E07-A through E07-D | Hold the session, expire it and retry after an outage. Capture the first visible response and the first usable role-specific control. |
| E02-A through E03-D and SYS-01 through SYS-07 | Persist A and B, interrupt the first receipt and retry. Store both exact IDs and revisions. Fail an attachment separately. Observe the phone after a cold restart. |
| Independent repeat | Replay the same fixtures on a new store, compare with the old failure traces and run the earlier suites. Keep delayed, rejected and still-pending items distinct. |

## Backlog and evidence

| File | Total items | How to use it |
|---|---:|---|
| [Engineering](engineering.csv) | 136 | Four steps for each of the 34 delivery cards. A and B specify the work. C exercises the full acceptance case. D independently repeats it. |
| [Systems](systems.csv) | 40 | Cross-cutting tasks for offline storage, receipts, worker recovery, cache, inventory, analytics and migration. |
| [Role checks](role-checks.csv) | 915 | Five proposed actor cases for every operation in the [183-row inventory](evidence/api-inventory.csv). Review policy before enabling each private operation. |
| [Journey cases](journey-cases.csv) | 1,152 | 48 journeys × three conditions × four interaction profiles × English and Burmese. Each combination has a separate result. |

**2,243 rows** include 176 delivery and verification tasks plus 2,067 test cases. These counts are a planning aid. They do not measure features, completed work or distinct software defects. Use parameterized tests for related cases. The original cards, OFF, DASH and DB checks are parent acceptance criteria and are excluded from the count.

Filter by spiral, then parent. A parent dependency such as 03 means all applicable work under card 03 must pass. The explicit row dependency identifies what can start next. Run systems work as soon as its row dependencies pass, before closing the owning spiral. Prior spirals must be green. Keep any issue that blocks a later proof visible in both places.

For role checks, match method and path before reusing an ID. Inventory order reflects the original snapshot. Treat every rule as a proposed boundary to verify in an isolated fixture. Preserve legitimate narrower permissions. Do not grant membership, approval or signing ability based on a role label. Only an actual documented entitlement allows an action. Keep unclassified private operations closed. Include gateway and device identities separately in SYS-04 and SYS-14.

For screen checks, cover narrow touch, rotation, keyboard and zoom. A translated string that fits can still be wrong. Local reviewers must be able to explain the action, plot, timing and uncertainty. Retain the verified neutral wording when a regional variant fails. Never replace a safety restriction with generated advice.

## Closure rules

- Move a row from Open to In progress, then Pass, Fail or Blocked. A pass requires a link to the build revision, fixture, environment, expected and actual results, time, reviewer and redacted evidence. A skipped test remains open. A failed case reopens dependent results affected by the change.
- Require an uninterrupted replay and a fault-injected replay for each affected workflow. Repeat from a clean store. Hardware, elapsed time and human comprehension require their own evidence. Simulated time and desktop mobile emulation cannot establish those outcomes.
- Verify [startup and interaction budgets](review.md) separately from offline recovery. Compare equivalent sessions, languages and screen profiles. The original three runs cannot establish production percentiles.
- Require zero lost acknowledged items, wrong-farm disclosures, duplicate effects, negative availability or undisclosed simulated results. Check sales by accepted kg and settled amounts. Confirm no field advice follows from stale or unsupported data.
- Test 72 hours offline with 500 reconnecting phones and 100 sensors. Keep the [deadline and outage rules](system-design.md#overlapping-outages) visible. Test the [four dashboard limits](system-design.md#report-timing) and [one-hour host recovery](system-design.md#server-failure) independently.
- Close a spiral only after the applicable tasks and earlier regression cases pass. At the final review, resolve every open defect, verify role boundaries against the current operation inventory and document any untested capability. An unverified requirement stays blocked. No production change follows automatically.
