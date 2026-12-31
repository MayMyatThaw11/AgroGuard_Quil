# Farm map | Current assignment

[Project memory](../MEMORY.md) · [Runbook](../SKILLS.md) · [Latest verification](../tasks/spiral-1-decisions.md) · [Field review](../tasks/myanmar-field-review.md)

Spirals 2 to 5 are coded and tested on synthetic data. Continue from [what is left in each row](../tasks/spiral-2-5-results.md).

## Current assignment · 1 January 2027

The owner and Claude bring `codex/farm-sim` into `feature/unified-workspace` next. Follow [the merge steps](../MEMORY.md#next-goal-bring-the-farm-map-into-featureunified-workspace). Until it is done, nobody else edits `AgroGuard-Unified/AGENTS.md`, `apps/agroguard-web/vite.config.js` or `gateway/`.

The table below still says who owns what.

## Ownership · 31 December 2026

Each contributor writes only in its own files.

| Who | Work | May edit |
|---|---|---|
| Claude | Web app, farm map APIs, their tests, registers, commits and the push | `apps/agroguard-web/`, `backend/agriquill/` except the model files, `tasks/`, documents |
| Antigravity | The model and data items in [the handoff](CLAUDE_HANDOFF.md) | The files listed there as theirs, and [their log](ANTIGRAVITY.md) |
| Independent reviewer, not assigned yet | Review of Claude's uncommitted work and repeats of the open D rows, in a separate clone | `.collaboration/REVIEW.md` only |

Codex no longer works on this project. [Its log](CODEX.md) stays as history. The reviewer reports a problem with the file, line and steps to repeat it. Claude fixes it. Do not deploy, trade, dispatch, move funds or promote a model. Only Claude pushes, to `codex/farm-sim`, once the checks pass.

## Earlier assignment · 29 December 2026

The user asked Claude to finish the Spiral 1 work that software can finish, then to work through Spirals 2 to 5. Antigravity owns machine learning models and data pipelines. Do not deploy, trade, dispatch, move funds or promote a model. A spiral closes only under the [closure rules](../tasks/spirals.md#closure-rules), so later work can start while an earlier spiral still waits for people or hardware.

## Earlier assignment · 28 December 2026

The user reassigned Spiral 1 to Codex on 28 December 2026. Codex owns frontend, backend, security, simulation, contracts, tests, evidence and registers. Antigravity, pause edits and report any uncommitted work in your log. Stay in Spiral 1. Do not start Spiral 2, deploy, trade, dispatch, move funds or promote a model.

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

## Follow-up for commit 85c5671

- Start with the [independent review](CODEX.md#independent-review-of-85c5671). Preserve the passing stock and browser cases. Reconcile the web test count using the exact commit, command and test names. Report provider and integration suites separately.
- Give fieldRecovery and fieldOffline the same loopback-only AQ_URL override as the other browser tests. Verify the market configuration and API build before each run. Keep the disabled-market case separate from stock selection.
- Test a seller with an explicit grant, a pure IT account and a combined IT/manager account separately. Document whether manager grants selling rights and where the grant is enforced. Never use a successful sale by the combined fixture as proof of farmer authorization.
- Keep the stale-offer browser test and the simultaneous-write tests distinct. Reopen storage and compare the winning ID, unchanged losing quantity and remaining stock. Link results to E01-C and preserve the old failure as history.
- Reconcile the 158-operation inventory with the older 154-operation planning text. The 195 negative checks cover only a subset of the 790 role cases. Include positive payload scope, signed-out, IT, revoked and shared-device tests. Explain every remaining missing result.

## Reporting and sign-off

Write tasks/spiral-1-verification.md and link evidence from the registers. For each result give build, time, reviewer, fixture, expected versus observed behavior and redacted proof. Do not bulk-mark rows from a suite count. Reconcile totals against the actual CSVs. Report what passed, failed, remains open or needs external evidence. Only declare Spiral 1 complete when every applicable gate has evidence and all required repeats pass. Otherwise report Spiral 1 open, name each blocker and continue all work that can be done independently.
