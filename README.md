# AgroGuard_Quil

For the farm map, start with [team responsibilities](AGENTS.md), [current project memory](MEMORY.md) and the [verification runbook](SKILLS.md). Spiral 1 is still open.

Two folders, published together:

- **[`AgroGuard-Unified/`](AgroGuard-Unified/)** — the active project: AgroGuard
  (sensor monitoring, crop scoring, disease detection, AI chat) with its
  **Farm Simulation** feature (the former AgriQill IDE: 3D farm, farm
  contracts, water planning, twin rehearsal, field app), as one team-ready
  workspace. Start here — see its own
  [README](AgroGuard-Unified/README.md) for setup, running, and
  [`docs/RECONCILIATION.md`](AgroGuard-Unified/docs/RECONCILIATION.md) for
  how it was assembled and what's still open. New to the Farm Simulation
  change? Read [`docs/TEAM-GUIDE.md`](AgroGuard-Unified/docs/TEAM-GUIDE.md).
- **[`platform-gateway/`](platform-gateway/)** — the original standalone
  landing-page gateway this workspace's own `gateway/` superseded. Kept for
  reference; not part of the active startup path.

## Autonomous Backend Architecture & Agent Specification

For Claude and autonomous agents building or extending the backend:
- Read **[`agentsupport.md`](agentsupport.md)** — the unified technical specification covering:
  - **Obsidian-Style Local-First File Backend**: Plain Markdown entity database, YAML front matter schema, and `AGENTS.md` context control.
  - **Multi-Agent Council Protocol**: Deterministic veto gates for Lou (telemetry), Alpha (agronomy), and Qill (3x ROI ceiling).
  - **Neural Network Training & CV Pipeline**: MobileNetV3/YOLO disease detection, unsupervised Isolation Forest OOD filtering, and ONNX edge runtime export.
  - **BigQuery AI/ML Integration**: SQL-based `AI.FORECAST`, `AI.DETECT_ANOMALIES`, and `VECTOR_SEARCH` cloud analytics.

## Recreating the Farm Simulation (AgriQill) backend environment

`AgroGuard-Unified/backend/agriquill` has no committed virtual environment
(by design — `.venv`/`.venv-agriquill` are never committed). To run it:

```powershell
cd AgroGuard-Unified/backend/agriquill
python -m venv .venv
.venv\Scripts\python.exe -m pip install -e ".[dev,mcp]"
copy .env.example .env
copy keys.env.example keys.env
```

That creates everything `npm run start` needs on its own — no further
configuration required. If you intentionally want to point at a different
interpreter (e.g. one you already have set up elsewhere), see
`AgroGuard-Unified/gateway/.env.example`: set `AGRIQUILL_PYTHON` (or
`AGROGUARD_PYTHON`) there. That file is gitignored — it's for your machine
only, and startup fails with a clear message if the path you set doesn't
exist, rather than silently falling back to a broken interpreter.
