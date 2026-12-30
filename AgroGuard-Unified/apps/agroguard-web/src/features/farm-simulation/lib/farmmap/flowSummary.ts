import type { FarmFlows, ParcelFlows } from '../api.ts';
import { tr } from '../i18n.ts';

const M3_PER_MM_HA = 10;

export interface FlowTerm {
  key: 'rain' | 'transpiration' | 'evaporation' | 'percolation';
  label: string;
  m3: number | null;
}

export interface FlowSummary {
  days: number;
  inflow: FlowTerm[];
  outflow: FlowTerm[];
  netM3: number | null;
  scale: number;
  evaporationUpperBound: boolean;
  wettestDay: { date: string; wetHours: number; vpdMax: number | null } | null;
  nitrogen: { appliedKg: number; airKg: number; waterKg: number; n2oKg: number; notCounted: number } | null;
  methane: { kgHa: number; low: number; high: number; savedKgHa: number | null; farmKg: number | null; regime: string; days: number } | null;
  climate: { farmT: number; lowT: number; highT: number; leftOut: string[] } | null;
  gaps: { area: string[]; methane: string[]; nitrogen: string[] };
}

function farmClimate(sized: ParcelFlows[], areaHa: Record<string, number | null>): FlowSummary['climate'] {
  if (!sized.every((p) => p.climate?.co2e_kg_ha != null && p.climate.range_kg_ha)) return null;
  const tonnes = (pick: (p: ParcelFlows) => number) => Math.round(sized.reduce((s, p) => s + pick(p) * (areaHa[p.id] ?? 0), 0) / 100) / 10;
  return {
    farmT: tonnes((p) => p.climate?.co2e_kg_ha ?? 0),
    lowT: tonnes((p) => p.climate?.range_kg_ha?.[0] ?? 0),
    highT: tonnes((p) => p.climate?.range_kg_ha?.[1] ?? 0),
    leftOut: [...new Set(sized.flatMap((p) => p.climate?.left_out ?? []))],
  };
}

const round = (v: number) => Math.round(v);

export function flowSummary(flows: FarmFlows | null, areaHa: Record<string, number | null>): FlowSummary | null {
  const parcels = flows?.parcels ?? [];
  const hasArea = (p: ParcelFlows) => (areaHa[p.id] ?? 0) > 0;
  const sized = parcels.filter(hasArea).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  if (sized.length === 0) return null;
  const sum = (pick: (p: ParcelFlows) => number | null) => {
    let total = 0;
    for (const p of sized) {
      const mm = pick(p);
      if (mm === null) return null;
      total += mm * (areaHa[p.id] ?? 0) * M3_PER_MM_HA;
    }
    return round(total);
  };
  const rain = sum((p) => p.water.total.rain_mm);
  const outflow: FlowTerm[] = [
    { key: 'transpiration', label: tr('farmMap.flow.transpiration'), m3: sum((p) => p.water.total.transpiration_mm) },
    { key: 'evaporation', label: tr('farmMap.flow.evaporation'), m3: sum((p) => p.water.total.evaporation_mm) },
    { key: 'percolation', label: tr('farmMap.flow.percolation'), m3: sum((p) => p.water.total.percolation_mm) },
  ];
  const known = outflow.every((t) => t.m3 !== null) && rain !== null;
  const out = outflow.reduce((s, t) => s + (t.m3 ?? 0), 0);
  const wettest = [...(flows?.days ?? [])].sort((a, b) => b.canopy.wet_hours - a.canopy.wet_hours)[0];
  const emitting = sized.filter((p) => p.methane.kg_ha !== null && p.methane.range_kg_ha);
  const emittingHa = emitting.reduce((s, p) => s + (areaHa[p.id] ?? 0), 0);
  const perHa = (pick: (p: ParcelFlows) => number) => Math.round((emitting.reduce((s, p) => s + pick(p) * (areaHa[p.id] ?? 0), 0) / emittingHa) * 10) / 10;
  const farmKg = sized.every((p) => p.methane.kg_ha !== null) ? sized.reduce((s, p) => s + (p.methane.kg_ha ?? 0) * (areaHa[p.id] ?? 0), 0) : null;
  const nKg = (pick: (p: ParcelFlows) => number) => Math.round(sized.reduce((s, p) => s + (p.nitrogen ? pick(p) * (areaHa[p.id] ?? 0) : 0), 0) * 10) / 10;
  const hasLog = (p: ParcelFlows) => (p.nitrogen?.applied_kg_n_ha ?? 0) > 0 || (p.nitrogen?.not_counted ?? 0) > 0;
  const logged = sized.some(hasLog);
  return {
    days: flows?.days?.length ?? 0,
    climate: farmClimate(sized, areaHa),
    nitrogen: logged
      ? {
          appliedKg: nKg((p) => p.nitrogen?.applied_kg_n_ha ?? 0),
          airKg: nKg((p) => p.nitrogen?.volatilised_kg_n_ha ?? 0),
          waterKg: nKg((p) => p.nitrogen?.leached_kg_n_ha ?? 0),
          n2oKg: nKg((p) => (p.nitrogen?.n2o_direct_kg_n_ha ?? 0) + (p.nitrogen?.n2o_indirect_kg_n_ha ?? 0)),
          notCounted: sized.reduce((s, p) => s + (p.nitrogen?.not_counted ?? 0), 0),
        }
      : null,
    inflow: [{ key: 'rain', label: tr('farmMap.flow.rain'), m3: rain }],
    outflow,
    netM3: known ? (rain ?? 0) - out : null,
    scale: Math.max(rain ?? 0, out, 1),
    evaporationUpperBound: sized.some((p) => p.water.days.some((d) => d.evaporation_bound !== 'ponded')),
    wettestDay: wettest ? { date: wettest.date, wetHours: wettest.canopy.wet_hours, vpdMax: wettest.canopy.vpd_kpa_max } : null,
    methane: emitting.length
      ? {
          kgHa: perHa((p) => p.methane.kg_ha ?? 0),
          low: perHa((p) => p.methane.range_kg_ha?.[0] ?? 0),
          high: perHa((p) => p.methane.range_kg_ha?.[1] ?? 0),
          savedKgHa: emitting.every((p) => p.methane.saved_vs_flooding_kg_ha != null) ? perHa((p) => p.methane.saved_vs_flooding_kg_ha ?? 0) : null,
          farmKg: farmKg === null ? null : round(farmKg),
          regime: [...new Set(emitting.map((p) => p.methane.regime).filter(Boolean))].join(', '),
          days: Math.max(...emitting.map((p) => p.methane.season_days ?? 0)),
        }
      : null,
    gaps: {
      area: parcels.filter((p) => !hasArea(p)).map((p) => p.id).sort(),
      methane: sized.filter((p) => !emitting.includes(p)).map((p) => p.id),
      nitrogen: sized.filter((p) => !hasLog(p)).map((p) => p.id),
    },
  };
}
