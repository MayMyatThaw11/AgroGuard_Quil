# What the farm map can measure

The numbers below have three different sources. Reproductions describe software behavior. Calculated examples show consequences under stated assumptions. Field impact remains unknown without comparable outcomes. MMK means Myanmar kyat. All prices here are synthetic. No market quote, agronomic prescription or gain is implied.

## 1 · A buyer cancels after harvest

**Proposed farmer decision.** Compare options over the same period using the same lot. First check eligibility, condition and timing. A high selling price can leave less cash. These are illustrative inputs for a 5,000 kg lot with 4,800,000 MMK of already-incurred production cost. Assume rejected stock has no further value, no extra disposal cost and full payment for accepted weight.

| Example option | Paid kg × MMK/kg | Additional selling costs | Cash after selling costs | Whole-lot result after production cost |
|---|---:|---:|---:|---:|
| Nearby buyer | 5,000 × 930 | 80,000 | 4,570,000 | −230,000 |
| Distant buyer | 4,750 × 1,020 | 350,000 | 4,495,000 | −305,000 |
| Shared transport to the same distant buyer | 4,750 × 1,020 | 200,000 | 4,645,000 | −155,000 |

At equal acceptance and timing, pooling reduces the loss by 150,000 MMK versus the solo trip. It improves on the local offer by only 75,000 MMK. Another 74 kg rejected at 1,020 MMK/kg would erase that advantage. With no other proceeds, the shared option needs (4,800,000 + 200,000) ÷ 4,750 = **1,052.63 MMK/kg** to break even, or at least 1,053 in whole kyat. The farmer may still prefer earlier cash. Include loading, drying, packaging, commission, transport, storage, expected shrink, financing, payment risk and the actual disposition of rejected goods before ranking. Avoid counting freight twice. If essential costs are missing, show the known subtotal, missing items and a break-even threshold where possible.

**No buyer case.** Preserve the lot, date and prior offers. Check signed commitments, local outlets, alternate approved uses and holding capacity. Let the farmer ask for pooled demand or broaden the search privately. Never treat zero matches as proof of zero demand or zero salvage value. An urgent case needs a named follow-up and time, including when offline. Record the next-best feasible alternative at decision time. Without that evidence, report realized receipts only.

## 2 · A company needs a reliable shipment

| Reproduced case | Calculation | Operational consequence |
|---|---|---|
| Two processors select from one listing | 5,000 kg listed. Two separate 4,000 kg offers both became selected in an isolated store. 8,000 − 5,000 = **3,000 kg uncovered**. At most 62.5% of the selected quantity can come from that stock. | A selection is insufficient proof of availability. Reserve against the lot and the order atomically. Show the second buyer at most 1,000 kg available, with a 3,000 kg gap if a partial is accepted. |
| Budget range crosses the buyer limit | The current supply function returned 1,035–1,056 MMK/kg for a synthetic 5,000 kg rice listing at 1,000 MMK/kg, 50 km input distance, and a 1,035 ceiling. It returned `within`. The upper scenario exceeds the ceiling by 21 × 5,000 = **105,000 MMK**. | Call it “May exceed budget”. Require a confirmed freight quote for commitment. Demo tariffs, route approximation and a reference ask cannot establish delivered cost. |
| Partial intake, calculated illustration | If a fixed 5,175,000 MMK total is still owed and only 4,750 kg are usable, cost rises from 1,035 to **1,089.47 MMK per accepted kg**. | Recompute with actual payment terms, deductions, reallocations, tax, handling and returns. A zero accepted quantity makes cost per accepted kg undefined. |

Source anchors in `backend/agriquill/agriquill` are `market.py:162–209,305–344`, `season_match.py:218–234`, `supply.py:21–72`, `haul.py:14–35` and `market_api.py:278–300`. The direct-offer test used a temporary SQLite store, one synthetic seller and two processors. Each offered quantity was individually within the listing. The test exercised domain functions sequentially. It does not demonstrate a concurrent failure or a completed sale. Seasonal reserves use a separate remaining-quantity check. Test both paths against one inventory balance.

