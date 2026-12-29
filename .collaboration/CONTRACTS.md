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
