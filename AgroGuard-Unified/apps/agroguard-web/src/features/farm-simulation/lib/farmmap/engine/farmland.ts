import type { Feature } from 'geojson';
import type { GeoJSONSource, LngLatBoundsLike } from 'maplibre-gl';
import { getLang } from '../../i18n.ts';
import { DIVISION_OVERLAP, TOWN_FILL } from '../dataLayersTheme.ts';
import { DIVISIONS, divisionShapes, loadTowns, type TownProps } from '../mmFarmland.ts';
import { labelId, riverLabelId } from '../overviewMap.ts';
import { RIVER_LABEL_AT, RIVER_NAMES, riverLines, type RiverMark } from '../riverWatch.ts';
import { isPhone, viewPadding } from './camera.ts';
import { setSource } from './dataAssembly.ts';
import type { EngineContext } from './engineTypes.ts';

const NARROW_MAP = 940;
// Names that would cover a neighbour sit beside their region or just off the coast.
const LABEL_AT: Partial<Record<string, [number, number]>> = { Ayeyarwady: [93.9, 16.2], Rakhine: [92.9, 19.2], Naypyidaw: [97.1, 20], Kayah: [98.3, 19.2] };

export function setDivisionNames(ctx: EngineContext) {
  const my = getLang() === 'my';
  const { rivers } = ctx.state;
  if (rivers) {
    setSource(ctx, 'aq-mm-names', [
      // Listed first so a river keeps its name where a town label would cover it.
      ...Object.entries(RIVER_LABEL_AT).map(([name, at]): Feature => ({ type: 'Feature', properties: { division: '', icon: riverLabelId(my ? RIVER_NAMES[name] : name) }, geometry: { type: 'Point', coordinates: at } })),
      ...rivers.map((r): Feature => ({ type: 'Feature', properties: { division: r.division, level: r.level, icon: labelId(my ? r.my : r.name) }, geometry: { type: 'Point', coordinates: r.at } })),
    ]);
    return;
  }
  setSource(ctx, 'aq-mm-names', DIVISIONS.map((d) => ({ type: 'Feature', properties: { division: d.id, icon: labelId(my ? d.shortMy : d.id) }, geometry: { type: 'Point', coordinates: LABEL_AT[d.id] ?? d.at } })));
}

export function addDivisions(ctx: EngineContext) {
  setSource(ctx, 'aq-mm-divisions', divisionShapes.features);
  setSource(ctx, 'aq-mm-rivers', riverLines.features);
  showRivers(ctx, ctx.state.rivers);
}

export function showRivers(ctx: EngineContext, rivers: readonly RiverMark[] | null) {
  ctx.state.rivers = rivers;
  if (!ctx.state.ready) return;
  ctx.map.setPaintProperty('mm-towns', 'fill-color', rivers ? TOWN_FILL.floods : TOWN_FILL.crops);
  ctx.map.setLayoutProperty('mm-names', 'icon-overlap', rivers ? 'never' : DIVISION_OVERLAP);
  setSource(ctx, 'aq-mm-stations', (rivers ?? []).map((r) => ({ type: 'Feature', properties: { division: r.division, level: r.level }, geometry: { type: 'Point', coordinates: r.at } })));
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
