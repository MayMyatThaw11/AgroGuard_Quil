# Farm map API

The API behind the farm map (code name AgriQill): farm contracts, field readings, water plans, safety gates, harvest lots, the buyer market and a hash-chained record of decisions. It runs on port 8010 and is separate from the [AgroGuard API](../agroguard/README.md).

[Rules for changes](../../AGENTS.md) · [Integration contracts](../../../.collaboration/CONTRACTS.md) · [How to verify](../../../SKILLS.md) · [Documentation map](../../../README.md#documentation-map)

## Run it on Windows PowerShell

From this folder, with Python 3.12:

```powershell
python -m venv .venv
.venv\Scripts\python.exe -m pip install -e ".[dev,mcp]"
$env:AGRIQUILL_ENVIRONMENT = 'development'
.venv\Scripts\python.exe -m uvicorn agriquill.api.main:app --port 8010
```

Open `http://127.0.0.1:8010/docs` for the endpoints. Outside development the API refuses to start until sign-in is configured. Provider keys are optional: copy `.env.example` and `keys.env.example` when you have them, and never commit the copies.

## Check it

- `.venv\Scripts\python.exe -m pytest -q`
- `.venv\Scripts\python.exe -m ruff check agriquill tests`
- `npm run verify:farm-map` from `AgroGuard-Unified` runs the whole gate.

## Where things are

| Path | Holds |
|---|---|
| `agriquill/api/` | Routes and access rules |
| `agriquill/gates.py`, `agriquill/safety.py` | Hard limits and two-step approval |
| `agriquill/live.py`, `agriquill/telemetry.py` | Farm assignments, proposals and readings |
| `agriquill/lots.py`, `harvests.py`, `market.py`, `market_api.py` | Harvest stock, listings and offers |
| `agriquill/ledger.py`, `evidence_pack.py` | Decision record and exports |
| `data/` | Local runtime stores, never committed |
| `research/` | Offline studies. Start with [model readiness](research/SPIRAL1_MODEL_READINESS.md) |

## Field rules and pest watching

- **Boundaries.** A field outline whose edges cross (bow-tie, figure-eight) or that encloses almost
  no area is refused: `AGRI-E033` in a contract, a plain error on upload. A declared area more than
  10% away from the drawn one gives `AGRI-W033` (plans use the declared area).
- **Numbers checked.** Every number in a task's title or text must appear in its evidence list. A
  task that fails is held with `UNTRACED_NUMBER:` and `numbers_checked: false`.
- **Travel.** With one crew member (`schedule { crew: 1 }`) or one machine, the scheduler leaves the
  time to get between fields (`travel_kmh`, default 5, TO VERIFY). Gaps under half an hour are not
  modelled because the forecast is hourly. Larger crews are not routed.
- **Blast, shadow.** A leaf-wetness model (`pest.py`) runs beside the daily humidity rule and is
  shown under `shadow.blast`. It creates no tasks until pilot data shows it does better.
- **Leaf blight advisory.** A day with heavy rain and wind gives an inspect-and-ask-your-agronomist
  task. It never names a treatment. Stem borer is not covered: it needs season history we lack.
- Every threshold in `pest.py` is TO VERIFY against local extension guidance.
