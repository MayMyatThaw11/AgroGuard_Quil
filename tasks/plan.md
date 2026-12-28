# Farm map upgrade plan | My farm, bulk buying and national operations

Review baseline 24 December 2026 at `028b379` · [Spiral 1 in progress, verified 27 December](spiral-1-results.md)

The local build recovered two offline readings for the right farmer after an account switch. E01-C reproduced 8,000 kg of selections against a 5,000 kg lot. Keep Spiral 1 open. The next priority is a durable IT assignment history and revision checks at reconnect, followed by legacy draft recovery and interrupted sync tests. Keep live sales and unattended collection disabled.

**Start with account boundaries.** A farmer signs into their own farm and sees today's decisions. Only IT administrators open the full farm map, user directory and country reports. Buyers work from their procurement requests. Keep training separate. Hold live allocations and unsupervised offline collection until farm isolation, quantity and data-loss checks in [the work cards](todo.md) pass.

[Measured journey](review.md) · [Farm and buyer economics](impact.md) · [Field work](field-work.md) · [Agronomy and models](agronomy.md) · [Harvest and trade](harvest-and-trade.md) · [Startup call trace](../audit-context/DOSSIER.md) · [API inventory](evidence/api-inventory.csv)

## In scope for the system review

**Agreed direction.** Build toward national scale in spirals. Start with the highest risk to a real user. Reproduce the failure, fix the underlying cause across the system, repeat the user journey and carry the regression test into the next spiral. Keep work in isolated environments until the complete system passes review.

**Start here.** Follow the [spiral plan and completion rules](spirals.md) and the [engineering backlog](engineering.csv). The first result to prove is that a farmer opens the right farm, saves two readings during a slow sync and retrieves both after closing the app. A second account must see neither. Keep the original map available to IT.

**Agreed lab workload.** Each farmer's phone must support 30 manual entries and 10 photos daily. Separately, 100 simulated or connected sensors reporting every 15 minutes schedule 9,600 sensor reports per day. Keep simulated, measured and manually entered data identifiable through ingestion, decisions, reports and exports. See the [workload and recovery cases](system-design.md#hybrid-lab-workload).

**Agreed offline target.** Over 72 hours without internet, each phone must retain 90 manual entries and 30 photos. Each sensor schedules 288 reports, or 28,800 across the fleet. Demonstrate local retention, reopening and recovery before promising this capability to farmers. The outage window does not extend the validity of weather, sensor readings, permissions or offers.

