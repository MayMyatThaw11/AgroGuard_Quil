# Farm map project memory

This is shared repository context. Refresh it from Git, the four registers and the latest run manifests before relying on it. Keep personal notes and credentials out of this file.

## Resume here · 1 January 2027

Work is on `codex/farm-sim`. No spiral has been accepted. [What is left in each row](tasks/spiral-2-5-results.md) · [Who owns what](.collaboration/TASKS.md)

### Next goal: bring the farm map into `feature/unified-workspace`

That is the default branch. Since the two split, it gained the Crop Rotation app (Garvesty) in five commits. A trial merge on 1 January had no conflicts. Both sides changed `AgroGuard-Unified/AGENTS.md` and `apps/agroguard-web/vite.config.js`, in different places. Nothing has been merged yet.

1. Run `git fetch`, then repeat the trial with `git merge-tree --write-tree --name-only HEAD origin/feature/unified-workspace`. It writes nothing. An exit code of 0 means no conflicts.
2. On `codex/farm-sim`, run `git merge origin/feature/unified-workspace`. Test here first, so the default branch stays usable. Uncommitted Antigravity files may still be in the folder: leave them out of the merge commit.
3. In `vite.config.js`, check that both parts survived: `fieldShell()` in `plugins` (the farmer's offline app) and `cropRotationProxy` in both proxy blocks.
4. Install the packages in `apps/crop-rotation/frontend`. Crop Rotation uses port 5174, and its optional API uses 8020.
5. Run `npm run verify:farm-map`, the Crop Rotation checks listed in `AgroGuard-Unified/AGENTS.md`, and the gateway check. Then open `/farmsim/` and `/crop-rotation` through the gateway on port 4000.
6. Open a pull request into `feature/unified-workspace` and ask the Crop Rotation author to review it. Merge only with the owner's approval.

Do not retrain, move or reformat anything under `apps/crop-rotation/data` or `pipeline`. Check whether the farmer's offline worker still works beside the framed app: a clean text merge does not prove that.

## Earlier checkpoints · December 2026

| Source checkpoint | What changed | Reproduction |
|---|---|---|
| 0539e4a and ca33b32 | Shared seasonal caps, reporter identity on binary evidence, buyer history isolation, interrupted capture and account switching | [Earlier verification](tasks/spiral-1-followup.md) |
| 595f2f6 | Role-scoped proposal responses, receipt matching, two-tab and competing reviewer recovery, isolated browser runner | [Full browser evidence](tasks/evidence/spiral-1-decisions/run.json) |
| 2d7841e | Buyer consent before supply aggregation, separate buyer visibility from cached planning data, strict register check | [Market evidence](tasks/evidence/spiral-1-decisions/market/run.json) |

[Current proof and limitations](tasks/spiral-1-decisions.md) · [Repeat the checks](SKILLS.md) · [Myanmar review protocol](tasks/myanmar-field-review.md)

The separate [reviewer-switch proof](tasks/evidence/spiral-1-decisions/switch/run.json) at ed01cb6 and its clean repeat held the old assignment draft without sending it.

Use `python tasks/verify_spiral.py` for current register counts. The earlier full-run register log predates this evidence reconciliation. Passing tests and passing cases have different denominators.

## Recent behaviour changes · 29 and 30 December 2026

- Every IT request is recorded before it runs, and refused if it cannot be recorded. A simulation result is returned only to the account that ran it. See [contracts](.collaboration/CONTRACTS.md).
- `tasks/check_role_scope.py` replays all 183 operations as five sessions on a disposable store. [Its results](tasks/evidence/role-scope.csv) are saved per operation.
- A farmer card opens selling only. Its phone cannot read farm records. A card code works once, so signing out of a card phone loses access until the cooperative helps.
- Listings are hidden from buyers until the farmer records consent. Older listings have none.
- AgroGuard refuses its demo reset in production and accepts only configured addresses for the AI provider check.

## Look and flood warnings · 1 January 2027

- **Art style:** Burmese, minimal, low profile, with very round cards. Follow [the art style guide](AgroGuard-Unified/docs/FARM_MAP_ART_STYLE.md) for every farm map screen.
- **Flood lines:** the river map, the farm page and the farmer's phone share the lines in `agriquill/data/flood.py`. They were tested on past river readings, not on forecasts made in advance, and the weather and hydrology department has not agreed them. Do not call this an official warning. [How they were tested](AgroGuard-Unified/docs/FARM_MAP_HANDOFF.md#rivers-and-floods).
- **Farmer to IT:** opening the warning and ticking a step reach the IT desk. IT can look but cannot tick for a farmer. [The routes](.collaboration/CONTRACTS.md).
- **Not proven:** real weather or a real warning seen on a real phone, and the Burmese wording, which no native reader has checked.

### What went wrong, so it is not repeated

| Mistake | Rule |
|---|---|
| The first flood picture drew 30 days as one water surface. It looked like a hill of water. | One picture shows one moment. Days go on a separate control. |
| The warning vanished when the phone lost its signal. | Test each warning offline. Keep the last good copy and show its time. |
| The server refused today's date between midnight and 06:30 in Myanmar. | Compare typed dates with `store.latest_local_date()`, never with the UTC date. |
| Tests passed while a card contradicted itself. | Look at the screenshots as well. Read the headline and the picture together. |
| A formatter run over a whole folder changed a file outside the task. | Format named files only. |
| Eleven rows stayed open after their tests existed. | Update the register in the same commit as the proof. |

## Next independent work

1. **AUTH-104-I.** Prove an authorized IT review with actor and purpose recorded, or keep the row open. Treat it separately from approval. Run the reviewer switch suite after any assignment change.
2. **ER2-B/C/D.** Filter [role cases](tasks/role-checks.csv) for IT, farmer and revoked accounts. Take one operation family at a time. Require a positive scoped response, direct-ID denial, fresh authentication and evidence of unchanged writes. Verify IT reporting purpose and auditable access before crediting an administration row. A narrower denial alone does not prove the intended view.
3. **UX-03-1 and UX-05.** Restore parcel and crop only after checking the current farm and assignment revision. Test the original township map with IT, unlocated farms in the list and transition to a farmer on the same device. Do not rebuild the map to solve routing.
4. **SYS-03 and UX-09-2.** Plan the cold offline launch, elapsed trial, real storage pressure and gateway observations with a device owner. Keep the simulated clock run separate. Burmese wording needs a local reviewer. Regional recovery and physical reliability remain unverified.

## Decisions to preserve

- The server owns farm assignment. A queue belongs to the authenticated account, farm and assignment revision. Compare the item version before applying an acknowledgement. A held or disputed draft cannot silently disappear.
- A 409 may follow a lost success. Show both choices and the recorded reviewer before allowing removal of a local copy. Do not resend another choice automatically. A proposal approval never authorizes physical equipment by itself.
- Buyer-visible quantities must obey producer visibility, stock and seasonal limits. The latest fix bypasses the shared outlook cache for buyers. Any optimization must preserve privacy during consent changes across processes.
- The source of truth for current capabilities is executable code plus matching evidence. Design documents describe intentions. Synthetic fixtures cannot establish Myanmar farm income, forecast accuracy or national impact. See the [model evidence limits](AgroGuard-Unified/backend/agriquill/research/SPIRAL1_MODEL_READINESS.md).
