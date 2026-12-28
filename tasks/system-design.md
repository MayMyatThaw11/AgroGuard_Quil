# Farm map system design | Lab verification at regional and national scale

[Main brief](plan.md) · [Existing work cards](todo.md) · [Reproduced failures](review.md)

The agreed goal is gradual expansion to nationwide use. This draft identifies what has to survive expansion. Proposed components have not been deployed or benchmarked.

## One field reading through the system

| Point | Who owns the record | What happens when something fails |
|---|---|---|
| Farmer records depth and wind | The phone saves a stable submission ID, revision, account, farm, device, observed time and original values. | Show “Saved on this phone” only after storage succeeds. Keep the form open if storage is full. |
| Phone reconnects | FastAPI checks current permission, device assignment, time, units and values. The database saves accepted values, a receipt and pending follow-up work in one transaction. | If the response is lost, retry with the same ID. Return the original receipt for an identical submission. Treat changed content as a correction requiring review. |
| Phone receives receipt | Match the exact ID and revision. Show which values the server received. | If wind is rejected, retain it for correction. Never erase a newer reading because an earlier one arrived. |
| Worker processes the receipt | The database keeps a pending job with a stable event ID. The worker records each completed effect against that ID. | Recover expired claims after a crash. Retry transient errors with increasing delays and a limit. Put permanent failures in the IT review list with the original reference. |
| Farm and country reports refresh | Rebuild affected field summaries, then township and country totals from versioned records. Redis may hold copies of approved results. | Show data through a stated time and coverage. A late correction replaces the affected contribution. Watch for a slow report while the underlying records remain available. |

If the phone saves a reading and the server never sees it, only the device can report that pending item. The IT dashboard can show last contact and any previously reported backlog. A silent phone does not prove its queue is empty.

## Findings that change the original checklist

Source paths below start in `AgroGuard-Unified/backend/agriquill/agriquill`. These are source observations. Execution tests for the proposed design remain open.

| Parent cards | Existing gap | Proposed release condition |
|---|---|---|
| 02–03, 18 | `telemetry.py:114–166` commits accepted metrics individually and appends the separate audit record afterward. A crash can interrupt that sequence. | Crash after database commit and before audit append. Replay the persisted work, reconcile IDs, prove one logical receipt and one audit effect. Flag missing or duplicated evidence before relying on that history. |
| 06, 11, 15 | `market.py:305–344` updates the selected offer. The review selected 8,000 kg from 5,000 kg. | Authorize and reserve against lot and order balances in the same database transaction. Use stable request IDs. Two simultaneous buyers, a stale cache and a retried response cannot create a negative balance. |
| 23, N4–N5 | `jobs.py:78–165` keeps status and running tasks in process memory. The scheduler can start per process when enabled. | Store run status and claims durably before scaling workers. Enforce one scheduled run per job and time window. Restart midway, inspect status from another process and confirm the same result with no duplicate notification. |
| 08, 23 | `cache.py:88–123` already shares concurrent fetches inside a process. Process-local entries do not coordinate multiple hosts. | Count repeated provider requests, cache hit rate and cold-start latency. During Redis loss, critical writes still work and optional data has a bounded fallback. |
| N1–N3 | `telemetry.py:181–194` can return all matching readings for a time range. Large reports could compete with field capture. | Bound time windows and page sizes. Benchmark a national report while phones reconnect. Confirm no loss of acknowledged IDs, no duplicate totals and a visible report cutoff. |

## Proposed engineering stages

