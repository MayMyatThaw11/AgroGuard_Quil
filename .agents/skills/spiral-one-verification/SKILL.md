---
name: spiral-one-verification
description: Verify AgriQill farm map Spiral 1 role isolation, offline capture, decision conflicts, and stock replay in the local unified workspace. Use for a case rerun, an evidence audit, or a Spiral 1 handoff.
---

Read [team ownership](../../../.collaboration/TASKS.md), both collaboration logs, [the API agreement](../../../.collaboration/CONTRACTS.md), [project memory](../../../MEMORY.md) and [the runbook](../../../SKILLS.md). Work from the repository root. Follow the scoped instructions and preserve other writers' changes.

Find the case in tasks/engineering.csv, systems.csv, role-checks.csv or journey-cases.csv. Check the actor, proposed acceptance, additional verification and evidence required. For read-only reviews inspect existing logs without regenerating tracked files. For a rerun choose the smallest relevant command in the runbook and use a new output directory.

- For a role, verify the permitted projection and the denial. Compare the exact fields and domain state after the denial. Use both an old assignment stamp and a freshly authenticated second account.
- For a decision, hold the earlier reply, replace the choice and verify the later queue ID across reload. Compare the stored result and ledger actor. Test losing the positive reply and a different manager winning. A conflict must never silently override a recorded result.
- For a stock race, match offer IDs and remaining kilograms after the database closes. A disabled button alone cannot prove the allocation.
- For a device, distinguish synthetic time, browser emulation and actual elapsed time. Keep language review, native zoom, field connectivity and real hardware evidence separate.

Report the source revision, build, environment, time, case ID, expected and observed outcomes, limitations and evidence paths. Update only the exercised rows when authorized. Check the open gate, report its exit accurately and stop at Spiral 1.
