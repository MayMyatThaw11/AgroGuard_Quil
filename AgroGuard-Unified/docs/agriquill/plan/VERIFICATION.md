# Farm map verification

Tested on the local Windows workstation with Ryzen 5 3550H, Python 3.12.14, Node 24.19.0, Vite 8.1.5 and headless Chrome 159 via Playwright. [Implementation and data boundaries](IMPLEMENTATION.md).

## Commands and results

The umbrella `npm.cmd run verify:farm-map` could not use pytest and Ruff from the default `.venv`. Its checks were run individually with the available `.venv312`. From `AgroGuard-Unified` use the following PowerShell commands.

```powershell
Push-Location backend/agriquill
& .venv312/Scripts/python.exe -m pytest -q -o addopts=''
& .venv312/Scripts/python.exe -m ruff check agriquill tests
Pop-Location
Set-Location apps/agroguard-web
npm.cmd run typecheck
npm.cmd run test:farm-sim
npm.cmd run test:farm-sim:integration
npm.cmd run test:farm-sim:network
npm.cmd run build -- --outDir "$env:TEMP/aq-final-$PID"
npm.cmd run preview -- --host 127.0.0.1 --port 4174 --strictPort --outDir "$env:TEMP/aq-final-$PID"
```

Backend tests passed with 982 tests and two existing XML deprecation warnings. Ruff passed. Frontend offline tests passed with 864 tests, up from 852 at baseline. The integration suite passed nine and the network suite passed one during the first implementation pass. The follow-up navigation and calendar changes passed typecheck, all 864 offline tests and a fresh production build. Builds still report large map assets.

With the farm API running on loopback port 8010 and the verified snapshot present, use a second terminal in the web directory. Supply a private local test login using `AQ_USER` and `AQ_PASS`. The map scripts default to a different loopback origin. The command below substitutes only the preview origin in memory.

```powershell
$env:AQ_URL = 'http://127.0.0.1:4174/farmsim/'
node tests/farm-simulation/connectedScenario.smoke.mjs
foreach ($name in @('harvestWatch','farm_location')) {
  (Get-Content "tests/farm-simulation/$name.smoke.mjs" -Raw).Replace('127.0.0.1:5173','127.0.0.1:4174') | node --input-type=module
  if ($LASTEXITCODE) { throw $name }
}
foreach ($size in @('24','48','96')) {
  $env:AQ_POLL_FARMS = $size
  node tests/farm-simulation/farm_poll.smoke.mjs
  if ($LASTEXITCODE) { throw $size }
}
```

## Evidence

The connected walkthrough passed in development and on the optimized preview. It exercises an expired sensor, recovery, acknowledgement, a simulated decision and follow-up, a historical benchmark and manual undo, a missing margin, multiple drones, sign-out, keyboard navigation, Sources focus return and replay month changes. Controlled contract responses simulate access loss and a late previous-field result. A weather outage allows manual input, a 60 m³ arithmetic check and a flood depth floor at zero. A mock preset run is held until a field change cancels it. Aborting a browser request cannot cancel a real server job already accepted. The other non-read API calls seen during this test were draft lint, water and comparison. The replay sent no device, watch, lot or proposal decision requests.

Independent review led to stricter geography checks, lowland rice normalization and stale-input fixes. Test traces and screenshots are local. The connected test writes `aq-connected-*.png` to the OS temp directory. Inspect `water`, `records`, `three`, `hybrid-1440`, `hybrid-375` and `burmese`. The crop preview decoded all 48 WebP assets at 128 × 128, totaling 546,136 bytes.

Twenty warm Agents ↔ Workflows switches at each size on the final preview gave p95 click-to-visible times of 95 ms at 1440 × 768, 112 ms at 876 × 768 and 153 ms at 375 × 812. Development runs under concurrent load were slower and sometimes exceeded 200 ms. These are local browser samples, separate from API completion and map frame rate.

Harvest and location browser checks passed on the final preview. At 24, 48 and 96 simulated contracts with 120 ms delays and HTTP 503 responses, the peak was four concurrent detail requests. The observed first-to-last times were 828, 2,332 and 6,666 ms respectively. These figures measure synthetic outages only.

## Open checks and next steps

- Verify the translated copy with Burmese-speaking farm users. Some older diagnostics, technical source text, date labels and crop names remain in English. Check a screen reader, full keyboard traversal and true browser 200% zoom. A 438 × 343 viewport with reduced motion exercises a small layout only.
- Profile long tasks and retained memory across longer sessions on target hardware. Test the venue with uncached map tiles and remote providers unavailable. Keep the direct example path available.
- Reconcile uncertain contract geography before enabling regional transfer for owned farms. Acquire independent dated observations and economic records before assessing measured skill, production loss or GRDP. Review convergence and reproducibility before considering model promotion.
- Keep physical equipment outside this demo. Validate real sensor identity, calibration and farm access with the equipment owner before any field trials. No private farm records or physical devices were available for testing. No human usability study has been run.
