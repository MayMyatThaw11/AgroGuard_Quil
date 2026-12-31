# Trace: checking the browser session

[Back to the startup trace](../DOSSIER.md)

## `checkSession` in AgroGuard-Unified/apps/agroguard-web/src/features/farm-simulation/lib/sessionGate.ts (L10-L17)

Paths below use the farm feature root for `main.tsx`, `components/` and `lib/`. Web paths start at `AgroGuard-Unified/apps/agroguard-web/`. Backend paths start at `AgroGuard-Unified/backend/agriquill/agriquill/`.

**Purpose**

Translate a session lookup into a choice of sign-in, retry or entry to the field app or workbench. Story mode without a field takes a separate render branch. See `main.tsx` L14-L35 and `lib/sessionGate.ts` L4-L17.

---

**Inputs & Assumptions**

- No explicit arguments (`lib/sessionGate.ts` L10). The caller starts the check on mount, on sign-in completion and on retry (`main.tsx` L18-L21, L30-L35, `components/SignIn.tsx` L131-L132, `components/SessionError.tsx` L10-L15).
- Browser storage is local, unverified input. Read failures yield empty strings for reporter, access code, plan token and producer token (`lib/session.ts` L39-L45, `lib/api.ts` L19-L25, L38-L44, `lib/quota.ts` L7-L13). The client includes available credentials, with explicit request headers taking precedence (`lib/api.ts` L58-L69, L109-L114).
- The HTTP response is semi-trusted. The normal backend constructs a Boolean sign-in flag and sorted roles (`api/main.py` L297-L307). Client-side runtime enforcement of that shape before testing the flag — **nothing found**. The typed JSON cast and truthiness check are at `lib/api.ts` L54-L56, L102-L114 and `lib/session.ts` L87-L94.

---

**Outputs & Effects**

The resolved gate can be `null`, an open marker, a named session or an error message (`lib/session.ts` L12-L19, L87-L99, `lib/sessionGate.ts` L4-L17). The named and resumed paths write module state. Open, null and error paths leave that state untouched (`lib/session.ts` L19, L50-L55, L87-L99). The caller updates React state on resolution. While the initial check is pending, the non-story branch returns null (`main.tsx` L18-L21, L30-L35).

---

**Block-by-Block**

```ts
// L10-L12
export async function checkSession(): Promise<Gate> {
  try {
    return await currentSession();
```

- **What and order.** Wait inside the try block so the lookup's rejected promise is classified below. An HTTP 401 becomes a resolved null in `currentSession` before stored fallback is considered (`lib/session.ts` L87-L98).
- **Assumes.** The operation eventually settles. An application deadline for this lookup — **nothing found**. The separate health check passes an eight-second signal, while the auth lookup passes no signal (`lib/api.ts` L54-L69, L93-L99, L109-L114).
- **Establishes.** A falsy sign-in flag yields the open marker. Otherwise the server name takes nullish precedence over the stored reporter, with no usable name yielding null. With a name, the session takes the returned roles (`lib/session.ts` L89-L94). The root distinguishes null from loading (`main.tsx` L30-L35).

```ts
// L13-L17
  } catch (err) {
    if (err instanceof ApiError) return { error: err.message };
    return resumeStoredSession() ?? { error: OFFLINE_UNSIGNED };
  }
}
```

- **What and order.** Remaining typed HTTP errors return their message first, including busy responses. The gate passes only the message onward (`lib/apiError.ts` L1-L28, `lib/sessionGate.ts` L13-L15, `components/SessionError.tsx` L6-L15).
- **Assumes.** An exception outside that class may use local fallback. A check limiting that branch to loss of connectivity — **nothing found**. Both a rejected fetch and a successful response whose JSON cannot be decoded can reach it (`lib/api.ts` L54-L60, L70-L91, `lib/session.ts` L95-L98).
- **Establishes.** A nonempty stored reporter and access code resume a local identity with an empty role list. Otherwise the result carries the unsigned offline message (`lib/session.ts` L9-L10, L39-L55, `lib/sessionGate.ts` L15). The root routes the latter to Retry (`main.tsx` L33).

---

**Cross-Function Dependencies**

- **Internal HTTP client.** `send` decodes an error detail when available, tolerates an unreadable error body, records a request ID, and maps 429 or a 503 with a retry hint or no string detail to `BusyError`. Other unsuccessful responses become `ApiError`. The hint parser accepts seconds or a date (`lib/api.ts` L70-L91, `lib/http.ts` L85-L92). Browser fetch, JSON parsing and local storage are external runtime interfaces (`lib/api.ts` L19-L25, L54-L75).
- **Development proxy.** When the Vite proxy handles an upstream connection error before headers are sent, it returns HTTP 503 with a string detail. This follows the typed HTTP error path, distinct from browser fetch rejection (web `vite.farm-simulation.js` L5-L14, L27-L31, `lib/sessionGate.ts` L13-L15).
- **Backend with available source.** The route uses the caller dependency, including a 401 for an absent caller (`api/main.py` L205-L214, L289, L297-L307, L2284-L2285). The reader tries configured users, a shared code, an AgroGuard identity and a producer device in order, with a development branch when sign-in is unconfigured. The same reader defines configuration and rejection responses (`api/main.py` L106-L141, L148-L202, L2188). Bearer verification and producer lookup complete those identity branches (`entitlements.py` L32-L49, `producers.py` L346-L351). The HTTP layer records duration, route and status and returns request IDs (`api/main.py` L2230-L2271).
- **Shared state.** Sign-in verifies stored values after writing and sign-out clears the reporter, access code, plan token and active identity (`lib/session.ts` L57-L85). Storage changes for those three keys or a cleared store trigger a reload in the listening window (`main.tsx` L22-L28).
- **Existing evidence.** Web `tests/farm-simulation/w0_safety.test.ts` L24-L54, L59-L105 uses simulated storage and HTTP responses to cover 401, missing name, open, rejected fetch with and without stored identity, and explicit 503. This record is a source reading.

---

**Open Questions**

- How long does the non-story route remain blank across slow connections and a stalled session response?
- What ordering do overlapping refreshes exhibit in development and production builds?
- What should a field worker see when the web host responds but its farm API is unavailable, compared with a fully disconnected device?
