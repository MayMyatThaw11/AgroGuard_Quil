import { test } from 'node:test';
import assert from 'node:assert/strict';
import { breakEven, coverageFromCsv, lotsStanding, netResult, nextMove, openLots, paidUp, planFor, stepsDone, tradeStatus, turnFor, type SaleOption, type SaleState, type Turn } from '../../src/features/farm-simulation/components/farmmap/tradeMath.ts';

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

test('a saved harvest is still there after reopening, until all of it is sold', () => {
  const lots = [
    { id: 'new-maize', produce: 'maize', producer_id: 'p1', qty_kg: 900 },
    { id: 'sold', produce: 'rice', producer_id: 'p1', qty_kg: 500, left_kg: 0 },
    { id: 'open', produce: 'rice', producer_id: 'p1', qty_kg: 500, left_kg: 200 },
    { id: 'other-farm', produce: 'rice', producer_id: 'p2', qty_kg: 800 },
  ];
  assert.deepEqual(openLots(lots, 'rice', 'p1').map((lot) => lot.id), ['open']);
  assert.deepEqual(openLots(lots, 'rice', null), []);
});

test('a sale is paid only when nothing is owed', () => {
  assert.equal(paidUp({ paid_on: null, settlement: { outstanding_mmk: 0 } }), true);
  assert.equal(paidUp({ paid_on: '2026-12-30', settlement: { outstanding_mmk: 1750000 } }), false);
  assert.equal(paidUp({ paid_on: '2026-12-30', settlement: { outstanding_mmk: null } }), true);
  assert.equal(paidUp({ paid_on: null, settlement: null }), false);
});

test('the farmer sees one next step, the most urgent first', () => {
  const owed = { status: 'delivered', settlement: { outstanding_mmk: 1750000 } };
  const chosen = { status: 'selected' };
  const waiting = { status: 'candidate' };
  assert.deepEqual(nextMove({ offers: [owed, chosen, waiting], lots: 1, buyers: 2 }), { kind: 'deliver' });
  assert.deepEqual(nextMove({ offers: [owed, owed, waiting], lots: 1, buyers: 2 }), { kind: 'owed', mmk: 3500000 });
  assert.deepEqual(nextMove({ offers: [], lots: 0, buyers: 2 }), { kind: 'harvest' });
  assert.deepEqual(nextMove({ offers: [waiting], lots: 1, buyers: 2 }), { kind: 'offer', count: 2 });
  assert.deepEqual(nextMove({ offers: [waiting], lots: 0, buyers: 0 }), { kind: 'wait' });
  assert.deepEqual(nextMove({ offers: [], lots: 1, buyers: 0 }), { kind: 'idle' });
});

test('a sale with an unknown balance is never shown as money owed', () => {
  assert.deepEqual(nextMove({ offers: [{ status: 'delivered', settlement: { outstanding_mmk: null } }], lots: 0, buyers: 0 }), { kind: 'harvest' });
});

const NEXT: [string, SaleState, Turn, Turn][] = [
  ['offered', { status: 'candidate' }, { who: 'buyer', act: 'choose' }, { who: 'buyer', act: 'choose' }],
  ['chosen, no transport yet', { status: 'selected', pickup: null }, { who: 'farmer', act: 'transport' }, { who: 'farmer', act: 'transport' }],
  ['chosen, pickup booked', { status: 'selected', pickup: {} }, { who: 'buyer', act: 'confirm' }, { who: 'buyer', act: 'confirm' }],
  ['delivered, nothing paid', { status: 'delivered', settlement: { outstanding_mmk: 5000000, reported_mmk: 0 } }, { who: 'buyer', act: 'pay', mmk: 5000000 }, { who: 'buyer', act: 'pay', mmk: 5000000 }],
  [
    'goods not accepted, both have something to do',
    { status: 'delivered', disputed_kg: 250, settlement: { outstanding_mmk: 4750000, reported_mmk: 0 } },
    { who: 'farmer', act: 'decide', kg: 250 },
    { who: 'buyer', act: 'pay', mmk: 4750000 },
  ],
  [
    'goods not accepted, money settled',
    { status: 'delivered', disputed_kg: 250, settlement: { outstanding_mmk: 0, reported_mmk: 0 } },
    { who: 'farmer', act: 'decide', kg: 250 },
    { who: 'farmer', act: 'decide', kg: 250 },
  ],
  ['part paid', { status: 'delivered', settlement: { outstanding_mmk: 1750000, reported_mmk: 0 } }, { who: 'buyer', act: 'pay', mmk: 1750000 }, { who: 'buyer', act: 'pay', mmk: 1750000 }],
  [
    'part paid, buyer reports the rest',
    { status: 'delivered', settlement: { outstanding_mmk: 1750000, reported_mmk: 1750000 } },
    { who: 'farmer', act: 'check-payment', mmk: 1750000 },
    { who: 'farmer', act: 'check-payment', mmk: 1750000 },
  ],
  [
    'buyer reports only some of it',
    { status: 'delivered', settlement: { outstanding_mmk: 1750000, reported_mmk: 750000 } },
    { who: 'farmer', act: 'check-payment', mmk: 750000 },
    { who: 'buyer', act: 'pay', mmk: 1000000 },
  ],
  ['no price was agreed', { status: 'delivered', settlement: { outstanding_mmk: null, reported_mmk: 0 } }, { who: 'farmer', act: 'agree-price' }, { who: 'buyer', act: 'agree-price' }],
  ['paid', { status: 'delivered', settlement: { outstanding_mmk: 0, reported_mmk: 0 } }, { who: null, act: 'done' }, { who: null, act: 'done' }],
  ['cancelled', { status: 'cancelled', disputed_kg: 5 }, { who: null, act: 'closed' }, { who: null, act: 'closed' }],
  ['expired', { status: 'expired' }, { who: null, act: 'closed' }, { who: null, act: 'closed' }],
];

for (const [name, sale, farmer, buyer] of NEXT) {
  test(`whose turn it is: ${name}`, () => {
    assert.deepEqual(turnFor(sale, 'farmer'), farmer);
    assert.deepEqual(turnFor(sale, 'buyer'), buyer);
  });
}

test('the tracker stands at the same step for both sides', () => {
  assert.equal(stepsDone({ status: 'candidate' }), 0);
  assert.equal(stepsDone({ status: 'selected' }), 1);
  assert.equal(stepsDone({ status: 'delivered', settlement: { outstanding_mmk: 1 } }), 2);
  assert.equal(stepsDone({ status: 'delivered', settlement: { outstanding_mmk: null } }), 2);
  assert.equal(stepsDone({ status: 'delivered', settlement: { outstanding_mmk: 0 } }), 3);
  assert.equal(stepsDone({ status: 'cancelled' }), 0);
});

test('the farmer is not sent to arrange transport that is already booked', () => {
  const booked = { status: 'selected', pickup: {} };
  assert.deepEqual(nextMove({ offers: [booked], lots: 0, buyers: 0 }), { kind: 'wait' });
  assert.deepEqual(nextMove({ offers: [{ status: 'delivered', disputed_kg: 250, settlement: { outstanding_mmk: 0 } }], lots: 1, buyers: 1 }), { kind: 'answer' });
  assert.deepEqual(nextMove({ offers: [{ status: 'delivered', settlement: { outstanding_mmk: 9, reported_mmk: 9 } }], lots: 1, buyers: 1 }), { kind: 'answer' });
});
