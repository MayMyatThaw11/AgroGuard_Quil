@AGENTS.md

## Claude Code only
- Before calling a phase done, run the `verify` skill in `.claude/skills/verify`.
- `.claude/hooks/block-dangerous-command.mjs` blocks force pushes, `rm -rf`, `git reset --hard`, skipped hooks and staging env files. Do not work around it.
- `.claude/hooks/guard-ml-data.mjs` requires user confirmation before editing or running commands that touch ML models, weights, datasets, notebooks, training runs, or data-engineering pipelines (including `plant_disease_detection/` ML assets and `backend/agriquill/data` or `research`). Do not bypass it; normal app/API development is unaffected.
