# Open questions

Values the farm plan checker uses or reports that still need a local source. The checker marks them `TO VERIFY` with code `AGRI-W020`. None of them has been confirmed yet.

## How to close a question

1. Fill in the row: the value, where it applies, the source, the date and who confirmed it.
2. Use a product label, a field measurement, an extension office or a published local study. A general web page is not enough.
3. Write down a range when the source gives a range.

Filling in a row does not remove the warning. The checker cannot read sources yet, so the warning stays until that is built.

## Farm plan values

| # | Plan field | Value in the sample | What is missing | Who can answer | Confirmed value, place, source, date, name |
|---|---|---|---|---|---|
| 1 | `valid_delta_t` | 2 to 8 °C | The range comes from general spraying guidance. Is it right for the local climate and the product? | Agronomist | Open |
| 2 | `max_rain_6h_post` | 10 mm | How much rain after spraying washes the product off? | Product label | Open |
| 3 | `trigger_irrig_below`, `perched_threshold` | -15 cm | IRRI's safe level for alternate wetting and drying. Does it hold for this soil and variety? | Agronomist, with a water tube in the field | Open |
| 4 | `percolation` | 3 mm a day | Water lost into the ground differs between fields. | Measured in each field | Open |

## Outside the plan

| # | Topic | What is missing | Who can answer | Answer, source, date, name |
|---|---|---|---|---|
| 5 | Tractor file (ISO 11783-10) | The exported file is a demonstration. It has not been checked against the schema or opened on a real tractor terminal. | Equipment dealer, or someone with a terminal | Open |
| 6 | `min_marginal_roi` (`AGRI-W021`) | The smallest return cannot be checked without a sourced curve of yield against input. | Agronomist, with trial data | Open |
| 7 | Satellite monitoring | Access to Sentinel-1 and Sentinel-2 for the monitoring layer is not confirmed. It shows no satellite value until then. | Data owner | Open |
| 8 | `min_water`, `min_oxygen` for fish and other herds | The limits depend on the species. | Local fisheries or livestock office | Open |

Keep the numbers. The code refers to item 5.
