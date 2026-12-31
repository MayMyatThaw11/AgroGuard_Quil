# Farm map project memory

This is shared repository context. Refresh it from Git, the four registers and the latest run manifests before relying on it. Keep personal notes and credentials out of this file.

## Resume here · 30 December 2026

**Spiral 1 is open.** Its remaining rows need a reviewed Burmese speaker, a real phone in airplane mode, 72 elapsed hours, or fresh evidence for access cases. Spirals 2 to 5 are coded. [Their results](tasks/spiral-2-5-results.md) name the proof for each row and what is left. No spiral has been accepted. Read [current ownership](.collaboration/TASKS.md) before claiming a file. Work is on `codex/farm-sim`, which starts from `codex/agriqill-workflows`. No deployment is implied.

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

## Look and flood warnings · 31 December 2026

- **Art style:** Burmese, minimal and low profile. One slim painted scene that carries real information, on a quiet screen. Follow [the art style guide](AgroGuard-Unified/docs/FARM_MAP_ART_STYLE.md) for every farm map screen.
- **Flood lines:** the river map, the farm page and the farmer's phone share the lines in `agriquill/data/flood.py`. They were tested on past river readings, not on forecasts made in advance, and the weather and hydrology department has not agreed them. [How they were tested](AgroGuard-Unified/docs/FARM_MAP_HANDOFF.md#rivers-and-floods).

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