The outlook uses counted supply and weighted demand. An unverified 10,000 kg request alone contributes 5,000 kg to this indicator under the present 0.5 weight. That is a heuristic. Report original requested kg, qualified kg, allocated kg, received kg and paid kg separately. The nine product keys in `market.py:18–29` do not identify paddy versus milled rice, grade, or the shrimp, fish and poultry outputs of a mixed simulation. Do not silently list unsupported products as generic produce.

## 3 · The farmer wants a better technique

- **Tube reading and water.** The smoke case predicts −17 cm and the next preset is −14 cm. The signed residual is +3 cm. Both values are simulated. The displayed 1,600 m³ equals a 16 cm uniform layer on 1 ha. A below-ground tube reading is a water-table position. Converting that deficit directly into a pump order would require soil storage, seepage, conveyance, effective rainfall, stage and local calibration. Track meter change per irrigated ha, pump hours, energy, yield and adverse events. Compare paddies matched on season, soil and management. [AWD field monitoring and flowering considerations](https://www.agritech.tnau.ac.in/agriculture/pdf/csa_pdf/Alternate_wetting_and_drying_in_irrigated_rice_InfoNote.pdf#page=4) · [FAO irrigation water needs](https://www.fao.org/4/s2022e/s2022e04.htm)
- **Rice plus fish.** The connected test returned (1 − 0.1) ha × 4 t/ha = 3.6 t rice and 100 × 80% × 0.5 kg = 40 kg fish. Compared with rice alone, 400 kg rice is displaced. With equal rice prices and no other changes, the fish price per kg must equal ten times the rice price per kg just to offset displaced revenue. Add incremental costs divided by 40 kg for the margin threshold. The tested missing-cost margin stayed unknown. Check water compatibility, refuge area, chemical history, survival, feed, labor, disease controls and local demand separately for each species. [FAO integrated pest management in rice and fish systems](https://www.fao.org/4/y1187e/y1187e33.htm)
- **Technique trial.** Farmer chooses an objective and a feasible alternative. A reviewer checks constraints, the operator locks the assumptions, and the farmer logs implementation and exceptions. Compare costs, labor, water, inspected quality, saleable yield and net receipts on the same area and time basis. Keep failed trials and missing follow-ups in the denominator. A training drill cannot certify a field result.

## 4 · The operator evaluates regional and AI evidence

Recounted the local versioned release used by `api/benchmarks.py:10–73`. Each comparison requires the same region, crop and season and exactly one row at the nearest earlier period.

| Check | Result | Decision |
|---|---|---|
| Historical coverage | 3,143 rows, 41 crop IDs, 15 region IDs. 2,678 rows have a prior match (85.2%). 465 lack one. 71 of the matches span a gap longer than a year. | Name both periods and any gap. Do not label every change annual. No inferred GDP, failed farms or realized savings. |
| Ayeyarwady paddy | Edition 2371, table 3.03, PDF p.106. 9,953,729 × 1.016 ÷ (5,124,596 × 0.4047) = 4.876258 t/harvested ha. Prior 4.614778. Difference +0.261480, about +5.67%. | Display 4.88, 4.61 and +0.26 with an unrounded-difference note. Season unspecified. Keep preview, editable application and undo separate from harvest records. |
| Frozen 2024 temporal check, 175 pairs | Mean absolute error in t/ha. Last available 0.28057, historical mean 0.29529, ridge 1.03777, XGBoost 0.39006, MLP 0.34028, blend 0.34754. XGBoost error was 39.0% above last available. | Prefer last available as the benchmark for this comparison. No evidence here for deploying a field predictor. Stored metrics were inspected, training was not repeated. Report run version because previous reruns differ. |

Validate by publication availability as well as harvest period. The two displayed Ayeyarwady rows have a recorded availability date of 2026-06-19. They cannot justify a 2024 real-time prediction as then-known inputs. Inspect the exact as-of training matrix, revision history and target dates before a promotion decision. Split entire reporting periods together, add a release-lag gap, hold out regions and test unseen farms separately. Random rows can mix information across periods. [Scikit-learn time-ordered validation](https://scikit-learn.org/stable/modules/generated/sklearn.model_selection.TimeSeriesSplit.html)

Require reproducible runs, crop and region errors, prediction interval coverage, missingness, drift, review cost and failure examples. Retain the approved baseline when a challenger fails a predeclared threshold, a critical slice regresses or evidence is sparse. A language model may explain an already sourced result. It must abstain on unavailable information and cannot authorize equipment, grading, transactions or compliance.

## National accounts and forecasting

**IT-only country report.** Put three views next to each other for the same country and accounting period. Each value carries its geography, reference period, source edition, publication date, units, price basis, coverage and status. Never add farm activity to published GDP. The national accounts already aim to cover domestic production.

| View | What to show | When to withhold a result |
|---|---|---|
| Enrolled farms | Unique users and farms, active farms, reporting farms, represented harvested hectares, production by commodity, verified stocks, value of output and intermediate inputs where available. | Show missing records and denominators. A farm with three accounts is one farm. Exclude demos, voids, superseded reports and duplicate cooperative summaries. Separate harvested area across cycles from unique physical land area. |
| Forward outlook | Expected harvest window, forecast harvested area × forecast yield per parcel and crop, forecast range and subsequent observed error. Show expected volume, physically harvested quantity and committed stock separately. | A missing report is unknown. For an incomplete season, add observed harvest to forecasts for the remaining area only. Suppress invalid intervals, forecast dates beyond evidence and unvalidated claims of accuracy. |
| Official Myanmar accounts | Published national GDP, agricultural sector value added and compatible share of GDP, with release vintage, revisions and links. Display the official figure unchanged. | Do not divide nominal MMK by constant-price GDP or mix fiscal periods. Do not mix a crop-only numerator with a broader agriculture, forestry and fishing series under the same label. Show the latest compatible period or unavailable. |

### Calculation rules

1. **Coverage.** Reporting farms ÷ enrolled farms measures response. Represented harvested area ÷ comparable official harvested area measures coverage for that same crop, season and geography. Neither establishes representativeness. Keep unknown-area records visible. Require reviewed geographic assignments before inclusion. Provide an unassigned bucket.
2. **Farm gross value added (GVA).** For reporting units with comparable accounts, value output at basic prices and subtract intermediate goods and services consumed in production at purchasers’ prices. Include own use and inventory changes consistently. Avoid counting a harvest again at sale or counting the buyer's resale as farm output. Wages, fixed equipment purchases and loan principal do not belong in intermediate consumption. Show the subset with complete accounts. Never substitute profit, receipts or tonnes for GVA. [UN national accounts guidance](https://unstats.un.org/unsd/publication/SeriesF/seriesF_85.pdf#page=13)
3. **National GDP.** The production approach sums value added across industries and includes taxes less subsidies on products where required by the valuation basis. Use published national accounts as the reference. Show an official sector share only with matching definitions. The Myanmar CSO Yearbook distinguishes current and constant prices in [table 8.01](https://www.csostat.gov.mm/FileUpload/cso/FileDownload/MSYB%202024%20-%20Part-2.pdf#page=24) and [table 8.02](https://www.csostat.gov.mm/FileUpload/cso/FileDownload/MSYB%202024%20-%20Part-2.pdf#page=25). Cross-check the broader [World Bank agriculture, forestry and fishing series for Myanmar](https://data.worldbank.org/indicator/NV.AGR.TOTL.ZS?locations=MM). Preserve differences in coverage and revision dates.
4. **Country estimates.** Start with reporting farms only. A national estimate needs a validated population frame, compatible regional crop and farm-size strata, documented weights, nonresponse and duplication checks, and independent backtesting. Require a statistician to review non-covered strata and uncertainty. Enrolling every customer does not establish national coverage. Even a complete farm census would still omit other industries. Leave national GDP forecasts unavailable until a separately validated macroeconomic method exists.

### Worked acceptance cases

These examples are synthetic checks of arithmetic and labeling.

- **Reported GVA.** Three enrolled farms, two complete accounts and one missing input ledger. The complete farms have total output of 30 million MMK and intermediate consumption of 12 million MMK. Show **18 million MMK for 2 of 3 farms**. Keep the third farm's GVA unknown and do not scale to 27 million. A cooperative resale changes neither figure.
- **Harvest concentration.** Two unharvested plots are forecast at 10 ha × 4 t/ha and 5 ha × 3 t/ha in one drying window. Expected volume is 55 t. If all require drying in that window and 40 t of unallocated capacity is confirmed, flag a **possible 15 t gap**. If the first plot later produces 36 t, revise the outlook to 36 observed + 15 forecast = 51 t. Do not count its old 40 t forecast again. Recheck capacity before assigning a response.
- **Shock sensitivity.** A hypothetical 10 t reduction at a fixed basic price of 500,000 MMK/t lowers output by 5 million MMK. If intermediate consumption also falls by 1 million, estimated GVA falls by 4 million in scope. This is a scenario for the covered farms. It cannot establish a national GDP loss or attribute the change to one weather event.

### Forecast release test

Freeze inputs by availability date. Compare parcel forecasts with the last comparable season and a simple regional baseline on the same eligible records. Report area, yield and volume separately. For groups report absolute error in tonnes, signed bias and interval coverage at each horizon. Include unscored farms and reasons. Reconcile totals up the geographic hierarchy. Test correlated monsoon shocks by region and season before publishing an aggregate interval. Never sum parcel percentiles and label the result a calibrated national band. Show revisions as new vintages alongside the original forecast.

## 5 · Measurement criteria

During development use these definitions to check the calculations on synthetic fixtures. Keep human outcomes and financial impact unmeasured. The field research below is deferred until after implementation and verification.

| Role | Measure | Evidence and guardrail |
|---|---|---|
| IT | Time to restore = verified recovery minus first incident. Lost writes = submitted unique IDs minus acknowledged, pending and explicitly resolved IDs. | Reconcile disjoint states by account, parcel and revision. Include outages. Any unexplained missing ID stops rollout. |
| Farmer | Cash improvement = actual net receipts minus contemporaneous alternative net receipts. Unsold share = unallocated saleable kg / released saleable kg at deadline. | Track cancellation, downgrade, disposal and time to payment. Report missing alternatives and quality separately. |
| Farmer before harvest | Independent correct actions / reviewed tasks in each wording variant. Compare local minus standard completion rates in percentage points. Measure median time to a verified follow-up. | Use equivalent tasks, alternate order, group by language and township, and record misunderstood units, wrong fields, safety errors and abstentions. Test with local speakers. No effect size has been measured. |
| IT national desk | Forecast bias, share of eligible farms reporting on time, investigated alerts confirmed, unresolved kg and time from failed release to recovery. | Preserve observation and forecast vintages. Show missing districts, flagged duplicates and recovery work separately. No national extrapolation from raw participation. |
| Buyer | On-time fill = accepted compliant kg by deadline / contracted kg, capped per order. Report excess separately. | Track invoice cost per accepted kg, missing paperwork, disputes, rejection and delivery delays. One lot cannot fill two orders. |
| All three | Task completion without assistance, wrong-context attempts, median time and recovery after interruption | Separate device, language, role, connectivity and sample count. Do not pool practice with live outcomes. |

**Deferred field validation.** Use moderated walkthroughs in English and Burmese with varied literacy, connectivity and buying volume. Obtain consent before recording. Check how participants explain each decision. Define the comparison and sample size with the relevant reviewers before estimating impact. Monetary return, yield gain, water savings and avoided loss remain unknown.