**Agreed regional stress test.** [500 farmer phones reconnect together](system-design.md#phone-reconnection-scenarios) after 72 hours. At the full workload, the system must reconcile 45,000 manual entries, 28,800 sensor reports and 15,000 photos while farmers keep working. The photo files alone could total 30 GB. Capacity remains untested.

**Agreed recovery deadlines.** When connectivity returns, start both clocks. Allow 30 minutes for all 73,800 records and 6 hours for all 15,000 photos. [Pause only the affected sync clock during verified server downtime](system-design.md#overlapping-outages). Keep pending data and report the full wait to IT. The database recovery and dashboard deadlines keep running.

**Agreed dashboard deadlines.** After the server accepts a change, update the farmer's own field within 15 seconds, eligible buyer listings and IT operations within 1 minute, and national farm totals within 1 hour. [Test each view during recovery](system-design.md#report-timing). Confirm reservations against current stock at the time of the transaction. Keep the original dates of sensor observations and official GDP releases.

**Agreed database recovery target.** Restore safe online service within 1 hour of losing the primary database host. Include detection, operator response, recovery and verification in the hour. [Rehearse the failure](system-design.md#server-failure) before relying on this target. Keep offline field capture available and pause new sales commitments while balances are uncertain.

**Deferred by request.** Revisit pilot logistics, staffing, hosting and the lowest viable cost only after implementation and full verification. The [earlier cost worksheet](deferred-costs.md) is parked. The load and recovery targets above remain engineering tests.

Review the original 34 work cards and the [offline acceptance checks](todo.md#offline-acceptance-checks) against the full path from a farmer's phone to a buyer's order and the IT report. See the [proposed data flow, rollout gates and review gaps](system-design.md). Storage choices remain proposals.

- Trace a reading from local save through sync, retries, server confirmation and reporting. Specify what the farmer sees during an outage and after a partial failure.
- Trace competing orders against one lot. Identify who can commit stock and how to recover if the cache, worker or database fails.
- Plan for bursts of device data and country reports. Record the assumptions behind capacity estimates and the tests that would prove them.
- Track [136 engineering steps](engineering.csv), [40 systems tasks](systems.csv), [770 role checks](role-checks.csv) and [1,152 journey cases](journey-cases.csv) separately. The two new capture operations added ten role checks. See the [current evidence and remaining work](spiral-1-results.md) for the 2,098 rows.

## Three people, one chain of evidence

These empathy maps are working hypotheses based on the requested roles and observed workflows. The prompts below are proposed interface language. No participant was interviewed.

```text
IT admin ─── Which farms need help and how reliable is the national picture?
  ├─ Sees     All enrolled farms, their users, reports, forecasts and outages
  ├─ Needs    Coverage, source dates and a way to trace an alert to its field
  ├─ Worries  Missing reports might look like a crop failure
  └─ Acts     Check coverage → investigate → assign follow-up → verify outcome
                                  │ service and evidence status
Farmer ───── What needs attention, and how much will I keep?
  ├─ Sees     Field, crop stage, observation time, tasks and buyer deadline
  ├─ Needs    Plain local-language guidance, phone recovery, credible sale options
  ├─ Worries  A failed pickup leaves deteriorating produce and no cash for inputs
  └─ Acts     Check field → try technique → weigh harvest → compare → accept or wait
                                  │ consented lot, terms and available kg
Bulk buyer ─ Can I fill the order at the required quality, date and cost?
  ├─ Sees     Verified lots separately from projected supply and reference prices
  ├─ Needs    Grade, moisture basis, documentation, delivery slot and landed range
  ├─ Worries  Multiple suppliers promised the same stock or fail at intake
  └─ Acts     Specify demand → combine lots → reserve → inspect → settle differences
                                  │ accepted kg, rejection reason and payment receipt
Farmer and operator ──────────────┘ reconcile the result before reuse
```

## Account boundaries before navigation

| Signed-in account | Allowed | Excluded |
|---|---|---|
| Farmer | One verified farm, its own parcels, tasks, history, local forecasts and technique comparisons. An optional outline shows only those parcels. When a harvest lot exists, offer its selling and delivery steps. | Full map, other farms, global search, national records, buyer board, Dev switch, generic examples, unrestricted scripts, system settings and other users’ reports. |
| Buyer | Own requests, consented supply information, qualified lots, selected trips, receipts and disputes. Reveal precise pickup details only when authorized. | Private farm notes, sensor histories, unlisted stock, seller negotiation limits, country-wide farm directory and admin tools. |
| IT admin | All enrolled farm users, assignments, reports, field histories, forecasts, full spatial view, country summaries and service operations. Audit sensitive reads, exports and changes. | Raw credentials, unlogged impersonation and automatic authority to sign a sale, approve a field action or bypass safety checks. |

**Use the existing session and field app.** In the farm backend, `api/main.py:145–205,217–247,297–307,1200–1210` distinguishes public visibility, permitted farms and roles. The web client declares farms in `lib/api.ts:104–111` but drops them in `lib/session.ts:12–15,72,93`. The field route at `main.tsx:14–35` defaults to a demo farm. The field app stores a local role preference. None of these display choices establish the account's scope.

1. Resolve the signed-in account to a server-managed work area and farm assignment. Reuse existing farm IDs and access checks. Bind farm users to verified account IDs through IT assignment. Neither public visibility, a wildcard, a manager code nor a saved tab establishes IT status. Keep crew and manager as delegated abilities inside the farm.
2. One verified farm opens directly. Zero or conflicting assignments lead to “Ask your farm administrator to link your farm” with a support reference. Do not guess from the URL, GPS, a map center or the first public farm. A legitimate multi-farm operator needs an explicit future policy.
3. Authorize each list, detail, device, report, export, file, job result and write against the parent farm or buyer entitlement. Restrict global datasets and the full map to IT. Keep public demonstrations separate from signed-in navigation. Serving an unrestricted data file and hiding its controls cannot provide isolation. [OWASP authorization guidance](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html)
4. Partition drafts, caches and queued work by stable account and farm. Offline, allow previously authorized local capture within the approved offline period. If entitlement is uncertain, lock private views and preserve pending work. Recheck on reconnect before sending. On revocation or shared-phone sign-out, seal pending entries for the original account and never send them as the next person.

## What each person opens first

| Entry | First useful screen | One clear action | If data are missing |
|---|---|---|---|
| IT admin | Country overview, coverage, all farm users, exceptions and forecasts | Open an affected township, then a farm and its supporting report | Separate unchecked, unavailable, disabled and stale. Show an owner and next check. |
| Farmer | My farm today, with field name, crop stage, time, reason and next check | Log a reading, check an urgent task or compare one change | Keep safe drafts recoverable. Show assignment help if unlinked. No demo fallback. |
| Company buyer | A purchase request with required accepted kg, specification, delivery window and remaining gap | Review qualified supply for this order | Explain which constraint excludes a lot. Offer a saved search or split sourcing with explicit consent. Never silently reduce grade. |

Keep the full renderer and map status row in IT. Farmer and buyer pages should work without loading the global renderer or farm index. Offer directions for the approved trip only. The farmer's default navigation is **Today · My fields · My records**. A harvest-ready lot adds **Sell this lot** within records, keeping Route to Market available when a buyer cancels.

## Before harvest | Ask in the farmer's own words

Start with rice and everyday Myanmar Burmese. These are draft conversations for local review, not verified township slang. Use the existing `lib/i18n/my.ts` catalog plus plain fallback text. Let farmers name plots locally. A nickname always maps to the same parcel ID. Keep timestamps in local time and retain measured units and the original numbers.

| Farmer's question | Suggested response and English meaning | Evidence and action |
|---|---|---|
| ရေသွင်းရမလား။ | ရေတိုင်းပြွန်ကို အရင်ကြည့်ပြီး အခုဖတ်ရတဲ့ နံပါတ်ကို ထည့်ပါ။ · Check the tube and enter what it reads now. | When data are stale or absent, open the field's reading form. Distinguish below and above soil level. Recheck crop stage, animal restrictions and the approved water plan before advice. |
| ဒီနေ့ မိုးရွာမလား။ | မိုးရွာနိုင်တယ်။ မိုးလေဝသသတင်း ဘယ်အချိန်ကလဲ ကြည့်ပါ။ · Rain is possible. Check when the forecast was issued. | Use only when the dated local forecast supports it. If unavailable, say so. Let the farmer record actual rain and revisit irrigation timing. |
| အရွက်မှာ အကွက်တွေ ပေါ်နေတယ်။ | အရွက်ကို ဓာတ်ပုံရိုက်ပြီး ဘယ်အကွက်မှာ တွေ့တာလဲ မှတ်ထားပါ။ · Photograph the leaf and note the field. | Record extent, date and field. Uncertain images go to a reviewer. No automatic chemical or market-grade decision. |
| ရိတ်စက် ဘယ်တော့ ခေါ်ရမလဲ။ | ရိတ်စက်ရမယ့်ရက်နဲ့ စပါးလှန်းဖို့ နေရာရှိမရှိ အရင်စစ်ပါ။ · Check machine availability and drying space first. | Compare field maturity evidence, forecast window, crew, machine and drying capacity. Offer a callback or a tentative date. A forecast cannot confirm maturity or book a machine. |

**A useful decision has a return visit.** Show one action, why now, what is uncertain and when to check again. Offer “Done”, “Can't do it” and “Ask for help”. Record reasons such as no pump fuel, canal turn missed, road blocked or no labor. Keep the issue open until a new observation or named confirmation arrives. If several farm reports share a canal or drying bottleneck, IT can coordinate a response without disclosing neighbors.

**Measure comprehension before adding AI.** Alternate standard wording and locally reviewed wording on matched tasks in Ayeyarwady and Shwebo. Have speakers explain the action, plot, timing and uncertainty back in their own words. Compare independent correct decisions, wrong actions, help requests and time. Include shared phones, low literacy and offline recovery. Preserve respectful neutral Burmese where variants confuse. Never ship a variant that reverses a safety instruction. Avoid an LLM in this path.

## IT operations | Country to field and back

**National view.** Country → state or region → township → farm → parcel → season → report. Find any enrolled user and their farm assignments. Show latest contact, missing reports, risk cases, harvest outlook, observed production, outstanding orders and model coverage. Every total opens the contributing records, exclusions and reporting dates. Keep the [GDP and forecast method](impact.md#national-accounts-and-forecasting) visible beside the country view.

**Operational investigation inspired by Gotham.** Combine existing observations, timelines, maps and work assignments around one decision. A case records the trigger, evidence, uncertainty, affected farms, owner, deadline, action and verified outcome. Start with existing IDs and filtered queries. This is an agricultural application of multi-source decision support. [Palantir’s description of Gotham](https://investors.palantir.com/files/2025%20FY%20PLTR%2010-K.pdf?mod=article_inline#page=5)

| Incident | What IT checks | Response and measure |
|---|---|---|
| Several low tube readings near one canal | Compare timestamps, planned water turns, rainfall, device health and manual confirmations. Check if a shared gateway stopped reporting. | Assign a field check or technical repair. Track verified incidents per alert and time to confirmation. No remote watering from cluster inference. |
| Harvests converge before rain | Compare forecast harvest windows with confirmed dryer capacity, vehicle access and accepted bookings by day. | Ask operators to verify a shortage. Offer voluntary scheduling to each affected farmer. Measure tonnes waiting and hours to drying. |
| Forecast supply falls below a mill's requirement | Trace contributing farms, late reports, duplicate allocations and grade changes. Keep estimated output separate from released inventory. | Flag an order gap to the authorized buyer. Request consent before matching alternatives. Track on-time accepted kg. |

**Release operations inspired by Apollo.** Track app, rule, language pack, model and dataset versions separately. Use two isolated test groups. Compare sync failures, missing readings, forecast error and blocked actions before promoting the build to the second group. Pause or revert a faulty version while retaining records. Offline clients report their version when reconnected and reconcile before upgrading. Rehearse rollback with unsent work. [Palantir Apollo overview](https://www.palantir.com/docs/apollo/core)

Reuse the existing health checks, job definitions, regional releases and review workflow. Keep SQLite for local rehearsals. For the simulated order and recovery drills, test a database with a separate recoverable copy, one active writer and a timed recovery procedure. No Palantir installation or graph database is required for these tests.

## Route to Market when a buyer falls through

1. **Reopen only released stock.** The farmer records cancellation, partial rejection, surplus, no response or a below-cost offer. Release outstanding commitments transactionally. Keep the original order history. A single tap can start an assessment without broadcasting a distress signal.
2. **Check the lot.** Ask for weighed kg, unit and moisture basis, crop and variety, grade, inspection time, condition, acceptable destinations, storage options, pickup window and evidence. Treat estimated harvest, camera flags and producer reputation as separate information. Unknown or suspect quality goes to inspection. Do not reroute a rejected lot to a less protected buyer without a documented new disposition.
3. **Compare feasible alternatives.** Show an existing local offer, verified bulk processor or mill, direct buyer, consented cooperative pooling, and storage/drying only where feasible. Show a cash deadline, deterioration uncertainty, minimum load, transport owner, quote age and the amount kept. Keep a real no-sale option. Never invent a buyer, a shelf life or a guaranteed floor price.
4. **Let the farmer decide.** Show both incremental cash recovered and total season margin. A loss-reducing sale can still lose money. Ask before widening radius, sharing details, changing channel, accepting a low offer or splitting a lot. Keep bargaining limits private. When trading is off, offer directions and a private offline comparison with a clear explanation.
5. **Give the buyer a reliable total.** Filter by product form, specification, quantity basis, delivery window, documentation and capacity. Combine non-overlapping lots. Show remaining kg, substitutions requiring approval, route uncertainty and landed cost range. A saved search or a map marker is not a reservation.
6. **Close the loop.** Offer → selection with expiry → verified pickup → received weight and inspection → accepted, rejected or disputed kg → invoice → partial or confirmed settlement. Record paired receipts and handle cancellations, short deliveries, rejects and reallocation. Never infer payment from a transport milestone. Learn from outcomes only after reconciliation.

## Change boundaries

The web app, field queue, API and database must agree on what has been saved. A lost observation or two claims on the same lot are costly. Redis is in scope for cache design. Introducing a service, migrating data or starting training remains a separate implementation decision.

- **Identity.** Scope each request and draft by account, authorized farm, parcel, season and revision. Recheck on change and reconnect. Cancel superseded reads. An offline identity can prepare permitted drafts. The server must reauthorize every submission. Separate farmer identity, producer profile and map location.
- **Evidence.** Carry source type, event and receipt times, unit, scope, age, revision, method and missing reason through displays and exports. Distinguish measured, entered, historical, simulated, inferred and unavailable. Mark provisional agronomy parameters TO VERIFY. Preserve all current safety gates and human approval requirements. Keep AI optional.
- **Persistence.** Use durable client records with stable IDs, acknowledged revisions and explicit conflict states. Add lot allocation and receipt records alongside legacy records. Resolve commitments in one database transaction, with replay-safe requests. Separate historical records without verified inventory from available supply. Read legacy and new formats during transition. Never backfill a guessed grade or quantity.
- **Operations.** Track session wait, first useful action, provider age, contract fan-out, queue age, rejected fields, inventory discrepancies, expired holds, rejected kg and settlement delay. Use redacted correlation IDs. Keep names, farm coordinates, raw photos, credentials and negotiating positions out of metrics. Inspect query plans and write contention on representative seeded volumes before indexing or changing databases.
- **Release.** First run additive schema and readers in isolation, reconcile counts and rehearse restore on a copy. Shadow allocation checks without promising stock. Use synthetic operators, farms and buyers in a closed rehearsal. Stop new commitments for any negative inventory, provenance crossover, lost acknowledgement or permission mismatch. Keep read and resolution paths available. Roll back UI flags and writers, preserve all receipts and queued records, reconcile before resuming. A backup restore alone would discard later commitments.

## Coverage and ownership

The table maps existing work cards to outcomes. The [spiral sequence](spirals.md) sets the order. Test the smallest complete journey early and repeat it as new capabilities are added.

| Milestone | Cards | Exit condition |
|---|---|---|
| Establish farm isolation | R1–R3 | Two farmers cannot see each other's data. IT can reach both farms. Buyers see only authorized procurement data. |
| Protect evidence and stock | 01–06 and offline checks | Field records survive 72 hours offline. The 500-phone test meets both recovery deadlines. Allocations conserve stock. |
| Make entry usable | 07–10, F1–F2 | Start and resume each role on a phone. Farmers can explain the next field action. |
| Connect harvest to cash | 11–16 | Farmer and buyer reconcile the same weighed goods, cost range and payment history. |
| Improve farm decisions | 17–22 | Technique, model, replay and evidence views expose limits and respect permissions. |
| Run country operations | 23, N1–N5, [DASH-01–05](todo.md#dashboard-acceptance-checks), [DB-01–05](todo.md#database-recovery-checks) | Meet all four dashboard deadlines and the one-hour recovery target. IT can trace totals, investigate a case, distinguish GDP from estimated farm activity and reverse a failed release. |
| Verify the whole system | 24 | All three account journeys pass together after interruption, rollback and recovery. The reviewer can reproduce the result. |

The full-stack integration owner signs off each combined journey with the relevant farm or procurement reviewer. Queue work can proceed alongside inventory work after the shared regression cases. Serialize edits to selection, market state and allocation contracts. Keep existing readers until new writes are reconciled. The checklist is the implementation handoff.

Use rice cases as test fixtures. Leave live transactions, external dispatch, model promotion and operational advice disabled. A passing lab result cannot establish field impact.
