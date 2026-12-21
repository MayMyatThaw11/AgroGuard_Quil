# Farm map implementation and competition handoff

[Verification record](VERIFICATION.md) · [Data inventory](04-data-guide.md) · [Offline reproduction](../../../backend/agriquill/research/myanmar/REGIONAL_RELEASE.md)

The local branch `codex/agriqill-workflows` starts at `399c0b7`. The changes stay under the farm simulation frontend and tests, farm backend, and these documents. The original map renderer, navigation order and map status row remain in place.

| Commit | What changed |
|---|---|
| `1f26bde` | Local research export, digest check and read-only benchmark API |
| `2307d53` | Access, parcel and revision validation for water and comparison requests |
| `9772dfe` | 48 local crop illustrations and crop aliases. Corn uses maize. Some varieties share family artwork. |
| `fac26f5` | Shared field selection, six sidebar destinations, replay, hybrid worksheet, fleet and lowest status bar |
| `bc147a3` | Regression tests and connected Chrome walkthrough |
| `6ee3597` | Playback cancellation, calendar synchronization, draft protection, session identity, Burmese and keyboard controls |
| `ca19624` | Historical period comparisons, water follow-up evidence, optional fleet transfer timing and neutral card selection styles |

## Demonstrate a decision

1. Open [the farm map](http://localhost:5173/farmsim/). In **Agents**, select **Try Maubin paddy**. If a field is already selected, expand the field name. The example has no measured device history. For authorized farms, **Field evidence** reads available monitoring data.
2. Choose **Inspect sensor**, **Restore with a new reading**, **Acknowledge alert**, then **Rehearse response**. Compare three days, record a simulated hold and advance one day. Open **Tests → Replay evidence** to compare the recorded branch with the next preset. For Hold the second projection is −17 cm and the independent preset is −14 cm, so preset minus forecast is +3 cm. This is a simulated difference. This flow sends no equipment commands. The separate manager proposal tools can persist decisions.
3. In **Knowledge → Regional records**, inspect Ayeyarwady paddy for 2024–25. Table 3.03 on PDF page 106 gives about 4.88 tonnes per harvested hectare after conversion. The nearest preceding paddy record for this region and season is 2023–24. The increase of 0.26 t/ha uses unrounded yields. Expand **Source** to review both citations and the conversion before choosing **Preview rice assumption**. An earlier period may be missing or nonconsecutive.
4. Start with independent inputs in **Workflows → Hybrid farming**. Use the same land and period for both options. Try the public yield, edit it and undo. Missing costs leave the corresponding margin unknown. For an arithmetic check, use 1 ha, 0.1 ha dedicated to fish, one rice harvest and 4 t/ha. Mixed rice production should be 3.6 t. Fish, shrimp and poultry have separate cycle assumptions. Validate local suitability separately.
5. In **Agronomy**, inspect dated weather. When the provider fails, try a removable manual scenario. The water and depth previews use explicit assumptions. In **Explorer**, review the independent example draft. The initial synthetic urea example intentionally raises a diagnostic. Preview and cancel or confirm the change. Applying a benchmark never edits the script.
6. Select **Try Shwebo · Field 2** and confirm discarding the previous simulation. In **Workflows → Fleet**, choose all mapped fields, three units and **Apply and replay**. Inspect each queue and disconnect a virtual sensor. One unit queues fields sequentially. Multiple units divide the work. To test a transfer, select one unit with multiple fields and enter seconds per move. Blank excludes travel. The timer advances only between jobs on the same unit. It pauses on disconnect and consumes no water. This water-only replay does not model physical routes between fields or issue equipment commands. Equipment and calendar use labelled presets.

## Data and model boundaries

The local file `$HOME/AgriQillData/regional-v1.json` has SHA-256 `4711c39165d1ad6e5ce99bc09f5d998122675535acee42451dafdd230198c069`. Keep the archive outside Git. The regional endpoint returns 503 without a verified release. Independent comparisons remain available. Rebuild from the reviewed archive using the offline reproduction guide. A fresh clone alone cannot provide these records.

The release covers 3,143 reconciled historical rows, 41 crop IDs and 14 states and regions plus Naypyidaw. Coverage varies from 2017–18 through 2024–25. Tanintharyi has no entry in the separate 2015 flood assessment. An absent loss stays unknown. Transfer requires a compatible example and verified geography. Owned contracts lack verified region linkage. Conflicting Hinthada examples AQ-MM-0045, AQ-MM-0046 and AQ-MM-0049 cannot receive a benchmark.

The 2024 temporal comparison used 175 pairs. Last available yield had mean absolute error 0.2806 t/ha and XGBoost 0.3901 t/ha. The offline rerun reproduced these rounded values. Neural and blended errors changed across runs and some fits raised convergence warnings. Keep candidates offline. Historical yield cannot establish farm failure, regional GDP loss or live post-harvest performance. Do not claim measured savings, hardware performance, or a validated farm forecast.
