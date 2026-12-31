# Farm map startup and farm selection

> **History, 28 December 2026.** For the current state read [project memory](../MEMORY.md). The [documentation map](../README.md#documentation-map) shows how this fits.


Source snapshot `028b3796cb1b1f3abcb3ffa4075dcea05ed9bdad`. The three records below cover the default route from the browser session check through the visible farm list. This is a source trace. Timings, map tile performance, writes and the accuracy of simulation results are outside its scope.

Paths below start in `AgroGuard-Unified/apps/agroguard-web/src/features/farm-simulation` for the browser and `AgroGuard-Unified/backend/agriquill/agriquill` for Python.

## Function index

| Record | Entry and output | Consumer |
|---|---|---|
| [checkSession](functions/checkSession.md) | Mount, retry or completed sign-in resolves to an open session, named session, sign-in or error. `lib/sessionGate.ts` L10–17 | `main.tsx` L18–35 |
| [useOwnFarms](functions/useOwnFarms.md) | List visible, valid contracts, load details and observations, then update rows and geometry. `components/farmmap/useOwnFarms.ts` L110–197 | `components/farmmap/FarmMapView.tsx` L211–218, L526–542, L557–576, L627–628 |
| [contracts_list](functions/contracts_list.md) | Resolve caller, summarize contracts and return visible rows with a distinct scenario access flag. `api/main.py` L167–205, L217–228, L1200–1210 | `lib/api.ts` L265–279, `components/GlobalTopBar.tsx` L109–119, `components/ScenarioDesk.tsx` L73–86, L182–196 |

## Journey and shared assumptions

1. Settings hydrate before React mounts. Story without a field renders separately. Field mode and the main workspace wait for the session result. A pending check renders null (`main.tsx` L12–42, `lib/paddySettingsBoot.ts` L4–15). A client deadline on the session lookup — **nothing found** (`lib/api.ts` L54–69, L109–114). The route for a rejected browser request with stored identity differs from the route for an HTTP 503 (`lib/session.ts` L50–55, L87–99, `lib/sessionGate.ts` L13–16).
2. The workspace starts at operations and farm map (`App.tsx` L46–50, `lib/viewMemory.ts` L13). A loading status wraps the lazy map import (`App.tsx` L33, L566–575). The map engine and the contract hook have separate lifecycles (`components/farmmap/FarmMapView.tsx` L148–168, L211–214, `components/farmmap/useOwnFarms.ts` L120–187). Contract readiness is independent of the lazy import finishing.
3. The service lists and verifies stored and seed contracts before filtering by visibility. A public farm can appear without granting scenario access (`api/main.py` L217–228, L1200–1210, `live.py` L211–235, L278–286). A shared database snapshot across list and detail reads — **nothing found** (`store.py` L92–120, `api/main.py` L1159–1165).
4. The hook starts with zero rows. It shares a 15-second deadline among the listing and up to four concurrent workers, then publishes the final group. Monitoring and an optional linked field can fail independently. Certificates and lots load separately. The configured poll interval is 20 seconds (`components/farmmap/useOwnFarms.ts` L20, L38–41, L60–89, L110–183). These are source constants, not measurements.
5. The list shows onboarding text when there is no list error and no non-seed row. A check for a completed, exhaustive load before that text — **nothing found** (`components/farmmap/FarmMapView.tsx` L211–214, L526–529, `lib/i18n/en.ts` L412–413). Restoration and the active farm view separately consult readiness, availability and contract identity (`components/farmmap/FarmMapView.tsx` L336–356, L557–576).

## Open questions

- How much time elapses separately before session resolution, the first map interaction and a usable contract-backed farm?
- When several consumers request listings, how much work overlaps at representative farm counts?
- How often does the visible selection change during a refresh, and what do users infer from a partial listing or an unavailable linked field?
