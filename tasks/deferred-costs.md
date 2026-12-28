# Deferred cost worksheet

Inactive planning notes. Revisit only after the whole system passes implementation review. Recheck rates and use measured resource needs at that point. No hosting or staffing decision is needed now.

## Regional pilot costs

**Illustrative 30-day workload.** If 500 phones are active every day at the agreed daily volume, plan for 450,000 manual entries and 150,000 photos. Add 288,000 scheduled sensor reports. At the 2 MB file limit, new photos alone could total 300 GB in 30 days. The reconnect test sets peak concurrency. It does not establish the number of daily users or their average photo size.

**Agreed cost approach.** Compare the cheapest configurations against the same release checks. Price the lowest passing configuration again with observed usage before choosing a cap. No provider, data location or retention policy has been selected.

### Monthly comparison

Planning example in USD using public Amazon Lightsail rates checked 26 December 2026 for [Singapore](https://docs.aws.amazon.com/lightsail/latest/userguide/understanding-regions-and-availability-zones-in-amazon-lightsail.html). Compare the [Linux, database and bucket bundles](https://aws.amazon.com/lightsail/pricing/) without introductory credits. Validate region availability, data handling and actual access from the pilot townships before using real records.

| Candidate | Database cost | Total without dedicated Redis | Total with dedicated Redis | What could disqualify it |
|---|---:|---:|---:|---|
| A · Team runs primary and one synchronous standby on separate 2 GB servers | 2 × $12 = $24 | $55.75 | $62.75 | The operator must promote safely and rebuild a second durable copy within the hour. Disqualify if provisioning, copying or on-call delays break the deadline. |
| B · Team keeps a second standby ready | 3 × $12 = $36 | $67.75 | $74.75 | Still needs an operator to isolate a failed primary, choose a current standby and verify replication before reopening. |
| C · Managed PostgreSQL with encrypted storage and high availability | $60 | $91.75 | $98.75 | Verify app reconnect, transaction durability and standby recovery during a real drill. Provider failover alone cannot prove the app meets its deadline. |

The lowest candidate to test is A when trained cover is available. For an IT lead working alone, test C first. The $36 monthly difference between A and C buys managed database operations. If self-management takes two additional hours a month at an illustrative $18 per hour, that saving disappears. In all cases assign someone to verify the app and handle exceptions.

### Shared monthly costs

| Component | Assumption | USD |
|---|---|---:|
| Web, API and worker | One 2 GB Linux host. Serve the built frontend and run a bounded worker. Store queued work in PostgreSQL. | 12.00 |
| Independent monitoring | One separate 0.5 GB Linux host for lightweight receipt checks and incident timestamps. Verify alert delivery and memory use. | 5.00 |
| Private photo storage | One $5 bucket with 250 GB included. Model 300 GB retained all month. Add 50 GB × $0.025. | 6.25 |
| Isolated backup account | A second $5 bucket with a separate copy of the photos plus 50 GB for compressed database exports, logs and audit history. Add 100 GB × $0.025. | 7.50 |
| Restore exercise | Allow $1 for short-lived test compute. Replace this allowance with actual [hourly billing](https://docs.aws.amazon.com/lightsail/latest/userguide/amazon-lightsail-frequently-asked-questions-faq-billing-and-account-management.html) and transfer charges after the first isolated restore. | 1.00 |
| Shared subtotal | Applies to each configuration before database and optional cache. | **31.75** |

**Optional cache.** The Redis column adds one $7 Linux host with 1 GB of memory. Treat Redis as disposable. Keep the queue, audit work, stock and receipts in PostgreSQL. Compare query load, tail latency, retry volume, cache failures and total cost. Remove the separate cache if the uncached option passes for less. No separate broker or paid analytics warehouse is assumed.

**Storage sensitivity.** This model prices a steady 30-day volume, with two copies and 50 GB for database backups. It grants no permission to delete evidence. At 90 days of maximum-size uploads, the two photo copies grow to 900 GB each. The two buckets then cost $43.75 combined, adding $30 per month. At 180 days they cost $88.75 combined, adding $75. Actual size, disputes, version history, retention and restoration traffic may change the result.

**Traffic and exclusions.** Assume each [bucket](https://docs.aws.amazon.com/lightsail/latest/userguide/amazon-lightsail-faq-buckets.html) stays within 500 GB monthly outbound, the managed database within 100 GB total transfer and the application host within 3 TB. Keep images out of database payloads. A 300 GB cross-account copy could consume most of one bucket's outbound allowance. Meter transfers by direction, downloads, copies, retries and restore drills. Add any overages before selecting a candidate.

These estimates exclude taxes, domain registration, messaging, external data and AI charges, staff, migration, hardware and mobile data. One application host remains a single point of failure. An additional $12 host plus an $18 load balancer would add $30 per month before traffic. Neither configuration proves region-wide availability.

**Durability checks.** Follow the [PostgreSQL synchronous replication guidance](https://www.postgresql.org/docs/current/warm-standby.html#SYNCHRONOUS-REPLICATION) for A and B. Test writes while the standby is unavailable and verify the latest confirmed receipt survives promotion. For C, the [managed database guide](https://docs.aws.amazon.com/lightsail/latest/userguide/amazon-lightsail-faq-databases.html) describes a synchronous standby in another availability zone and seven days of automatic restore history. The $30 high-availability tier lacks the encrypted storage listed for the $60 tier. Exclude the cheaper tier for private pilot records. Test encryption for self-managed data and backups too.

### Infrastructure cost checks

Compare [the three candidates](#regional-pilot-costs) using identical inputs. Retain failed results. Capacity, verified recovery and data integrity take priority over the cheapest quote.

- [ ] **COST-01 · Operations, OFF-02.** Record active phones, photo size distribution, retained versions, traffic by direction, database growth, backup size and provider charges. Separate first-month setup from recurring spend.
- [ ] **COST-02 · Platform, DB-04 and DASH-05.** Run the cheapest supportable configuration with Redis off, then on. Save worker waits, query times, CPU, memory, disk, cache hit rate, deadlines and failed receipts for both runs.
- [ ] **COST-03 · Recovery lead, DB-05.** Time a replacement and restore with the actual operators. Record billed hours, extra infrastructure, transfer, unavailable time and any lost IDs. Reject an option that requires unavailable staff.
- [ ] **COST-04 · Pilot owner, COST-01–03.** Compare the lowest passing bill with the next alternative including operator time, a high-use month and longer retention. If none pass, list the failed constraints and reprice the smallest required change.
