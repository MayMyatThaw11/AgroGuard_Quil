# AgriQill Farm Sim | Integration contracts

**Codex owns both sides of the contract.** Buyer offer rows include `selectable`. A false value prevents selection. Refresh after 409 without changing the agreed kg. Private production deployments require authentication except for health, the market switch and routes using their own producer or gateway credentials. IT and IT plus manager accounts cannot trade. Use an independently authorized producer fixture for stock tests.

Working-tree snapshot, 2026-12-28. Base path `/api/v1/agriquill`. Check the [API](../AgroGuard-Unified/backend/agriquill/agriquill/api/main.py) and the running build before integration. Follow [current ownership](TASKS.md). Codex records contract changes here and in its own log.

- **Session.** Use `GET /auth/me` to resolve `account`, `workspace`, `roles` and `farms`. Farmer UI requires one assigned farm. Keep unassigned, training, IT and buyer views separate. A URL, map selection or cached role cannot grant access.
- **Assignment.** For revisioned farmer sessions send `X-AgriQuill-Assignment: <account>@<assignment_revision>` with private requests. The server requires the stamp on mutations. On a stale assignment (403), stop replay and preserve drafts under the original account, farm and revision.
- **IT.** `GET /admin/assignments` returns `accounts`. `GET /admin/assignments/{account}/history` returns `changes`. `PUT /admin/assignments/{account}` takes `farm_id` (null to unlink), `expected_revision` and `reason`. Refresh on 409. Invalid farm input returns 422.
- **Readings.** `POST /telemetry/readings` uses a stable `submission_id` per queued submission. Preserve it on transport retry. Reconcile `stored` and `rejected` by field. A pending photo cannot erase accepted values.
- **Photos.** Set `photo_pending` on the reading. Send `PUT /telemetry/readings/photo` as `application/octet-stream`, up to 262,144 bytes per chunk and 2,000,000 bytes total. Include `X-Submission`, `X-Device`, `X-Digest` (sha256 with lowercase hex prefixed by `sha256:`), `X-Photo-Size` and `X-Photo-Offset`. Use the server's `next_offset` for partial uploads.
- **Procurement.** Respect `GET /market/enabled`. A buyer's `buyer_kind` may be null. Never infer cooperative authority. Use `POST /market/preorders` and `GET /market/preorders/mine` for the buyer's orders. On an allocation conflict (409), refresh availability and show the refusal. Never silently reduce the order. IT access alone does not authorize trading.

Use synthetic records for verification. Keep field measurements, simulations and unknown values distinct. Report route, status, redacted fixture ID and persisted result for discrepancies.

## 2026-12-29T00:17+06:30 Spiral 1 receipt and stock corrections

Keep request and response shapes. An assigned reading uses the authenticated name after ownership validation. Mixed-case and padded forms match the same receipt and attachment. For existing receipts verify account, revision, farms, device and submission before reuse. Monthly demand is limited by both local and shared seasonal balances. Count one remainder per season in overlapping town windows.

## 2026-12-29T00:40+06:30 Spiral 1 buyer account boundary

GET /api/v1/agriquill/market/buyers/{account}/reliability returns 403 for another account in a buyer-only session, including cooperative buyers. The buyer's own summary stays available. Existing seller response shapes are unchanged.

## 2026-12-29T00:49+06:30 Spiral 1 proposal review

For assigned farmers, omit the complete patched contract from proposal lists, watch results and decision responses. Retain the review summary and patch metadata. Existing decision POST keeps its status codes. An accepted response must identify the proposal, farm, decision, reviewer and ledger commitment. A 409 never authorizes a replacement. Reconcile against the authorized farm's proposal list. Only the local failed attempt can be acknowledged.

## 2026-12-29T12:40+06:30 Spiral 1 AUTH-113/114/121/124 buyer visibility

No new response fields. A buyer-only outlook, nearby comparison, town balance and food-business surplus must exclude listings hidden from buyers before aggregation. The grower view keeps its own planning context. Never reuse its cached totals for a procurement session.

## 2026-12-29T12:57+06:30 Spiral 1 access and restore

GET /contracts, /ledger, /sites and /proposals require named IT for unrestricted production review. Preserve scoped projections and public demo filtering. Sites have no scope filter and require IT in production. A successful IT read records the authenticated account, fixed purpose, farm filter or null and row count in private access-audit.jsonl. Fail closed with 503 if it cannot be recorded. No proposal patch text for IT or farmers. No added trade or decision grants. GET /contracts/{farm_id}/capture keeps its existing fields by default. Assigned field users can request ?include_crop=true to receive the contract crop_id per plot when declared, with no new location or identity fields. Old cached plots without crop information cannot auto-reopen.

## Credentialed reads on a shared phone

Farm API responses to requests bearing a farm code, producer token or Authorization header carry Cache-Control private, no-store, including handled denials. Offline field state remains in the assignment-scoped store. No request or payload migration.

## 2026-12-29 Claude: IT audit, simulation results and AgroGuard guards

- Every authenticated IT request except health, session and market status is written to the private access audit as `it_access` with the account, method and route, farm and device before it runs. If it cannot be recorded the API answers 503. The four review routes keep their existing `it_review` entry.
- `GET /sim/status/{task_id}` answers 404 unless the caller's account started that run. Clients must poll with the session that started it.
- AgroGuard: `/demo/reset` and `/demo-scenarios/{id}/reset` answer 404 in production. `/council/ping` and `/council/chat` answer 422 for an `endpoint` that is not a built-in or configured provider address.

