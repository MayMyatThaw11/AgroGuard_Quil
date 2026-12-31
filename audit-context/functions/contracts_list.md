# Trace: listing visible farms

[Back to the startup trace](../DOSSIER.md)

## `contracts_list` in AgroGuard-Unified/backend/agriquill/agriquill/api/main.py (L1200–L1210)

**Purpose.** Give the map and scenario chooser a list of visible farm summaries with a separate indication of scenario access. The route is GET `/api/v1/agriquill/contracts` (api/main.py L289, L1200–L1210, L2279–L2285). Backend paths below start at the Python package. Web paths start at `apps/agroguard-web/src/features/farm-simulation` under AgroGuard-Unified.

**Inputs & assumptions**

- Untrusted headers reach FastAPI dependency `_reader`. The handler takes only the resulting trusted `Caller | None` (api/main.py L95–L100, L167–L205, L1201). No farm filter comes from the query (L1201).
- The caller depends on cached settings (config.py L140–L144). Configured user entries may include a development-only entry. Malformed entries raise HTTP 500. A matching user code supplies its farm set, with omitted scope or wildcard represented by `None`. A matching shared code supplies unrestricted scope (api/main.py L106–L126, L144–L145, L173–L186).
- Next, verified bearer claims give a developer unrestricted scope and other roles an empty farm set. Missing credentials or a verification HTTP error continue to the next branch (api/main.py L148–L164, L187–L189, entitlements.py L32–L49). A device token resolves to an account with an empty set or HTTP 401 (api/main.py L190–L194, producers.py L346–L351).
- With no configured users or shared token, the fallback is unrestricted development access or HTTP 503 elsewhere. Otherwise absent code yields an anonymous reader and rejected code raises HTTP 401 (api/main.py L195–L202). These branches describe source behavior only.

**Outputs & effects.** A successful response contains a `contracts` array, possibly empty (api/main.py L1203–L1210). Storage initialization can open SQLite, enable WAL and execute schema setup (store.py L55–L71, L86–L90). The handler contains no registration or ledger write (api/main.py L1200–L1210). Middleware measures elapsed request time, status and request ID. HTTP exceptions preserve status, validation errors map to 422 and unexpected exceptions to 500 (api/main.py L2230–L2271).

---

**Block-by-block**

```python
rows = await asyncio.to_thread(live.listing)
```

- **What and order.** The handler awaits the entire worker result before evaluating caller visibility (api/main.py L1202–L1208). The worker receives no caller. It sorts the union of seed and stored farm IDs, loads each and skips absent data or an absent parsed contract (live.py L211–L235).
- **Assumes.** Stored JSON includes a farm ID and text, as supplied by registration (live.py L77–L84, L234–L235, L278–L286). Each query has its own lock scope (store.py L92–L120). For a guarantee that ID enumeration and all detail reads observe one database version, **nothing found**.
- **Establishes.** A stored text takes precedence over a seed file. Otherwise a present seed file supplies text, or the load returns no result. Verification returns a null contract on parse failure. Constructed contracts can have error diagnostics and still be summarized with `valid: false` (live.py L278–L286, contract.py L761–L787, live.py L214–L229). Seed status is ID membership, independent of text origin. Area sums parcel areas with missing or falsy values contributing zero and rounds to two decimal places (live.py L220–L229).
- **Depended on by.** The handler expects a dictionary with a farm ID for each summary. Unhandled listing exceptions reach the app error handler, with no partial array branch here (api/main.py L1202–L1210, L2267–L2271).

```python
return {
    "contracts": [
        dict(r, scenario_access=caller is not None and (
            caller.farms is None or r["farm_id"] in caller.farms
        ))
        for r in rows if visible(caller, r["farm_id"])
    ]
}
```

- **What and order.** For each summary, visibility admits unrestricted callers, public IDs and explicitly scoped IDs. Only admitted rows are copied (api/main.py L217–L228, L1203–L1210).
- **Assumes and establishes.** Public visibility alone leaves `scenario_access` false. A non-null caller with unrestricted or matching scope sets it true independently of validity (api/main.py L1205–L1208). The detail endpoint evaluates visibility again and can return 404 for an absent contract (api/main.py L1159–L1165).
- **Depended on by.** The map checks validity, while scenario selection additionally requires explicit scenario access (components/farmmap/useOwnFarms.ts L129–L146, components/ScenarioDesk.tsx L73–L86, L182–L196).

---

**Cross-function dependencies**

- Internal dependencies are the reader, storage, verifier and visibility paths above. FastAPI dependency injection and Python thread scheduling are external runtime boundaries (api/main.py L205, L1200–L1202). Shared records can change through registration (live.py L45–L89).
- The client types the listing and the separate detail calls in lib/api.ts L259–L279. GlobalTopBar independently fills its selector on mount, ignores request failures and preserves the current ID as a fallback (components/GlobalTopBar.tsx L109–L119). The map fans out to at most four concurrent loaders and clears local caches on a listing error (components/farmmap/useOwnFarms.ts L124–L170). Scenario restoration checks the contract digest again (components/ScenarioDesk.tsx L73–L87).

**Open questions**

- At representative farm counts, how much request time is spent in storage, parsing and verification, and how many listing requests overlap per user journey?
- During concurrent registration, which version did the user see when choosing a parcel, and what feedback appears if that version changes before opening it?
