# Farm map verification runbook

The [repository skill](.agents/skills/spiral-one-verification/SKILL.md) follows this runbook. A human can use the same commands in PowerShell from the repository root. The existing Windows checkout has Python 3.12 in the backend virtual environment, Node, the web dependencies including Playwright Core, and Chrome. Use a Node version supporting native TypeScript stripping. No new agent tools are required.

## Pick the scope

```powershell
$api = 'AgroGuard-Unified/backend/agriquill'
$web = 'AgroGuard-Unified/apps/agroguard-web'
$python = (Resolve-Path "$api/.venv312/Scripts/python.exe").Path
& $python tasks/verify_spiral.py
& $python tasks/run_spiral1.py --suite quick
```

The quick run checks role fixtures, builds the web app, compares the running API with the inventory and runs the English phone decision scenarios. The runner prints a fresh output directory. Use `--output` with a new path to retain a named run. Leave ports 18110 and 15180 available. Never stop another contributor's services without agreement.

| Scope | Command | Coverage |
|---|---|---|
| Decision matrix | `& $python tasks/run_spiral1.py --suite decisions` | Four profiles × English and Burmese. Each gets a new temporary store. |
| Reviewer switch | `& $python tasks/run_spiral1.py --suite switch` | Pending decision, offline revocation, same phone and reassignment. |
| Market repeat | `& $python tasks/run_spiral1.py --suite market` | Session continuity, hidden supply, buyer order and stock race. |
| Browser regression | `& $python tasks/run_spiral1.py --suite full` | Reviewer switch, matrix, interruptions, restart, offline clock jump, budget, startup, assignment, capture, navigation, procurement, stock and connected simulation. |
| Register integrity | `& $python tasks/verify_spiral.py` | References, dimensions, actor coverage and recorded guard outcomes. |
| Role scope | `& $python tasks/check_role_scope.py --output <new folder>` | Replays all 183 operations as an assigned farmer, IT, a revoked farmer, the next farmer on the same phone and revoked IT. Uses a disposable store with outside network blocked. |
| Open work gate | `& $python tasks/verify_spiral.py --require-spiral-1` | Exits nonzero for missing required IDs or any incomplete Spiral 1 row. Physical evidence and reviewer sign-off are separate. |

## Regression commands

Run these independently of the browser suite. Record the result of each command. Stop a failing command sequence and preserve its output before retrying.

```powershell
Push-Location $api
try {
  & $python -m pytest --tb=short
  & $python -m ruff check agriquill tests
} finally { Pop-Location }
& $python -m ruff check tasks/check_role_guards.py tasks/verify_spiral.py tasks/run_spiral1.py tasks/test_verify_spiral.py
& $python tasks/test_verify_spiral.py
Push-Location $web
try {
  npm run typecheck
  node --test --test-concurrency=2 --experimental-strip-types --test-skip-pattern "Acceptance Test 4" "tests/farm-simulation/*.test.ts"
  npm run test:farm-sim:integration
  npm run test:farm-sim:network
} finally { Pop-Location }
```

The last two commands use providers. Use the public fixtures only. Preserve a failed or unavailable provider check separately from the local results. The standalone unit command excludes Acceptance Test 4 because the network command runs it explicitly.

## Check a screen's look

Compare the screen with [the art style guide](AgroGuard-Unified/docs/FARM_MAP_ART_STYLE.md), then complete its checklist. Render the real page in Burmese and English at 360 px and 1440 px, and look at the images. For example, with the API and web servers from the quick run listening:

```powershell
Push-Location $web
try {
  $env:AQ_URL = 'http://127.0.0.1:15180/farmsim/'
  $env:AQ_SURFACE = 'P'
  $env:AQ_LANGUAGE = 'my'
  node tests/farm-simulation/floodCard.smoke.mjs
  node scripts/check-tokens.mjs
} finally { Pop-Location }
```

Then review the images. These steps follow the `impeccable` and `unslop` skills, and work without them:

1. Ask what a first-time farmer would think happened. Fix anything that misleads before anything that is ugly.
2. Look for text that wraps, repeats the picture, or is under 11 px on a phone.
3. Check that one colour has one meaning, and that a coloured border means danger or caution.
4. Try no data, no signal, an extreme value and Burmese text.
5. For movement, check that `prefers-reduced-motion` stops every loop. Measure smoothness with the processor slowed 6 times and nothing else running. A second browser halved the result here.
6. Fix, render again, and stop when nothing material is left.

To test a farmer and IT together, run `floodDesk.smoke.mjs`. It needs the test server started with its flood option, which `run_spiral1.py --suite full` does.

## Inspect the evidence

- Read `run.json` first. Match the Git revision, source changes, UTC interval, shell fingerprint and completed cases to the claim. Review stderr in the failing case's log. Run a new directory after a correction. A failure stops the runner, so later cases are unverified until repeated.
- Review `guard-checks.csv` alongside `api-inventory.csv`. A missing positive fixture is unresolved. On intentional access changes, inspect the diff and coordinate the register owner before regenerating tracked evidence with `& $python tasks/check_role_guards.py`. The browser runner writes its own copy and fails on drift.
- Inspect the three decision PNGs per profile and corresponding JSON. Compare the two local IDs, actor, final status, reopened rows and ledger. Each fixture should produce exactly three decisions and zero equipment actions. Inspect the losing buyer screen and the reopened stock result separately.
- A browser screenshot can verify layout. Match it with the queue, API and reopened store to establish durability. Use invented names, remove sensitive details and never put credentials or local runtime stores into Git.
- P is touch at 360 × 800. T starts at 768 × 1024 and rotates. K uses keyboard at 1440 × 900. Z emulates reflow at 640 × 400 CSS pixels. Verify native browser zoom, screen reader behavior, physical devices and Burmese comprehension separately.
- Preserve failures and the corrected repeat in the case report. Use the register's exact condition. Do not treat access to a feature, use of a feature and a measured farming outcome as interchangeable.