| Stage | Minimum design | Move forward when |
|---|---|---|
| Local rehearsal | Reuse FastAPI and SQLite. Test durable receipts, a database work queue, one scheduler and interrupted sync. | Reconcile all acknowledged work. Record query latency, write waits and backlog age under the selected load. |
| Regional load test | Test PostgreSQL with one active writer, a standby on a separate host and independent backups. Verify photo storage separately. Add Redis for repeated reads where measurements justify it. Keep jobs recoverable from the database. | Compare old and new readers on a copy. Rehearse migration and rollback. Prove safe service within one hour of host loss and reconcile all confirmed work. Record resource use and recovery time. |
| National reporting | Keep operational writes separate from report scans. Update affected farm, crop and day summaries as records change. Publish revised national farm totals within an hour. Archive large photos separately with farm permissions and durable references. | Add partitioning, more workers or a separate analytics store only after measured query or recovery limits are exceeded. Rehearse regional outages, backlog replay, correction and restore before widening coverage. |

## Redis and the queue serve different needs

- **Cache first candidates.** Provider weather by grid, forecast issue and units. Soil by location, depth and source version. Regional releases by verified version and filters. Preserve source time separately from cache time. Expiry does not establish agronomic freshness.
- **Keep private reads scoped.** Start with public reference data. If private summaries are cached later, authorize first and include farm, data revision and access scope in the key. Invalidate affected entries after commit. Prevent a slow old read from repopulating the active revision. [Redis cache-aside guide](https://redis.io/docs/latest/develop/use-cases/cache-aside/)
- **Never use a cached number to commit stock.** Read current balances inside the transaction. If the database is unavailable, a farmer can save a draft but neither party receives a confirmed reservation. Do not cache access codes, raw photos or private negotiating limits.
- **Keep the queue recoverable.** Start with a pending-work table in the same database as the originating change. A worker claims the record for a limited time. Acknowledge completion after its effect is durable. Keep a history of attempts and a controlled manual retry. Add a separate broker only if queue age or write contention breaches the agreed target. Cache eviction must never delete the only copy of work.
- **Protect intake during overload.** Prioritize field submissions and order receipts over forecast rebuilds. Limit concurrent retries, delay optional reports and show their last verified time. Track oldest queued item, retries, failures awaiting review, repeated IDs and time to drain a reconnect burst.

## Hybrid lab workload

**Agreed test profile.** Combine farmer entries and optional photos with 100 simulated or connected devices. One report per device every 15 minutes gives 96 per device per day, 400 fleet reports per hour, 9,600 per day and 288,000 in 30 days. These are scheduled reports. Count received reports, duplicates, missing intervals, individual metric rows and manual entries separately. A report containing depth, temperature and battery voltage produces three metric values.

**Where records wait.** A farmer's phone and a sensor gateway have separate failure paths. A server cache or worker cannot recover a message the server never received.

| Source | During a connection loss | When service returns |
|---|---|---|
| Phone | Keep authorized entries and their photo references in durable device storage. Confirm each local write before clearing the form. Show capacity warnings and pending counts. | Recheck assignment, resend by stable ID and reconcile each field. Preserve rejected attachments for correction. Show receipt status separately from local save status. |
| Sensor | Require evidence that the device, gateway or upstream service can buffer reports for the target duration. Preserve original device time and sequence when available. | Accept backfill as history. Keep the newest valid observation current. If upstream buffering fails, expose missing intervals without fabricating measurements. |
| Both sources | Record manual checks independently even when they concern the same device and timestamp. Distinguish a human tube check from a radio reading. | Preserve both sources and flag disagreement for review. A newer arrival alone cannot validate an older measurement. Keep simulated input out of real advice, inventory and national totals. |

**Current constraints.** The web app resizes photos to at most 1,280 pixels on the long edge and embeds a JPEG as Base64 in the browser queue. The server caps decoded evidence at 2,000,000 bytes. A maximum-size photo alone takes about 2.67 million Base64 characters before the surrounding form. The current one-key queue can lose a write on a storage error. Measure actual photo sizes, free space and reload recovery on the target phones before setting an attachment budget. See `lib/photo.ts:1–20`, `lib/fieldQueue.ts:35–62`, `api/main.py:1049–1113` and `telemetry.py:11–28,146–166`.

**Review gap for cards 02, 03 and 18.** The current reading key is device, metric and observation time. Source is a separate column. Test a manual and sensor reading at the same instant, then retry each. Preserve independent observations once each and report conflicting revisions. Test duplicate radio delivery through both gateways before choosing the event identity. Extend the existing receipt contract before migrating historical records.

### Agreed 72-hour outage

**Scope.** The test begins on an enrolled device that has completed a successful online setup. Disconnect internet access for three days. Phones must retain permitted field entries after the app closes. Sensors continue sampling if powered. For each gateway, provision at least 288 scheduled reports per attached device plus space for metadata and retries. Verify where the copy lives before the failed link. The TTN and ChirpStack webhook handlers in `api/main.py:1049–1075` cannot establish what a disconnected device or gateway retains.

| Moment | Farmer experience in the lab | Required evidence |
|---|---|---|
| Before leaving coverage | Verify the farm, usable local space, last sync and offline readiness. | Reopen with internet disabled. Block private screens on an unconfigured phone or when the wrong account is active. |
| Hours 1–72 | Show the assigned field, pending record count, last verified time and whether each photo is saved. Keep stale data visibly dated. | Close and reopen the app, restart the phone and interrupt a write. All locally confirmed entries recover under the original account. |
| After 72 hours, still offline | Keep existing records. Warn that the tested window has ended. If permission or space is exhausted, keep unsaved work visible and explain how to recover. | No silent deletion, overwriting the oldest entry or automatic renewal of authority. Offline sales remain drafts until the server checks stock. |
| Reconnection | Recheck identity, submit current and queued records, then show confirmed, pending and rejected items separately. | A second outage during replay must be recoverable. Preserve the time observed, time received, source and rejection reason for each item. |

**Offline restart is unverified.** The current web queue tracks connection changes while the page is open. The reviewed app source did not show a service worker or equivalent offline launch support. Test a previously enrolled device with the browser fully closed. Keep only the approved field screen, language files and required local resources available offline. Keep private data separate from shared static resources. See `farmsim/index.html:42`, `lib/useFieldQueue.ts:43,80–89` and `lib/fieldQueue.ts:39–63`.

**Freshness.** The source health check in `telemetry.py:42,192–216` uses six hours for LoRaWAN and AgroGuard readings and 72 hours for manual readings. These are current software settings. They do not establish agronomic safety. Keep tighter workflow checks in force. A three-day-old reading uploaded now cannot reset a live sensor warning by virtue of its upload time.

**Agreed phone workload.** Support 30 manual entries and 10 photos per phone per day. Over three days that gives 90 entries and 30 attached photos. Use this quantity to provision storage and test recovery. Never discard an existing entry when a new one exceeds the test volume.

At the current server limit, 30 × 2,000,000 bytes gives **60 MB of photo files per phone**. The current Base64 representation takes about 80 million characters for those images alone. Neither figure guarantees how much free space the browser needs. Measure actual file sizes, queue metadata, temporary upload copies and available storage on target phones.

**Proposed storage change.** Keep each photo as binary data in device storage with a stable link to its field entry. Confirm the entry and its attachment reference together. If the photo cannot be saved, preserve the form and explain the failure. A farmer can explicitly remove an optional photo. During sync, distinguish a confirmed reading from pending evidence. A retry must recover the original link without creating another observation.

### Phone reconnection scenarios

The agreed regional test starts with **500 phones reconnecting at the same time** after a full 72-hour outage. Use 25 and 100 phones for smaller rehearsals. Add the same 28,800 queued sensor reports to each run. The photo totals assume every file reaches 2 MB. MB and GB are decimal.

| Phones reconnecting together | Manual entries | Attached photos | Maximum photo files combined |
|---|---:|---:|---:|
| 25 | 2,250 | 750 | 1.5 GB |
| 100 | 9,000 | 3,000 | 6 GB |
| 500 | 45,000 | 15,000 | 30 GB |

**Current blocker.** The phone sends the reading and photo in one request. The server saves the photo first. The phone waits for that request before sending the next reading. Sending the same reading again with an added photo risks losing the link because duplicate readings are skipped. See `lib/api.ts:726–731`, `lib/fieldQueue.ts:82–87`, `api/main.py:1083–1112` and `telemetry.py:148–156`.

**Proposed receipts.** Show “Saved on this phone” after a durable local save. After the server commits the reading and attachment reference, return a stable ID and show “Reading synced · photo pending”. Upload the photo separately. Verify the file and farm ownership, then confirm its link to the reading. Keep the local photo until that confirmation arrives. Hold decisions that require the photo until verification succeeds.

**Agreed recovery deadlines for 500 phones.** Both clocks start when connectivity returns. Exclude [verified server downtime](#overlapping-outages) only for the affected upload path. Run the test with known valid inputs. A record may include several measurements. Request and database write counts depend on batching and storage.

| Counted sync time | Required result | Minimum average for the queued work |
|---|---|---|
| 30 minutes | Durable receipts for all 45,000 manual entries and 28,800 sensor reports. Each expected attachment has a reference. | 73,800 records / 1,800 seconds = 41 records per second. |
| 6 hours | All 15,000 files verified, linked to the correct farm and entry, and acknowledged to the phone. | 2,500 photos per hour. At 2 MB each, the files alone need about 11.11 Mbps across the fleet. |

At the size limit, sending 30 GB as Base64 would take about 40 GB, or 14.81 Mbps over 6 hours. These calculations exclude live traffic, request overhead, retries and connection gaps. The current upload flow cannot guarantee separate deadlines.

**Proposed pass rule.** Compare the expected IDs and revisions with receipts at 1,800 and 21,600 seconds. One unconfirmed valid item at its deadline fails that part of the test. Repeated receipts cannot make up for a missing ID. A worker restart or retry never resets either clock. Run invalid inputs separately to verify that rejected items remain visible and recoverable.

Start all 500 sessions together. Limit concurrent photo transfers and spread out retries with increasing, randomized delays. Reserve capacity for new observations and orders. Rotate through farms so one large upload cannot stall other queues. Give IT a list of stalled phones by age of oldest pending receipt. Record connection gaps separately and show missed deadlines even if a phone later recovers.

**Proposed stress test.** Repeat the regional test with an empty Redis cache, 100 sensors reporting together and live work arriving. Interrupt a photo upload, restart the worker between receipts and retry a lost confirmation. Compare original IDs with confirmed, pending, rejected and missing records for each source. Require zero unexplained losses, duplicate effects or links to another farm. Verify the latest reading and historical totals after replay.

Report the median, 95th percentile and worst per-phone wait for a new entry, plus record and photo completion times, oldest queue age, transferred bytes and database waits. Test real gateway power loss separately before making any hardware reliability claim.

### Report timing

**Agreed dashboard targets.** Start a separate clock for each eligible change when the database commits it. A 15-minute sensor schedule still provides at most one scheduled reading per sensor per interval. An earlier reading can arrive during recovery. Preserve its observation time, receipt time and source through every cache and report.

**Proposed measurement.** Stop the clock when a connected user with the relevant view open can see the revision or a newer one containing its effect. Trace the database commit, worker finish, response and screen update by revision. Record server processing and delivery delays separately. For an offline or backgrounded phone show the last verified time, then recheck access and data on resume. Report those gaps separately.

**Decision check.** The current on-site wind check excludes readings older than 30 minutes (`live.py:367–389`). A 07:50 observation accepted at 08:25 after an 08:00 reconnect meets the recovery deadline but is already 35 minutes old. Keep it in history. Recheck age at decision time even when Redis returns a cached report. The software cutoff alone does not establish that field conditions are safe.

| View | Agreed maximum delay | What the user can rely on |
|---|---|---|
| Farmer's own field | 15 seconds | Show the receipt immediately. Use the newest valid observation for the current view. Flag stale or missing evidence. |
| Buyer listings | 1 minute | Publish eligible lots only. Recheck current authorization, available quantity and offer expiry in the reservation transaction. Return the result on commit. |
| IT operations | 1 minute | Show accepted changes, rejected items and visible queue delays. Show last contact for silent devices. A private observation cannot create a buyer listing. |
| IT country totals | 1 hour | Show the included period, reporting farms and missing coverage. Revise affected periods for late arrivals. Preserve forecast versions and official GDP release dates. |

**Current gap.** In the Farm Sim frontend, `components/FieldMonitoring.tsx:51–64` reads on a device, target or retry change. Its 15-second timeout limits one request. It does not schedule updates. The map's `components/farmmap/useOwnFarms.ts:20,120–177` polls every 20 seconds and can load several farms. The farmer's field needs its own authorized update path.

Under `components/`, buyer searches in `farmmap/SupplySearch.tsx:59,116` run on demand. The market panel reloads on dependency changes or local actions (`farmmap/MarketPanel.tsx:125–128,183,196`). Test a change made by a different user while the buyer leaves the screen open.

`StatusBar.tsx:36–49` checks API reachability every 30 seconds while visible. A healthy API can still have stalled jobs. `RegionalRecords.tsx:108–136` fetches regional benchmarks on query changes or retry. Neither view demonstrates the proposed country reporting pipeline.

**Proposed delivery path.** Commit the change and its pending work together. For an open field, send an authorized revision notice after commit and fetch only the changed field. Check the current revision on reconnect or a missed notice. Cancel reads on account or farm change. A short periodic revision check is a simpler fallback to test. With 500 active screens checking every 10 seconds, plan for 50 checks per second on average plus changed data, retries and other traffic. Spread checks out and measure battery and data use.

Workers can combine pending revisions for the same summary while preserving each receipt. Prioritize field updates and keep processing capacity for listings, IT incidents and national summaries. Track the oldest unpublished change in each group. A job that starts only once an hour can miss the one-hour deadline by its entire processing time. Rebuild changed periods throughout the hour and publish a complete, versioned result with time to spare.

Redis can hold a copy of an authorized view by scope and revision. Check the current revision against durable state on fallback. A cache hit cannot reset the source time or grant access. If Redis is down, use bounded database reads and display the last verified time when delayed. Record deadline misses. Never confirm a transaction from a cached listing.

**Example test.** A phone reconnects at 08:00. At 08:25:00 the server accepts yesterday's depth after today's 08:05 reading has synced. By 08:25:15 show both in the farmer's history, keep today's reading current and mark only yesterday's photo pending. By 08:26 show the sync in IT operations. Verify the buyer sees no private field data. At 08:30 check all record receipts and at 14:00 check all photo confirmations.

In a separate test at 08:25:00, release a verified, eligible harvest lot for sale. Check the buyer's listing by 08:26. Include its underlying harvest once in the relevant national production period by 09:25 if newly accepted at 08:25. The sale listing itself contributes no extra production.

### Server failure

**Agreed regional target.** Restore safe online service within 60 minutes of losing the primary database host. Start at failure, including any delay before detection. Stop after an authorized field write, a stock reservation and a worker retry succeed against the recovered system. A green API health check alone cannot pass. This exercise covers one host failure. A wider regional outage needs a separate drill.

**Current gap.** The backend opens SQLite files in the configured data directory (`store.py:55–71`). The append-only ledger reads a separate file (`ledger.py:55–85`) and photos are written under `evidence` (`telemetry.py:81–91`). A database-only restore can leave a reading without its photo or audit record. These source paths provide no measured recovery time.

The [prior migration](../AgroGuard-Unified/docs/RECONCILIATION.md#live-data-migration) stopped writers and verified copies with zero contracts and zero telemetry rows. It did not time a host failure. Verify nonempty data and the expected ledger entry count before trusting any restore result.

**Proposed protection.** Before confirming a transaction, require its receipt, changed balances and pending work to survive loss of the primary host. Test synchronous replication to a separate standby. If the second copy cannot be confirmed, keep submissions pending. Verify durable photo storage before sending a photo receipt. Maintain independent backups and rehearse restoring them separately from standby promotion.

| Elapsed time from failure | Proposed operator action | Evidence needed |
|---|---|---|
| 0–5 minutes | Alert IT through a monitor independent of the primary. Show farmers that entries remain on their phones. Pause new reservations and payment confirmations. | Failure timestamp, alert receipt and visible status for each role. |
| 5–15 minutes | The on-call operator or backup blocks the old writer and checks the standby against the latest confirmed work. | Old host cannot write. Capture the last confirmed transaction and standby position. |
| 15–35 minutes | Activate one replacement writer, reestablish a second durable copy, redirect applications and recover job claims. Keep customer writes closed during checks. | One active writer and scheduler. Verify replication, a known farm assignment and a pending upload. |
| 35–50 minutes | Check receipts, inventory, payment references, evidence links and access. Run controlled writes using a test account. | Stable IDs reconcile and each transaction changes balances once. |
| 50–60 minutes | Reopen verified paths, monitor live writes and notify users. | All service checks pass by minute 60. If any integrity check fails, keep affected writes closed and record a missed target. |

**Proposed recovery test.** Fail the primary immediately after a confirmed reservation. Prevent the original host from accepting writes when it returns. Reconcile acknowledged readings, photos, stock, orders, payment references and pending jobs against independent durable copies. Retry the reservation by its original ID. Require one reservation and one quantity deduction. Rebuild Redis from verified state. Reopen writes only after proving that confirmed records are intact. A single local database and periodic backup alone cannot establish that guarantee.

### Overlapping outages

**Agreed rule.** Pause the affected sync clock only during verified server downtime. Resume with the remaining time. Preserve all pending entries and files. Keep the full wait visible to IT, including the paused time. The 60-minute database recovery target and dashboard deadlines continue to run. A pause cannot extend the validity of a reading, permission, offer or reservation.

| Example with 500 phones reconnecting at 08:00 | Record deadline | Photo deadline | Check |
|---|---|---|---|
| Both paths unavailable from 08:00 to 09:00 | 09:30 | 15:00 | A record confirmed at 09:30 took 90 minutes in total and 30 minutes of counted time. |
| Only photo uploads unavailable from 08:10 to 08:30 | 08:30 | 14:20 | A record confirmed at 08:31 is late. Hold actions needing the pending photo. |
| Record intake fails from 08:05 to 08:15 and a second monitor reports 08:10 to 08:20 for the same path | 08:45 | 14:00 | If both intervals are verified, exclude their combined 15 minutes once. Photo intake stays available. |
| A phone loses signal or the queue is slow while both paths work | 08:30 | 14:00 | Record the cause and time lost. No server pause applies. |

**Proposed verification.** The backend returns a fixed OK response at `api/main.py:292–294,2287–2289`. Check each upload path independently with a controlled submission and its durable receipt. Keep test traffic outside real farm totals. Corroborate failures with server logs or a second independent check. Record the incident ID, affected path and scope, start, recovery, proof and reviewing operator outside the failed host. Keep uncertain intervals visible and counted until verified.

**Proposed calculation.** For each item, subtract the union of verified unavailable intervals for its path and scope from the elapsed wait since reconnection. Count only overlap while the item is pending. An incident after a missed deadline cannot erase that miss. Repeated notices, worker restarts and phone retries cannot extend the allowance. Retain the original and adjusted deadlines, receipt time, full elapsed wait and any explanation for a change.

See the [spiral completion rules](spirals.md) for cross-system acceptance.
