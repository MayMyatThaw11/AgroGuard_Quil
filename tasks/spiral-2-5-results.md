# Spirals 2 to 5 | Results and remaining work

[Sequence and closure rules](spirals.md) · [Work cards](todo.md) · [Engineering register](engineering.csv) · [Systems register](systems.csv) · [Spiral 1 status](spiral-1-decisions.md)

**The main path of each card in Spirals 2 to 5 is written and its tests pass. Some rows are still unbuilt or unproven, and no spiral is accepted yet.** All people, farms, buyers and measurements in these tests are invented. Nothing here shows a result on a real farm.

The project owner asked for these spirals to be built together, before Spiral 1 was signed off. The [closure rules](spirals.md#closure-rules) still apply to each one.

## How to read the states

| State | Meaning |
|---|---|
| Pass | The named tests prove the "Pass when" text of that row. |
| In progress | Some of it is proven. The last column says what is not. |
| Open | Nothing has been credited. |

- Rows ending in C need the full set of screens, languages and conditions. Rows ending in D need a second person to repeat the work. No C or D row passes here.
- A name such as `settlement` is the file `test_agriquill_settlement.py` in the backend tests or `settlement.test.ts` in the web tests. "Browser" is a `.smoke.mjs` file run in Chrome against a temporary server.
- The 25 new operations are covered in the [role register](role-checks.csv). The [role scope results](evidence/role-scope.csv) list all 183 operations for five sessions.

## Checks run on 30 December 2026

| Check | Result |
|---|---|
| Farm map backend, all 106 test files | 1,159 passed, 0 failed |
| Farm map web unit tests | 964 passed, 0 failed |
| Lint and type check | No errors |
| Role scope, 183 operations as five sessions | 915 of 915 as expected, twice with identical results |
| Browser journeys | See the [run record](evidence/spiral-2-5/run.json) |

## Spiral 2: Continuity and stock

30 rows: 10 pass, 12 in progress, 8 open.

| Row | What it covers | State | Proof | What is left |
|---|---|---|---|---|
| E04-A | Market switched off | In progress | `market_access` no gated market request leaves the device unless the market is on; browser `spiralTwo` | No test checks that directions stay available while the market is off. |
| E04-B | Market states and retry | Pass | `market_access` pending, on, off and unavailable are separate market states; `market_access` repeated retries share one request and a later check can recover; browser `spiralTwo` | Nothing for this row |
| E04-C | Full case | In progress | browser `spiralTwo` | Part of the case ran. The full set of screens, languages and conditions did not. |
| E05-A | Correct seller | In progress | `trade_api` a listing uses the farm profile point not the posted one; `trade_api` lot moves need the farm owner; browser `saleToPayment` | A listing is tied to the farm profile and owner. It is not yet required to name a released lot. |
| E05-B | Stale selection | In progress | `market_api` candidate refresh refuses short stock without exposing other orders | No test changes the owner or remaining quantity between opening the form and publishing. |
| E05-C | Full case | In progress | browser `saleToPayment` | Part of the case ran. The full set of screens, languages and conditions did not. |
| E06-A | One stock balance | Pass | `field_stock_gate` parallel allocations are bounded on both sides; `settlement` rejected goods stay unavailable until the farmer decides | Nothing for this row |
| E06-B | Reserve once | Pass | `field_stock_gate` two server processes cannot overbook the same lot; `reservations` a repeated request id returns one offer and refuses changed details; browser `stockConflict` | Nothing for this row |
| E06-C | Full case | In progress | browser `stockConflict`; browser `buyerProcurement` | Part of the case ran. The full set of screens, languages and conditions did not. |
| E08-A | Startup baseline | In progress | browser `fieldBudget` | Desktop Chrome only. No low-end phone was measured. |
| E08-B | Load the map only when needed | Pass | `entry_graph` the farmer workspace never requests the farm index; browser `spiralTwo` | Nothing for this row |
| E08-C | Full case | In progress | browser `spiralTwo`; browser `fieldBudget` | Part of the case ran. The full set of screens, languages and conditions did not. |
| E09-A | Slow farm list | Pass | `farm_identity` a slow contract list is loading, never an empty farm list | Nothing for this row |
| E09-B | Header, parcel and export agree | In progress | `farm_identity` header and export follow the farm shown by the open view | Checked in code. No browser test changes route and then exports. |
| E10-A | Draft returns to its parcel | Pass | `comparison_draft` a 4.1 draft is offered again to the same account, parcel and contract; browser `spiralTwo` | Nothing for this row |
| E10-B | Draft review and discard | Pass | `comparison_draft` a changed contract asks for review and leaves the saved baseline as it was; `comparison_draft` another account, farm or parcel never sees the draft; `comparison_draft` discard removes one parcel and sign-out removes every draft | Nothing for this row |
| E10-C | Full case | In progress | browser `spiralTwo` | Part of the case ran. The full set of screens, languages and conditions did not. |
| SYS-08 | Existing oversold lots | Pass | `field_stock_gate` legacy deficit is quarantined without rewriting history; `reservations` an old store opens with every row and keeps its commitments | Nothing for this row |
| SYS-09 | Competing holds | In progress | `reservations` expired hold returns the stock and cannot be delivered; `reservations` a cancelled sale frees the stock once and makes the lot private | Expiry and cancellation are tested one at a time, not at the same moment as a new selection. |
| SYS-10 | Lost reply | Pass | `reservations` a repeated request id returns one offer and refuses changed details; `reservations` selection writes one stock event with the balance; `field_stock_gate` commit failure leaves candidate and balances intact | Nothing for this row |
| SYS-12 | Cancel old loads | In progress | `entry_graph` the farmer workspace never requests the farm index | `contract_list` the top bar is gone and each role asks for the list at most once. Still to prove: a reply to an old account cannot replace the current one. |
| SYS-13 | Draft and baseline versions | Pass | `comparison_draft` a changed contract asks for review and leaves the saved baseline as it was; `comparison_draft` unreadable or unknown versions are ignored instead of filling the form | Nothing for this row |

Open: E04-D, E05-D, E06-D, E08-D, E09-C, E09-D, E10-D, SYS-11.

## Spiral 3: Field decisions

35 rows: 11 pass, 12 in progress, 12 open.

| Row | What it covers | State | Proof | What is left |
|---|---|---|---|---|
| E17-A | Boundary source | In progress | `field_provenance` example, generated, file, drawn, map-suggested and reviewed outlines all read differently | The contract has no review state, so no screen can show a reviewed outline yet. |
| E17-B | Import receipts | In progress | `onboard_api` a broken row gets a receipt and a retry adds nothing; `onboard_api` a retried field is not stored twice; `onboard_api` onboarding again never drops a field or herd added later | Readings and fields are covered. Repeated device rows are not. |
| E18-A | Missing is not zero | Pass | `field_provenance` a missing, stale or faulty reading is never shown as current; `next_step` A zero reading is a reading, not a gap | Nothing for this row |
| E18-B | Restrictions stay on | In progress | `water_replay` no device or invalid replay; `water_replay` water denied before read and stale revision | No single test reruns a blocked action through refresh, cached weather and replay. |
| E19-A | Same area and units | Pass | `comparison` rice and fish match the worked case; `scale` farm flows over 500 parcels balance water and scale methane by area | Nothing for this row |
| E19-B | Missing costs | Pass | `comparison` any missing shared cost keeps both margins unknown; `comparison` transfer and undo; browser `connectedScenario` | Nothing for this row |
| E19-C | Full case | In progress | browser `connectedScenario` | Part of the case ran. The full set of screens, languages and conditions did not. |
| E20-A | Rehearsal labels | In progress | `field_provenance` fixture records, simulated weather, live weather and failed weather keep separate labels | Missing satellite imagery has no test. Labels in downloads are only tested in the evidence pack. |
| E20-B | Rehearsal changes nothing | Pass | `water_replay` water only projects; `water_replay` no device or invalid replay | Nothing for this row |
| E21-A | Benchmark matching | Pass | `regional_benchmarks` exact record and conflicting filters; `water_replay` ambiguous region cannot transfer | Nothing for this row |
| E21-B | Versioned transfer | Pass | `regional_benchmarks` changed revision; `comparison` transfer and undo | Nothing for this row |
| E21-C | Regional comparison, full case | In progress | `regional_benchmarks` recount prior matches on the reviewed release; `comparison` a missing release blocks the transfer only | The as-of splits belong to the ML work and were not checked here. |
| EF1-A | One next action | In progress | `next_step` A field without a current reading comes before any planned work; `next_step` The earliest allowed job today is next, never one planned for another day | No farmer has confirmed that they can name the plot and the reading behind the advice. |
| EF1-B | Burmese wording | In progress | `next_step` Without a plan the app does not claim there is nothing to do | Needs a native Burmese reviewer. |
| EF2-A | Blocked job is kept | Pass | `followups` a blocked task stays open after a restart; `followups` A server failure keeps the report on the phone; browser `blockedJob` | Nothing for this row |
| EF2-B | One follow-up, closed with evidence | Pass | `followups` a repeated sync creates one request; `followups` it closes only with evidence and only once; browser `blockedJob` | Nothing for this row |
| EF2-C | Blocked job, full case | In progress | browser `blockedJob`; `followups` a second farm cannot see or close it | Run on a phone-size screen in English only. |
| SYS-14 | 72-hour sensor gaps | In progress | `report_gaps` a full buffer accounts for 288 reports over 72 hours; `report_gaps` missing reports are shown as intervals and a late backfill closes them | Software only. Each gateway's buffer limit still has to be measured on the device. |
| SYS-15 | Late readings | Pass | `report_gaps` a backfilled reading never renews or replaces the newest one; `report_gaps` daily means follow the farm day across yangon midnight | Nothing for this row |
| SYS-16 | Cache benchmark | In progress | `report_gaps` an unreadable weather cache blocks neither weather nor a field reading | Redis is not installed, so the comparison was not run. |
| SYS-17 | Old forecast arrives late | In progress | `report_gaps` a slow old forecast cannot replace a newer one | The limit on weather provider requests is not measured. |
| SYS-19 | Pinned regional release | Pass | `regional_benchmarks` reviewed release; `regional_benchmarks` recount prior matches on the reviewed release; `water_replay` ambiguous region cannot transfer | Nothing for this row |
| SYS-20 | Rehearsal stays out of records | Pass | `water_replay` water only projects | Nothing for this row |

Open: E17-C, E17-D, E18-C, E18-D, EF1-C, EF1-D, EF2-D, E19-D, E20-C, E20-D, E21-D, SYS-18.

## Spiral 4: Harvest to payment

35 rows: 16 pass, 9 in progress, 10 open.

| Row | What it covers | State | Proof | What is left |
|---|---|---|---|---|
| E11-A | Unmeasured harvest | Pass | `lots` an unmeasured lot cannot be released and a released lot is capped; `lots` mass must balance with a documented loss | Nothing for this row |
| E11-B | Split and combined lots | Pass | `lots` a split and a combine never count a harvest twice | Nothing for this row |
| E12-A | Paddy is not milled rice | Pass | `reservations` paddy and milled rice never match | Nothing for this row |
| E12-B | Inspection required | Pass | `reservations` unmet or missing evidence blocks selection until an inspection passes; `reservations` a leaf alert asks for an inspection and sets no grade | Nothing for this row |
| E13-A | Landed cost | Pass | `settlement` landed cost names its basis and withholds zero accepted | Nothing for this row |
| E13-B | Cost ceiling | Pass | `settlement` range crossing the ceiling is a possible overrun | Nothing for this row |
| E13-C | Full case | In progress | `settlement` range crossing the ceiling is a possible overrun | Part of the case ran. The full set of screens, languages and conditions did not. |
| E14-A | Fallback options | Pass | `trade_math` the three fallback options give the net amounts in the impact sheet; `trade_math` missing freight shows a subtotal and never a net amount | Nothing for this row |
| E14-B | Private after cancellation | Pass | `reservations` a cancelled sale frees the stock once and makes the lot private; `reservations` nothing is shown to buyers without recorded consent | Nothing for this row |
| E14-C | Full case | In progress | `trade_math` the three fallback options give the net amounts in the impact sheet | Part of the case ran. The full set of screens, languages and conditions did not. |
| E15-A | Partial delivery | Pass | `settlement` receipt shows 4750 accepted with a reason and a duplicate changes nothing; browser `saleToPayment` | Nothing for this row |
| E15-B | Rejected goods | Pass | `settlement` rejected goods stay unavailable until the farmer decides; `settlement` receipt shows 4750 accepted with a reason and a duplicate changes nothing | Nothing for this row |
| E15-C | Full case | In progress | browser `saleToPayment` | Part of the case ran. The full set of screens, languages and conditions did not. |
| E16-A | Same balance on both sides | Pass | `settlement` both sides see one outstanding amount through every entry; `settlement` a paid marker alone never verifies funds; browser `saleToPayment` | Nothing for this row |
| E16-B | Reversals and credits | Pass | `settlement` both sides see one outstanding amount through every entry; `settlement` the buyer cannot credit or reverse a confirmed receipt | Nothing for this row |
| E16-C | Full case | In progress | browser `saleToPayment` | Part of the case ran. The full set of screens, languages and conditions did not. |
| E22-A | Failed section | Pass | `evidence_pack` one failed section marks every format incomplete | Nothing for this row |
| E22-B | Formats agree | In progress | `evidence_pack` pack states scope and coverage the same in every format; `evidence_pack` example history is labelled and never a verified shipment | CSV and HTML are compared with each other, not with the screen. |
| SYS-21 | Milling | Pass | `lots` milling moves paddy into milled rice and not back | Nothing for this row |
| SYS-22 | Expired evidence | In progress | `reservations` unmet or missing evidence blocks selection until an inspection passes | No test lets evidence expire after a lot has qualified. |
| SYS-23 | Cost after rejection | In progress | `trade_math` missing freight shows a subtotal and never a net amount | No test changes the freight after goods are rejected. |
| SYS-24 | Consent | In progress | `reservations` consent expires; `reservations` nothing is shown to buyers without recorded consent | The record of who had already seen a withdrawn lot has no test. |
| SYS-25 | Second delivery notice | Pass | `settlement` receipt shows 4750 accepted with a reason and a duplicate changes nothing; `settlement` rejected goods stay unavailable until the farmer decides | Nothing for this row |
| SYS-26 | Corrections | Pass | `settlement` both sides see one outstanding amount through every entry | Nothing for this row |
| SYS-27 | Correction during export | In progress | `evidence_pack` one failed section marks every format incomplete | No test corrects a record while an export is running. |

Open: E11-C, E11-D, E12-C, E12-D, E13-D, E14-D, E15-D, E16-D, E22-C, E22-D.

## Spiral 5: IT and national reports

34 rows: 15 pass, 4 in progress, 15 open.

| Row | What it covers | State | Proof | What is left |
|---|---|---|---|---|
| E23-A | Recovery view | Pass | `recovery` recovery view separates a healthy api from a stopped service; `recovery` recovery view names the farm with a stale feed; browser `adminDesk` | Nothing for this row |
| E23-B | Audited retry | Pass | `recovery` failed job survives restart and is retried once; `recovery` recovery view shows a rejected sync without personal data; `recovery` it recovery reads and retries are in the access audit | Nothing for this row |
| E23-C | Full case | In progress | browser `adminDesk` | Part of the case ran. The full set of screens, languages and conditions did not. |
| EN1-A | Count farms once | Pass | `reports` country report counts a farm with several users once | Nothing for this row |
| EN1-B | Totals trace to records | Pass | `reports` unresolved geography stays separate and reconciles; `reports` it drills from country to user and source record; `reports` restricted accounts cannot read reports or exports | Nothing for this row |
| EN1-C | Full case | In progress | browser `adminDesk` | Part of the case ran. The full set of screens, languages and conditions did not. |
| EN2-A | Capacity gap | Pass | `reports` outlook is 55 t with a 15 t gap then 51 t | Nothing for this row |
| EN2-B | Original outlook kept | Pass | `reports` outlook keeps the first vintage and reads recorded harvests | Nothing for this row |
| EN3-A | Official figures | Pass | `reports` share needs the same sector period and price basis; `reports` official vintages are kept and never overwritten | Nothing for this row |
| EN3-B | Value added | Pass | `reports` two farm value added is 18 million; `reports` resale duplicates and other periods cannot inflate value added | Nothing for this row |
| EN4-A | Shared sensor failure | Pass | `recovery` shared sensor failure is not reported as low water; `recovery` old separate silences are not joined | Nothing for this row |
| EN4-B | One case owner | Pass | `recovery` case has one reviewer and opening twice keeps one case; `recovery` each farmer sees only their own follow up | Nothing for this row |
| EN5-A | Release versions | In progress | `release` changed parts name what a regression can come from | The changed part is named. The test group that received it is not recorded. |
| EN5-B | Language pack rollback | Pass | `release` faulty language pack stops the release and keeps the current one; `release` rollback rehearsal keeps unsent phone readings exactly once | Nothing for this row |
| SYS-28 | One run per period | Pass | `recovery` two schedulers share one run per period; `recovery` scheduled failures stop after the retry limit | Nothing for this row |
| SYS-29 | Stalled work | Pass | `recovery` an abandoned run is shown as stalled; `recovery` recovery view separates a healthy api from a stopped service | Nothing for this row |
| SYS-31 | Corrected harvest | In progress | `reports` corrected harvest replaces its earlier figure | Totals are recalculated in full. Incremental updates are not built. |
| SYS-34 | Unknown periods | Pass | `reports` no complete return is unknown not zero; `reports` resale duplicates and other periods cannot inflate value added; `reports` official vintages are kept and never overwritten | Nothing for this row |
| SYS-35 | Case privacy | Pass | `recovery` each farmer sees only their own follow up; `recovery` shared sensor failure is not reported as low water | Nothing for this row |

Open: E23-D, EN1-D, EN2-C, EN2-D, EN3-C, EN3-D, EN4-C, EN4-D, EN5-C, EN5-D, SYS-30, SYS-32, SYS-33, SYS-36, SYS-37.
## What software cannot close

- **Burmese wording.** A native speaker has to review the new text. Follow the [review protocol](myanmar-field-review.md).
- **Real devices.** A phone in airplane mode, 72 elapsed hours offline and each gateway's buffer limit need hardware.
- **Independent repeats.** Every D row needs a reviewer who did not write the code.
- **Forecast accuracy.** SYS-33 needs held-out seasons and belongs to the machine learning work.
- **Infrastructure.** SYS-16 needs Redis. SYS-36 and SYS-37 need a second database host to practise a move and a recovery.

## Decisions for the project owner

1. **Lost farmer card.** A card code works once. A farmer who signs out or loses the phone cannot sell again until someone issues new access. There is no screen for that yet.
2. **Farmers with an access code.** They need a separate sign-in to sell, because the access code takes priority over the card.
