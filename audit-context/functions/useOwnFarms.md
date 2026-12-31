# Trace: loading farms onto the map

[Back to the startup trace](../DOSSIER.md)

## `useOwnFarms` in AgroGuard-Unified/apps/agroguard-web/src/features/farm-simulation/components/farmmap/useOwnFarms.ts (L110–197)

**Purpose** — Supply the map with contract-backed farms and their latest available observations. Map geometry, the list of farms, and a restored farm selection all consume these results (L185–196, sibling `FarmMapView.tsx` L211–218, L336–356, L526–542).

**Inputs & assumptions**

- The map engine is an internal object or null. The effect that requests contracts does not depend on the engine (L110, L120–183). Rendering geometry does (L185–187).
- The listing and detail payloads come from the HTTP service. Relative source paths below start at `src/features/farm-simulation`. The service assigns visibility and scenario access separately (`backend/agriquill/agriquill/api/main.py` L1200–1210). This hook keeps truthy `valid` rows and treats everything except literal `false` as seed (L132–134, L146). Client validation of the complete response schema before use — nothing found. The client types parsed JSON as T (`lib/api.ts` L54–55, L259–279).
- A field link comes from browser storage, not the contract. The link reader accepts a positive integer or returns null. Storage access can fail (`lib/paddySettingsBoot.ts` L4–10, `lib/farmmap/ownFarms.ts` L270–286). The browser clock supplies `checkedAt` after observation requests settle (L67–88).

**Outputs & effects** — Hook state tracks rows, whole-list error, first completion, incomplete rows, and availability per ID (L110–118, L159–175, L195–196). Harvest references and farm records are shared by module instance and keyed by farm ID (L20–40). L185–193 update the engine or a field link. No remote write occurs in the polling calls (`lib/api.ts` L58–69, L259–279, L714–716, L927–929, L987–989, `lib/agroguard.ts` L208–210).

---

**Block-by-block**

```ts
// L124–130
const denied = (err: unknown) => err instanceof ApiError && [401,403,404].includes(err.status);
const run = async () => {
  if (pending) return;
  pending = true;
  try {
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]);
    const { contracts } = await listContracts(signal);
```

L120–131 guard overlap **within one effect**. The list, detail and observation calls share one cancellation deadline (L60–70, L129–130, L146). L132–137 immediately prune previous rows against ID and seed classification. The module caches are pruned by ID alone. Unique IDs and unchanged content for retained cache keys are assumed here. A contract-version comparison for these caches — nothing found (L21–40, L64, L132–137).

```ts
// L156–162
await Promise.all(Array.from({length: Math.min(4, valid.length)}, worker));
for (const c of valid.slice(cursor)) failed.add(c.farm_id);
if (!alive) return;
setUnavailable(failed);
setIncomplete(loaded.some(f => !f));
setFarms(loaded.filter((f): f is OwnFarmLive => f !== null));
setError(null);
```

L138–156 allocate slots in listing order. Workers take an index before awaiting the farm, allowing up to four concurrent workers. That count does not bound all HTTP requests. Each valid detail can launch two background records calls, monitoring, and an optional linked-field request (L38–41, L60–70). The final rows publish as a group after the workers settle. Empty input yields an empty, complete result (L139, L156–162).

| Path | What consumers can see | Source |
|---|---|---|
| Wrong detail ID or absent contract | Null slot, incomplete, ID absent from failed set | L61–62, L146–161 |
| Detail returns 401, 403 or 404 | Caches for ID cleared, null slot, incomplete, ID absent from failed set | L124, L146–161 |
| Other detail failure or unstarted work at cancellation | Null slot, incomplete, ID marked unavailable | L142–161 |
| Monitoring or linked field rejects after detail succeeds | The row can still publish. The failed source is null with its error text. A fulfilled source still contributes to status. | L67–89, `lib/farmmap/ownFarms.ts` L134–180 |
| Records request rejects or either page is partial | Rejection is ignored. A partial pair removes the cache entry. Neither branch directly sets incomplete. | L33–41, L64, L160 |
| Listing or outer processing fails | Rows and both caches clear. Denial codes give an empty unavailable set, other failures mark all IDs offline. The previous incomplete flag is not assigned on this path. | L163–175, L195 |

```ts
// L176–183
void run();
const timer = window.setInterval(() => void run(), POLL_MS);
return () => {
  alive = false;
  controller.abort();
  window.clearInterval(timer);
};
}, [tick]);
```

Polling starts immediately and repeats at a configured 20 seconds (L20, L176–183). Reload changes the tick, ending the previous effect. Completion marks the hook loaded even on whole-list failure, while unmount suppresses final publication (L118, L158, L164–183). The hook does not reset loaded at the start of a refresh (L113, L120–137). A link attempt triggers reload even when storage is unavailable (L189–193).

---

**Cross-function dependencies**

- Internal `listContracts` → `request` → `send` supplies base URL, optional credentials, HTTP status handling, and JSON parsing (`lib/api.ts` L16–24, L54–91, L277–279). Busy is an API error subtype (`lib/apiError.ts` L20–28). Browser fetch and abort implementations are external. Linked fields use a second service whose transport errors become status zero (`lib/agroguard.ts` L12, L71–90, L208–210).
- Internal `features` recomputes parcel status from monitoring and the last field assessment (L92–108). Missing observations can yield unknown, risk or watch take precedence, and some evidence can yield OK with named exclusions (`lib/farmmap/ownFarms.ts` L134–180, L288–305). Closed polygons take priority over a fallback location point. No features are produced without either (`lib/farmmap/ownFarms.ts` L81–85, L92–115). The engine stores the result and repaints immediately only when ready (`lib/farmmap/engine/createEngine.ts` L138–141).
- The farm list uses absence of an error and zero non-seed rows to show onboarding text (`components/farmmap/FarmMapView.tsx` L211–214, L526–529, `lib/i18n/en.ts` L412–413). A completed, exhaustive listing before this message — nothing found. The active view instead checks loaded, offline and contract identity before updating or closing (L557–576 of that view). Harvest Watch receives loaded and incomplete separately (L627–628).

**Open questions**

- Which combinations of visible farm count, network speed and backend latency reach the shared deadline on target devices?
- How long may a record remain current after the underlying contract or record set changes elsewhere?
- Which UI state does a grower expect when a linked service fails but the farm contract remains readable?
