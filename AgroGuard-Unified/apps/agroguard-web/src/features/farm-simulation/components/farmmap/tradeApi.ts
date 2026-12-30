import { request } from '../../lib/api.ts';
import type { Listing } from '../../lib/farmmap/market.ts';
import { searchParams, type SearchQuery, type SupplyResult } from '../../lib/farmmap/supplySearch.ts';

export type RiceForm = 'paddy' | 'milled';
export type CostRisk = 'within' | 'possible-overrun' | 'over' | null;

export interface SettlementEntry {
  id: string;
  reference: string;
  kind: 'payment' | 'credit' | 'reversal';
  mmk: number;
  status: 'reported' | 'confirmed';
  reverses: string | null;
  note: string | null;
  at: string;
}

export interface Settlement {
  accepted_kg: number | null;
  agreed_mmk_kg: number | null;
  owed_mmk: number | null;
  credit_mmk: number;
  received_mmk: number;
  reported_mmk: number;
  outstanding_mmk: number | null;
  paid_marker: string | null;
  funds_verified: boolean;
  entries: SettlementEntry[];
}

export interface SpecCheck {
  criterion: 'form' | 'grade' | 'moisture' | 'window';
  required: string | number | null;
  actual: string | number | null;
  result: 'pass' | 'fail' | 'unknown';
}

export interface TradeFields {
  status: string;
  listing_id?: string;
  settlement?: Settlement | null;
  checks?: SpecCheck[];
  accepted_kg?: number;
  arrived_kg?: number;
  short_kg?: number;
  disputed_kg?: number;
  reason?: string | null;
  cancel_reason?: string;
  disposition?: { decision: 'return-to-stock' | 'written-off'; kg: number } | null;
  landed?: { low: number | null; high: number | null; freight_status: 'missing' | 'estimated' | 'quoted' | 'quote-expired'; reason: string | null };
}

export interface RiskFields {
  cost_risk?: CostRisk;
  overrun_mmk?: number | null;
  freight_status?: string;
  short_kg?: number;
}

export interface EntryBody {
  kind: SettlementEntry['kind'];
  reference: string;
  mmk?: number;
  reverses?: string;
  note?: string;
}

const BASE = '/api/v1/agriquill/market';
const post = <T>(path: string, body: unknown) => request<T>(`${BASE}${path}`, { method: 'POST', body: JSON.stringify(body) });
const offer = (id: string) => `/offers/${encodeURIComponent(id)}`;

export const tradeOf = <T extends object>(row: T): Omit<T, 'status'> & TradeFields => row as unknown as Omit<T, 'status'> & TradeFields;
export const riskOf = (row: object): RiskFields => row as RiskFields;
export const confirmArrival = (id: string, body: { arrived_kg: number; rejected_kg: number; reason?: string }) => post<unknown>(`${offer(id)}/delivery`, body);
export const decideRejected = (id: string, decision: 'return-to-stock' | 'written-off', note: string) => post<unknown>(`${offer(id)}/rejected`, { decision, note });
export const recordSettlement = (id: string, body: EntryBody) => post<Settlement>(`${offer(id)}/settlement`, body);
export const cancelOffer = (id: string, reason: string) => post<unknown>(`${offer(id)}/cancel`, { reason });
export const searchByForm = (query: SearchQuery, form: RiceForm | '') => {
  const params = searchParams(query);
  if (query.produce === 'rice' && form) params.set('form', form);
  return request<SupplyResult>(`${BASE}/supply?${params}`);
};
export const setConsent = (listingId: string, body: { share: boolean; radius_km?: number; days?: number }) => post<Listing & { visible_to_buyers: boolean }>(`/listings/${encodeURIComponent(listingId)}/consent`, body);
