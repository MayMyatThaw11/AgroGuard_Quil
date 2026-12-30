import { test } from 'node:test';
import assert from 'node:assert/strict';
import { breakEven, coverageFromCsv, lotsStanding, netResult, planFor, tradeStatus, type SaleOption } from '../../src/features/farm-simulation/components/farmmap/tradeMath.ts';

const COST = 4_800_000;
const option = (acceptedKg: number, price: number, costs: number | null): SaleOption => ({ acceptedKg, price, costs: { transport: costs } });

test('the three fallback options give the net amounts in the impact sheet', () => {
  const rows = [option(5000, 930, 80_000), option(4750, 1020, 350_000), option(4750, 1020, 200_000)].map((o) => netResult(o, COST));
  assert.deepEqual(rows.map((r) => r.cash), [4_570_000, 4_495_000, 4_645_000]);
  assert.deepEqual(rows.map((r) => r.result), [-230_000, -305_000, -155_000]);
});

test('the shared trip breaks even at 1,053 whole kyat', () => {
  assert.equal(breakEven(option(4750, 1020, 200_000), COST), 1053);
  assert.equal(breakEven(option(0, 1020, 200_000), COST), null);
});

test('missing freight shows a subtotal and never a net amount', () => {
  const out = netResult(option(4750, 1020, null), COST);
  assert.equal(out.cash, null);
  assert.equal(out.result, null);
  assert.equal(out.subtotal, 4_845_000);
  assert.deepEqual(out.missing, ['transport']);
  assert.equal(breakEven(option(4750, 1020, null), COST), null);
  assert.deepEqual(netResult({ acceptedKg: null, price: null, costs: {} }, COST).missing, ['acceptedKg', 'price']);
});

test('changing the plot drops the season plan that belonged to the other plot', () => {
  const prefill = { parcel: 'p1', plan: { engine: 'x' } };
  assert.equal(planFor(prefill, 'p1'), prefill.plan);
  assert.equal(planFor(prefill, 'p2'), null);
  assert.equal(planFor(null, 'p1'), null);
});

test('split lots count once in stored stock', () => {
  const lots = [
    { id: 'L1', mass_kg: 3000, voided_at: null, mill: null, balance: { moved_kg: 3000 } },
    { id: 'A', mass_kg: 1900, voided_at: null, mill: null, balance: { moved_kg: 0 } },
    { id: 'B', mass_kg: 50, voided_at: '2026-01-01', mill: null },
    { id: 'C', mass_kg: 100, mill: null },
  ];
  assert.deepEqual(lotsStanding(lots).map((l) => [l.id, l.standing_kg]), [['A', 1900], ['C', 100]]);
});

test('the export notice reads the same coverage as the file', () => {
  const file = 'section,field,value\r\nnotice,EXAMPLE DATA. This is not a verified shipment.,"INCOMPLETE: lots, inputs"\r\n';
  assert.deepEqual(coverageFromCsv(file), { statement: 'EXAMPLE DATA. This is not a verified shipment.', coverage: 'INCOMPLETE: lots, inputs' });
  assert.equal(coverageFromCsv('section,field,value\r\n'), null);
});

test('cancelled and expired sales are not treated as chosen', () => {
  assert.equal(tradeStatus('cancelled'), 'closed');
  assert.equal(tradeStatus('expired'), 'closed');
  assert.equal(tradeStatus('selected'), 'chosen');
  assert.equal(tradeStatus('candidate'), 'waiting');
});