## 2026-12-30 Claude: selling, settlement, IT desk and blocked jobs

All paths start with `/api/v1/agriquill`. The [inventory](../tasks/evidence/api-inventory.csv) lists all 183 operations.

**Sign-in**

- `GET /auth/me` can now answer `workspace: "seller"`. This is a phone that claimed a farmer card. It can use `/market/*` only. Everything else answers 403 "selling access only".
- A phone that has both an access code and a farmer card acts as the access code. A card code works once.

**Changes that existing clients will notice**

- A listing stays hidden from buyers until the farmer records consent. Consent lasts 30 days unless the farmer picks another period, up to 180 days. Listings made before this change have no consent, so buyers stop seeing them until the farmer agrees. Demo listings are not affected.
- `POST /farms/{farm_id}/onboard` answers 422 for a file it cannot use. Repeating an import keeps fields and animals that were added later.
- Comparison results carry `yield_basis`, which says where the yield came from.

**New operations**

| Who | Operation |
|---|---|
| Seller | `POST /market/listings/{listing_id}/consent`, `POST /market/listings/{listing_id}/inspection`, `POST /market/lots/derive`, `POST /market/offers/{offer_id}/rejected` |
| Both parties to a sale | `POST /market/offers/{offer_id}/cancel`, `POST /market/offers/{offer_id}/freight-quote`, `GET` and `POST /market/offers/{offer_id}/settlement` |
| Farm team | `GET` and `POST /contracts/{farm_id}/followups`. A manager closes one with evidence through `POST /contracts/{farm_id}/followups/{followup_id}/resolve`. |
| IT only | `/admin/report`, `/admin/report/export`, `/admin/report/farms/{farm_id}`, `/admin/report/farms/{farm_id}/region`, `/admin/national-accounts`, `/admin/national-accounts/releases`, `/admin/harvest-outlook`, `/admin/recovery`, `/admin/recovery/jobs/{run_id}/retry`, `/admin/incidents`, `/admin/incidents/{case_id}/reviewer`, `/admin/incidents/{case_id}/resolve` |

Repeating a request with the same ID returns the first result. Reusing the ID with different details answers 409.

## 2026-12-31 Claude: plan checks, sale details and farm names

These are additions. A client that ignores them keeps working, except where noted.

- `GET /contracts/{farm_id}/capture` also returns `name`, the farm's display name.
- The approval request accepts optional `task_title` and `paddy_id`. With `farm_id`, the server rechecks the current plan before it accepts an approval. It refuses with `REJECTED_TASK_BLOCKED` and the reason when the task is blocked, `REJECTED_PLAN_CHANGED` when the named task is no longer in the plan, and `REJECTED_PLAN_NOT_READY` when the plan failed or has no current weather. The recheck runs whenever the request carries `farm_id`, even without the two new fields. A request without `farm_id` gets no plan check.
- `GET /market/preorders/mine` also returns `sales`, the buyer's own offers for each order. `offers` is still the count.
- `GET /market/listings/mine` also returns `left_kg`, the kg not yet committed. Sales carry `goods_price_mmk_kg`, the agreed price per kg.
- An account with buying access can use the four sale operations in the table above: cancel, freight quote, statement and settlement. Each one still checks that the caller is a party to that sale.
- `POST /farms/{farm_id}/parcels/{parcel_id}/boundary-review` records a review of an imported field boundary.

## 2026-12-31 Claude: river outlook

- `GET /api/v1/agriquill/rivers/myanmar` returns `stations`, `check`, `replay`, `missing`, `unknown`, `level` and `read_at`. Each station has `level` (`unknown`, `low`, `watch` or `high`), `chance`, `first_date`, `now_pct`, `danger_cm` and `gauge_2015_cm`. `unknown` means no forecast and must not be shown as safe.
- IT and manager accounts can read it. Farmer and buyer sessions get 403, as for the other map reference routes.
- `GET /contracts/{farm_id}/risk` is now open to a farmer for their assigned farm only. River cells return `levels` as `watch`, `high` and `q5`, and `forecast` as `watch` and `high`. These replace `q2`, `q5` and `q10`. Watch is 75% of the 2-year flood flow and high is the full 2-year flow.
- The same response also has `river`: `watch_pct` and `days`. Each day has `date`, `likely` (middle forecast) and `could` (90th percentile), as a percentage of the high line. `river` is absent when there is no forecast.
- No migration. The figures come from `agriquill/data/mm_rivers.json`.

## 2027-01-01 Claude: flood readiness between farmer and IT

- `PUT /api/v1/agriquill/contracts/{farm_id}/flood-ready` takes `{"done": [...]}` with any of `harvest`, `drains` and `seed`. An empty list means the farmer opened the warning. Only an account that works on that farm can send it. The answer has `farm_id`, `done`, `by` and `at`.
- `GET /contracts/{farm_id}/risk` now also returns `ready`, the same record or null. A record older than 30 days is not returned.
- `GET /api/v1/agriquill/admin/floods` is for IT only. `farms` lists each farm with a watch or high warning and its `ready` record. `unknown` lists farms without an outlook. It waits at most 12 seconds, so a slow forecast puts a farm in `unknown` until the next request.
- Each change is written to the ledger as `flood_ready`. No migration.
- `GET /api/v1/agriquill/contracts/{farm_id}/weather` returns the live weather at the farm, in the same form as `/weather/now`. A farmer can read it for their own farm only.
- Harvest, payment and inspection dates are now refused only when they are in the future everywhere the app is used. Before, the server refused today's date in Myanmar between midnight and 06:30.
