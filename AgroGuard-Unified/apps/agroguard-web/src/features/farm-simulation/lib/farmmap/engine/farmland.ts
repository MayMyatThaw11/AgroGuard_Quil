import type { GeoJSONSource, LngLatBoundsLike } from 'maplibre-gl';
import { getLang } from '../../i18n.ts';
import { DIVISIONS, divisionShapes, loadTowns, type TownProps } from '../mmFarmland.ts';
import { labelId } from '../overviewMap.ts';
import { isPhone, viewPadding } from './camera.ts';
import { setSource } from './dataAssembly.ts';
import type { EngineContext } from './engineTypes.ts';

const NARROW_MAP = 940;
// The delta label sits just off the coast, because inland it collides with Yangon and disappears.
const LABEL_AT: Partial<Record<string, [number, number]>> = { Ayeyarwady: [94.1, 16.5] };

export function setDivisionNames(ctx: EngineContext) {
  const lang = getLang();
  setSource(ctx, 'aq-mm-names', DIVISIONS.map((d) => ({ type: 'Feature', properties: { division: d.id, icon: labelId(lang === 'my' ? d.shortMy : d.id) }, geometry: { type: 'Point', coordinates: LABEL_AT[d.id] ?? d.at } })));
}

export function addDivisions(ctx: EngineContext) {
  setSource(ctx, 'aq-mm-divisions', divisionShapes.features);
  setDivisionNames(ctx);
}

export async function shadeTowns(ctx: EngineContext, stopped: () => boolean): Promise<TownProps[]> {
  const towns = await loadTowns();
  if (!stopped()) (ctx.map.getSource('aq-mm-towns') as GeoJSONSource).setData(towns);
  return towns.features.map((f) => f.properties as TownProps);
}

export function showDivision(ctx: EngineContext, id: string | null) {
  if (!ctx.state.ready) return;
  ctx.map.setFilter('mm-division-on', ['==', ['get', 'division'], id ?? '']);
  const box = DIVISIONS.find((d) => d.id === id)?.box;
  if (!box) return;
  const bounds: LngLatBoundsLike = [[box[0], box[1]], [box[2], box[3]]];
  // fitBounds adds to the padding the map already has, which would leave no room on a phone.
  const { clientHeight, clientWidth } = ctx.map.getContainer();
  const want = viewPadding(clientHeight);
  if (!isPhone() && clientWidth < NARROW_MAP) {
    want.left = 0;
    ctx.map.setPadding({ left: 0, right: 0, top: 0, bottom: 0 });
  }
  const has = ctx.map.getPadding();
  const extra = (side: keyof typeof want) => Math.max(0, want[side] - (has[side] ?? 0)) + 12;
  ctx.map.fitBounds(bounds, { padding: { left: extra('left'), right: extra('right'), top: extra('top'), bottom: extra('bottom') }, maxZoom: 7.6, duration: 900, pitch: 0, bearing: 0 });
}
