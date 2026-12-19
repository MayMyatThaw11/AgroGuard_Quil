# Working agreement for AgriQill

Read the [next engineering handoff](plan/HANDOFF.md) and [checkpoint](Memory.md) before the [earlier seven-task plan](../../../docs/superpowers/plans/2026-12-15-agriqill-handoff.md). The merged baseline is on `feature/unified-workspace`. The old `codex/asean-field` branch is historical. Check the target and worktrees before any publication, preserve others’ changes and never force-update history. Follow the current user's explicit scope and publication instructions.

Limit changes to AgroGuard-Unified/apps/agroguard-web/{src/features/farm-simulation,tests/farm-simulation,farmsim}, AgroGuard-Unified/backend/agriquill and AgriQill documentation. Read AgroGuard-Unified/AGENTS.md. Keep secrets out of files and logs. Use process-supplied development credentials. Never inspect environment files. No new dependency approval beyond isolated XGBoost. Never bypass permissions or safety or evidence gates.

The user chose one field view, optional simulation, measured readings separate from forecasts, the original layout, the lowest status bar only and an independent review before push. The broader prototype was rejected. Keep new work in AgriQill. Prefer one working path over duplicate dashboards. Retain keyboard access and Myanmar translations. No unverified deployed, live, measured, accuracy, savings or parity claims.
