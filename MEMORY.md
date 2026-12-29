# Farm map project memory

This is shared repository context. Refresh it from Git, the four registers and the latest run manifests before relying on it. Keep personal notes and credentials out of this file.

## Resume here · 29 December 2026

**Spiral 1 is open.** The user assigned implementation and independent testing to Codex. Read [current ownership](.collaboration/TASKS.md) before claiming a file. The current branch is `codex/agriqill-workflows`. No push, deployment or transition to Spiral 2 is implied.

| Source checkpoint | What changed | Reproduction |
|---|---|---|
| 0539e4a and ca33b32 | Shared seasonal caps, reporter identity on binary evidence, buyer history isolation, interrupted capture and account switching | [Earlier verification](tasks/spiral-1-followup.md) |
| 595f2f6 | Role-scoped proposal responses, receipt matching, two-tab and competing reviewer recovery, isolated browser runner | [Full browser evidence](tasks/evidence/spiral-1-decisions/run.json) |
| 2d7841e | Buyer consent before supply aggregation, separate buyer visibility from cached planning data, strict register check | [Market evidence](tasks/evidence/spiral-1-decisions/market/run.json) |

[Current proof and limitations](tasks/spiral-1-decisions.md) · [Repeat the checks](SKILLS.md) · [Myanmar review protocol](tasks/myanmar-field-review.md)

The separate [reviewer-switch proof](tasks/evidence/spiral-1-decisions/switch/run.json) at ed01cb6 and its clean repeat held the old assignment draft without sending it.

The latest register snapshot is 474 passed, 452 in progress, 131 open and 8 blocked. Use `python tasks/verify_spiral.py --require-spiral-1` for current counts. The earlier full-run register log predates this evidence reconciliation. Passing tests and passing cases have different denominators.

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
