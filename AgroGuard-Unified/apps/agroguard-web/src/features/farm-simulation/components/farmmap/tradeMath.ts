export interface SaleOption {
  acceptedKg: number | null;
  price: number | null;
  costs: Record<string, number | null>;
}

export interface NetResult {
  subtotal: number | null;
  cash: number | null;
  result: number | null;
  missing: string[];
}

export function netResult({ acceptedKg, price, costs }: SaleOption, productionCost: number | null): NetResult {
  const missing = [
    ...(acceptedKg === null ? ['acceptedKg'] : []),
    ...(price === null ? ['price'] : []),
    ...Object.keys(costs).filter((name) => costs[name] === null),
  ];
  const known = Object.values(costs).reduce<number>((sum, cost) => sum + (cost ?? 0), 0);
  const subtotal = acceptedKg === null || price === null ? null : acceptedKg * price - known;
  const cash = missing.length ? null : subtotal;
  return { subtotal, cash, result: cash === null || productionCost === null ? null : cash - productionCost, missing };
}

export function breakEven({ acceptedKg, costs }: SaleOption, productionCost: number | null): number | null {
  const values = Object.values(costs);
  if (!acceptedKg || productionCost === null || values.some((cost) => cost === null)) return null;
  return Math.ceil((productionCost + values.reduce<number>((sum, cost) => sum + (cost ?? 0), 0)) / acceptedKg);
}

export const planFor = <P>(prefill: { parcel: string; plan: P } | null, parcel: string): P | null => (prefill?.parcel === parcel ? prefill.plan : null);

interface StoredLot {
  mass_kg: number;
  mill: unknown;
  voided_at?: string | null;
}

export function lotsStanding<T extends StoredLot>(lots: readonly T[]): (T & { standing_kg: number })[] {
  return lots.flatMap((lot) => {
    const moved = (lot as T & { balance?: { moved_kg: number } }).balance?.moved_kg ?? 0;
    const standing = lot.mass_kg - moved;
    return lot.voided_at || lot.mill || standing <= 0 ? [] : [{ ...lot, standing_kg: standing }];
  });
}

export function coverageFromCsv(text: string): { statement: string; coverage: string } | null {
  const line = text.split(/\r?\n/)[1] ?? '';
  const found = /^notice,([^,"]+),(?:"([^"]*)"|([^,]*))$/.exec(line);
  return found ? { statement: found[1], coverage: found[2] ?? found[3] } : null;
}

export function tradeStatus(status: string): 'waiting' | 'chosen' | 'closed' {
  if (status === 'cancelled' || status === 'expired') return 'closed';
  return status === 'candidate' ? 'waiting' : 'chosen';
}

interface OwnLot {
  produce: string;
  producer_id?: string | null;
  qty_kg: number;
  left_kg?: number;
}

export const leftKg = (lot: Pick<OwnLot, 'qty_kg' | 'left_kg'>) => lot.left_kg ?? lot.qty_kg;

export const openLots = <T extends OwnLot>(lots: readonly T[], produce: string, producerId: string | null): T[] =>
  lots.filter((lot) => producerId !== null && lot.producer_id === producerId && lot.produce === produce && leftKg(lot) > 0);

export function paidUp(sale: { paid_on?: string | null; settlement?: { outstanding_mmk: number | null } | null }): boolean {
  const owed = sale.settlement?.outstanding_mmk ?? null;
  return owed === null ? Boolean(sale.paid_on) : owed <= 0;
}
