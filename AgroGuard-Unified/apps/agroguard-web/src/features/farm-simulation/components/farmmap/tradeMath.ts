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

export type NextMove = { kind: 'deliver' | 'answer' | 'harvest' | 'wait' | 'idle' } | { kind: 'owed'; mmk: number } | { kind: 'offer'; count: number };

export type Side = 'farmer' | 'buyer';

export interface SaleState {
  status: string;
  pickup?: object | null;
  disputed_kg?: number;
  paid_on?: string | null;
  settlement?: { outstanding_mmk: number | null; reported_mmk?: number } | null;
}

export type Turn =
  | { who: Side; act: 'choose' | 'transport' | 'confirm' | 'agree-price' }
  | { who: 'farmer'; act: 'decide'; kg: number }
  | { who: Side; act: 'check-payment' | 'pay'; mmk: number }
  | { who: null; act: 'done' | 'closed' };

export function turnFor(sale: SaleState, me: Side): Turn {
  const phase = tradeStatus(sale.status);
  if (phase === 'closed') return { who: null, act: 'closed' };
  if (phase === 'waiting') return { who: 'buyer', act: 'choose' };
  if (sale.status === 'selected') return sale.pickup ? { who: 'buyer', act: 'confirm' } : { who: 'farmer', act: 'transport' };
  const owed = sale.settlement?.outstanding_mmk ?? null;
  const reported = sale.settlement?.reported_mmk ?? 0;
  const open: Turn[] = [];
  if (sale.disputed_kg) open.push({ who: 'farmer', act: 'decide', kg: sale.disputed_kg });
  if (reported > 0) open.push({ who: 'farmer', act: 'check-payment', mmk: reported });
  if (owed !== null && owed > reported) open.push({ who: 'buyer', act: 'pay', mmk: owed - reported });
  if (owed === null && !sale.paid_on) open.push({ who: me, act: 'agree-price' });
  return open.find((turn) => turn.who === me) ?? open[0] ?? { who: null, act: 'done' };
}

export function orderTurn(sales: readonly SaleState[]): Turn | null {
  const turns = sales.map((sale) => turnFor(sale, 'buyer'));
  return turns.find((turn) => turn.who === 'buyer') ?? turns.find((turn) => turn.who) ?? turns[0] ?? null;
}

export function stepsDone(sale: SaleState): number {
  if (tradeStatus(sale.status) !== 'chosen') return 0;
  if (sale.status === 'selected') return 1;
  return paidUp(sale) ? 3 : 2;
}

export function nextMove({ offers, lots, buyers }: { offers: readonly SaleState[]; lots: number; buyers: number }): NextMove {
  const turns = offers.map((o) => turnFor(o, 'farmer'));
  if (turns.some((turn) => turn.act === 'transport')) return { kind: 'deliver' };
  if (turns.some((turn) => turn.act === 'decide' || turn.act === 'check-payment')) return { kind: 'answer' };
  const mmk = offers.reduce((sum, o) => sum + Math.max(0, o.settlement?.outstanding_mmk ?? 0), 0);
  if (mmk > 0) return { kind: 'owed', mmk };
  if (lots > 0 && buyers > 0) return { kind: 'offer', count: buyers };
  if (offers.some((o) => o.status === 'candidate' || o.status === 'selected')) return { kind: 'wait' };
  return { kind: lots > 0 ? 'idle' : 'harvest' };
}

export function paidUp(sale: { paid_on?: string | null; settlement?: { outstanding_mmk: number | null } | null }): boolean {
  const owed = sale.settlement?.outstanding_mmk ?? null;
  return owed === null ? Boolean(sale.paid_on) : owed <= 0;
}
