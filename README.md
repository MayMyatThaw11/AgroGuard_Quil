# AgroGuard_Quil

AgroGuard and its farm map (code name AgriQill) help smallholder rice farmers in Myanmar and ASEAN decide what to do in the field, keep records safe when the signal drops, and sell with quantities buyers can trust.

New here? Read [project memory](MEMORY.md) for the current state, then [setup and running](AgroGuard-Unified/README.md). Every other document is listed once in the [documentation map](#documentation-map).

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

A specification, not a list of finished features. The [agent support build plan](AgroGuard-Unified/docs/AGENT_SUPPORT_BUILD_PLAN.md) says which phases are built. BigQuery work has not started.

- **[`agentsupport.md`](agentsupport.md)** covers:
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

## Documentation map

Each document has one job. When two disagree, executable code and matching evidence win, then **Current**, then **Plan and design**. **History** records what was true on its date and is not updated.

### Current

| Document | Answers |
|---|---|
| [Project memory](MEMORY.md) | Where the farm map stands and what comes next |
| [Current assignment](.collaboration/TASKS.md) | Who owns which work |
| [Working agreement](AGENTS.md) and [agent guide](AgroGuard-Unified/AGENTS.md) | Rules for changing anything |
| [Verification runbook](SKILLS.md) | Which commands prove a claim |
| [Integration contracts](.collaboration/CONTRACTS.md) | What the farm map API promises its screens |
| [Six spirals](tasks/spirals.md) and [delivery checklist](tasks/todo.md) | Order of work and the acceptance line of each card |
| [Spiral 1 status](tasks/spiral-1-decisions.md) | Latest evidence and open rows |
| [Spirals 2 to 5 results](tasks/spiral-2-5-results.md) | Proof for each row and what is left |
| [Art style](AgroGuard-Unified/docs/FARM_MAP_ART_STYLE.md) | How every farm map screen should look |
| [Setup and running](AgroGuard-Unified/README.md) and [team guide](AgroGuard-Unified/docs/TEAM-GUIDE.md) | How to install, start and use each feature |
| [Farm map API](AgroGuard-Unified/backend/agriquill/README.md), [AgroGuard API](AgroGuard-Unified/backend/agroguard/README.md) and [gateway](AgroGuard-Unified/gateway/README.md) | How each service runs |
| [Investor brief](INVESTOR_BRIEF.md) | What we claim, what we do not, and why |

### Plan and design

| Document | Answers |
|---|---|
| [Backend build plan](BUILD_PLAN_BACKEND.md) and [frontend build plan](BUILD_PLAN_FRONTEND.md) | Each upgrade, its test and its build status |
| [Upgrade plan](tasks/plan.md) and [system design](tasks/system-design.md) | How it grows from one farm to national use |
| [Impact measures](tasks/impact.md) and [deferred costs](tasks/deferred-costs.md) | Worked examples and costs, all illustrative |
| [Myanmar field review](tasks/myanmar-field-review.md) | How local speakers and farmers will check it |
| [Launch readiness](AgroGuard-Unified/docs/FARM_MAP_ASEAN_LAUNCH.md) and [pilot campaign](AgroGuard-Unified/docs/FARM_MAP_CAMPAIGN_PLAN.md) | What must be true before a pilot |
| [Competitive analysis](AgroGuard-Unified/docs/FARM_MAP_COMPETITIVE.md) and [technical edge](AgroGuard-Unified/docs/FARM_MAP_TECH_EDGE.md) | Who else does this, and where we differ |
| [Rice and shrimp plan](<Rice–Shrimp Co-Culture Adaptation Plan — Agriqill.md>) | Adapting the map to co-culture ponds |
| [Farm map 3D plan](AgroGuard-Unified/docs/FARM_MAP_3D_BUILD_PLAN.md) and [later farm map ideas](AgroGuard-Unified/docs/futureplan.md) | Work outside the six spirals |
| [Agent backend specification](agentsupport.md) and [its build plan](AgroGuard-Unified/docs/AGENT_SUPPORT_BUILD_PLAN.md) | The agent vault and council |
| [Disease advice research](AgroGuard-Unified/docs/DISEASE_TREATMENT_DISCOVERY.md) and [free farm limit](implementation_plan.md) | AgroGuard features beside the farm map |

### Models and data

| Document | Answers |
|---|---|
| [Model readiness](AgroGuard-Unified/backend/agriquill/research/SPIRAL1_MODEL_READINESS.md) | What each model can and cannot support |
| [Regional yield review](AgroGuard-Unified/backend/agriquill/research/myanmar/SPIRAL1_DATA_REVIEW.md), [research code](AgroGuard-Unified/backend/agriquill/research/myanmar/README.md) and [regional release](AgroGuard-Unified/backend/agriquill/research/myanmar/REGIONAL_RELEASE.md) | Where the Myanmar yield figures come from |
| [Data guide](AgroGuard-Unified/docs/agriquill/plan/04-data-guide.md) and [AgroGuard data provenance](AgroGuard-Unified/backend/agroguard/app/data/PROVENANCE.md) | Source and verdict for each data file |
| [Open questions](AgroGuard-Unified/docs/agriquill/OPEN_QUESTIONS.md) | Farm plan values that still need a local source |
| [Crop suggestion model](AgroGuard-Unified/backend/agroguard/app/ml/README.md) and [map models and textures](AgroGuard-Unified/apps/agroguard-web/public/models/farmmap/SOURCE.md) | What those folders contain |

### History

| Document | Date and scope |
|---|---|
| [Spiral 1 results](tasks/spiral-1-results.md), [verification](tasks/spiral-1-verification.md) and [follow-up](tasks/spiral-1-followup.md) | 27 to 29 December test runs, oldest first |
| [Original review](tasks/review.md), [field work](tasks/field-work.md), [harvest and trade](tasks/harvest-and-trade.md) and [agronomy](tasks/agronomy.md) | 28 December source reviews that the checklist came from |
| [Startup trace](audit-context/DOSSIER.md) | 28 December trace of sign-in to the farm list |
| [Codex log](.collaboration/CODEX.md), [Antigravity log](.collaboration/ANTIGRAVITY.md), [Claude to Antigravity](.collaboration/CLAUDE_HANDOFF.md) and [Antigravity to Claude](.collaboration/ANTIGRAVITY_TO_CLAUDE_PLAN.md) | December working logs |
| [Workflow brief](AgroGuard-Unified/docs/agriquill/plan/README.md), [its handoff](AgroGuard-Unified/docs/agriquill/plan/HANDOFF.md) and [checkpoint](AgroGuard-Unified/docs/agriquill/Memory.md) | 19 to 21 December workflow release |
| [Field workspace design](docs/superpowers/specs/2026-12-13-asean-farm-map-design.md), [plan](docs/superpowers/plans/2026-12-13-field-operations.md), [post-harvest plan](docs/superpowers/plans/2026-12-15-agriqill-handoff.md) and [checkpoint](AgroGuard-Unified/docs/FARM_MAP_CHECKPOINT.md) | 13 to 15 December |
| [October build log](AgroGuard-Unified/docs/FARM_MAP_HANDOFF.md), [farm view handoff](AgroGuard-Unified/docs/handsoffagent.md), [season design](AgroGuard-Unified/docs/superpowers/specs/2026-10-23-single-field-season-design.md) and [season plan](AgroGuard-Unified/docs/superpowers/plans/2026-10-23-single-field-season.md) | October builds and measurements |
| [Reconciliation report](AgroGuard-Unified/docs/RECONCILIATION.md) and [original gateway](platform-gateway/README.md) | How two repositories became one |
