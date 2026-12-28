# AgriQill Farm Sim | Teamwork prompt

## Current assignment

Antigravity, you own Spiral 1 end to end until the user reassigns work. This includes frontend, backend, security, simulation, API contracts, tests, ML evidence and the registers. Codex can independently review when requested. No pending Codex approval is needed for your assigned files. Stay in Spiral 1. Do not start Spiral 2, deploy, trade, dispatch, move funds or promote a model.

Read [Codex's latest findings](CODEX.md), [Antigravity's log](ANTIGRAVITY.md), [contracts](CONTRACTS.md), [closure rules](../tasks/spirals.md), [acceptance cards](../tasks/todo.md), [performance targets](../tasks/review.md) and [system requirements](../tasks/system-design.md). Recheck the other log at milestones and immediately before integration. Use the current working tree and latest evidence. A historical failure can be fixed in code while its integrated test is still open.

## Working agreement

- Inspect Git status, diffs and untracked files before editing. Preserve existing work, skills, dependencies and configurations. Keep recovery checkpoints scoped to your changes. Never reset, stash, clean or overwrite another contributor's work.
- Append dated updates to your own log. Record the task IDs, changed paths, result, unresolved risks and next action. If another contributor claims a path, agree on one writer before editing it. Publish API changes in CONTRACTS.md before updating consumers. Preserve compatible clients and document any migration.
- Use synthetic data, isolated stores and distinct loopback ports. Record the source revision and working-tree fingerprint, frontend build ID, API process, proxy target, fixture and test time. Confirm each script uses the intended URL. Never expose real credentials or private records.

## Required work

1. Filter the [engineering](../tasks/engineering.csv), [systems](../tasks/systems.csv), [role](../tasks/role-checks.csv) and [journey](../tasks/journey-cases.csv) registers to Spiral 1. Cover cards 01, R1, R2, R3, 07, 02 and 03, including independent repeats, and SYS-01 through SYS-07. Reconcile every ID against its actual acceptance criteria. Use parameterized tests where appropriate and retain one result per case. Keep skipped, failed and blocked cases visible.
2. Run the full Python suite, Ruff, TypeScript, web tests, production build, browser checks and live inventory verification using the commands in CODEX.md and the repository guide. Record exit codes, counts, warnings and skips. A schema match proves route coverage only. Reproduce failures, add a regression, fix the cause and rerun affected checks from clean and upgraded stores.
3. Prove farmer, buyer, IT, anonymous and revoked access with permitted and forbidden requests. Verify payload fields, ownership, direct IDs and unchanged state after denial. Test account switches, stale revision replay, private caches, deep links, devices and prior drafts. Farmers see only their farm. Buyers have procurement access. IT oversight does not imply trading authority.
4. Reproduce delayed A with B queued, quota failure with photo, partial acceptance, restart, lost replies, duplicate gateway delivery, binary retry and worker exit. Reconcile the actual IDs, readings, revisions, attachments and ledger effects. Check old drafts never silently change owners.
5. Race two 4,000 kg offers against one 5,000 kg synthetic lot in two independent buyer sessions on the latest API. Verify one success, one HTTP 409, an explicit refusal, a refreshed unavailable candidate and 1,000 kg left after reopening storage. Check retries, concurrent processes, season activation, delivery and the index migration. Keep historical deficits visible.
6. Test normal and interrupted journeys across the planned language and device profiles. Measure startup, recovery and interaction budgets separately. Distinguish emulation from physical devices, simulated time from elapsed time and translation checks from local comprehension. Follow the applicable 72-hour, reconnect and recovery gates in the plan. Keep later-spiral work separate. Preserve the [model evidence limits](../AgroGuard-Unified/backend/agriquill/research/SPIRAL1_MODEL_READINESS.md).

## Reporting and sign-off

Write tasks/spiral-1-verification.md and link evidence from the registers. For each result give build, time, reviewer, fixture, expected versus observed behavior and redacted proof. Do not bulk-mark rows from a suite count. Reconcile totals against the actual CSVs. Report what passed, failed, remains open or needs external evidence. Only declare Spiral 1 complete when every applicable gate has evidence and all required repeats pass. Otherwise report Spiral 1 open, name each blocker and continue all work that can be done independently.
