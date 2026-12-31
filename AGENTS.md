# Farm map working agreement

Start with [the current assignment](.collaboration/TASKS.md), [Codex](.collaboration/CODEX.md), [Antigravity](.collaboration/ANTIGRAVITY.md), [API agreements](.collaboration/CONTRACTS.md) and [project memory](MEMORY.md). Read the [application rules](AgroGuard-Unified/AGENTS.md) for code under AgroGuard-Unified. The user's current assignment controls who may edit. The [documentation map](README.md#documentation-map) lists every other document. This guide does not delegate work.

## Start a change

1. Verify the checkout with `git status --short --branch`, `git worktree list`, `git diff` and `git diff --cached`. Check untracked paths. Do not read secrets, including environment files. Preserve other contributors' work.
2. Find one unresolved ID for the current spiral in [the four registers](tasks/spirals.md#backlog-and-evidence). State the actor, intended outcome, likely failure, observable evidence and file owner in the relevant collaboration log. A reviewer can run an independent fixture using a separate checkout and ports or a different time slot.
3. Assign one writer per shared file. Publish request, response and migration changes in CONTRACTS before updating consumers. Recheck the other log before integrating. A claim on a file ends with a commit or an explicit handoff.
4. Reproduce the issue with synthetic data. Add a failing check, fix the cause, repeat on a clean store and check an existing store if persistence changed. Follow [SKILLS.md](SKILLS.md). Stage exact paths and use a scoped commit such as `fix(farmsim): preserve the later decision`. Keep the original failure trace.

## Work that can proceed independently

| Work | Typical owner and paths | Evidence to exchange |
|---|---|---|
| Role boundaries | API owner in backend/agriquill and tests | Role, operation, farm, revision, HTTP status, returned fields and persisted effects |
| Browser recovery | Web owner in apps/agroguard-web and browser tests | Account, device profile, language, queue IDs, screen before and after, response order |
| Register and harness | Integrator in tasks | Exact source revision, build ID, fresh run directory, tests, failures and untouched gates |
| Local review | Farmer reviewer and Burmese speaker | What the user thinks happened, intended next action, ambiguous words and observed misunderstanding |

## Boundaries

- Work in the spiral named in [the current assignment](.collaboration/TASKS.md). Machine learning models and data pipelines belong to Antigravity. Never grant manager rights to pass a test. An IT account needs a separate grant for any delegated action. A buyer sees their company's work. An assigned farmer sees their own farm.
- Do not dispatch equipment, publish, trade, move funds or promote a model in verification. Use disposable local data. Never reset a real queue, truncate a ledger or erase an allocation to recover a test.
- Keep new dependencies and orchestration out of this workflow. Follow existing safety and provenance rules. An unknown observation stays unknown. Distinguish stored locally, accepted, rejected and awaiting review in every language.
- Record exercised claims individually. A completed script, a screenshot or a count alone cannot establish readiness. List unresolved IDs and the next reproducible action before handing off.
