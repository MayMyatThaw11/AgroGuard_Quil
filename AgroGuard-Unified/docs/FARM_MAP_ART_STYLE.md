# Farm map art style: Burmese, minimal, low profile

The one guide to how the farm map looks. Read it before you design, change or review a screen. The owner chose this direction on 31 December 2026. Colour, spacing and component rules stay in the [frontend build plan, section 3](../../BUILD_PLAN_FRONTEND.md#3-design-system-the-rules-that-stop-it-looking-vibe-coded).

## The idea

One small painted scene from Myanmar, doing one useful job, on a quiet screen.

- **Burmese:** draw from the delta: river, long boat, rower in a hat, stilt house, toddy palm, pagoda, rice fields and the acheik wave pattern. Use flat shapes and the existing colours. Only the opening map's drawings have a thin ink outline. The sky is the only gradient. Do not add gloss, 3D effects or emoji.
- **Minimal:** each card has one picture, one headline and one main action. If a line of text repeats what the picture shows, remove it.
- **Low profile:** art is a slim strip. It never pushes the day's work off a phone screen. Everything around it stays white, plain and still.
- **Round and friendly:** cards have 24 px corners and a 2 px border, pictures 18 px, buttons 16 px. Use solid bright colour and one clear action per card. Take that clarity from apps like Duolingo, never their branding or characters.
- **Useful:** the picture carries real information, or it sets the place at the top of a screen. In the flood card the water height is the forecast. In the header the sky follows Yangon's weather.

## Where it is already used

Paths start in `apps/agroguard-web/src/features/farm-simulation/`.

| Screen | What the art does | File |
|---|---|---|
| Header of the farmer, seller, buyer and IT screens | Yangon delta with live sky and weather | `components/yangon/DeltaScene.tsx` |
| Farmer flood card | A riverbank on one day: river, gauge, field and house. The bars below choose the day. | `components/field/FloodCard.tsx` |
| Opening map | Drawn scenes for each country, and an acheik sea | `lib/farmmap/overviewArt.ts` |
| Colours for all delta scenes | One set of named colours | `yangon-tokens.css` |

Reuse `Palm`, `Pagoda`, `StiltHouse` and `Rower` from `DeltaScene.tsx` before drawing a new shape.

## Rules

1. **Never let art state something the data does not.** Do not draw rain, water or a crop stage unless a value supports it. With no data, show the words and no picture.
2. **Say what the picture is not.** The flood strip shows the river nearby, not the depth on the field, and says so.
3. **One picture, one moment.** A scene shows a place at one time, so water is flat and land is solid. Put days on a separate row of bars. The first flood strip drew 30 days as one water surface, and it looked like a hill of water under a house.
4. **Use real colours for land and water:** blue water, brown earth, green field.
5. **Colour is never the only signal.** Put the words "Watch" and "Flood" beside the lines.
6. **Red and amber mean danger and caution.** Use them on a border, a line or one short phrase, never to fill a whole card.
7. **Each role keeps its accent:** farmer green, buyer blue, IT graphite. On the farmer's phone, buttons and ticks use the river blue (`--yangon-water`), so they match the flood card. The owner chose this on 1 January 2027. The art is shared.
8. **Movement answers a touch or shows live weather.** Live rain, cloud and wind belong to Today only. On any other day the river gets a light breeze and no rain, because nobody measured that day yet. `lib/riverMotion.ts` holds this rule. Respect `prefers-reduced-motion`.
9. **Burmese needs room.** Allow a line height of about 1.65 in headings and let text wrap. Do not use strike-through, capitals or letter spacing.
10. **Every control in a picture works by keyboard** and reads its value aloud. Controls are at least 44 px tall.

## Check it before you call it done

1. View it at 360 px and 1440 px, in Burmese and English.
2. Try the hard cases: no data, a very low value, an extreme value, a long list of fields.
3. Read the headline and the picture together. If they can disagree, fix the wording. The first amber flood card said the river may rise on a day it also called calm.
4. Run `node scripts/check-tokens.mjs` from `apps/agroguard-web`. New raw colours fail.
5. Ask a Burmese reader. No native speaker has reviewed the wording yet.

Working example: `tests/farm-simulation/floodCard.smoke.mjs` covers the flood card's warning, quiet, missing and extreme states.
