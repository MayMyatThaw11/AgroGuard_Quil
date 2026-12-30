import assert from 'node:assert/strict';
import test from 'node:test';
import {
  certificateLine,
  conversionLine,
  numberCheck,
} from '../../src/features/farm-simulation/components/ops/complianceLines.ts';

const day = (iso: string) => iso;
const certificate = {
  label: 'Organic certificate',
  number: 'O-1',
  due: '2027-01-11',
  due_for: 'expiry' as const,
  deadline_status: null,
};

test('a certificate with 13 days left is red and 15 days is amber', () => {
  assert.deepEqual(certificateLine({ ...certificate, days_left: 13, alert: 'urgent' }, false, day), {
    tone: 'red',
    word: 'Urgent',
    text: 'O-1 · expires 2027-01-11 · 13 days left',
  });
  assert.equal(certificateLine({ ...certificate, days_left: 15, alert: 'due' }, false, day).tone, 'amber');
  assert.equal(certificateLine({ ...certificate, days_left: 90, alert: null }, false, day).tone, 'green');
});

test('an expired certificate is red and a yearly deadline keeps its TO VERIFY label', () => {
  const line = certificateLine({ ...certificate, days_left: -3, alert: 'expired' }, false, day);
  assert.equal(line.tone, 'red');
  assert.match(line.text, /3 days ago/);
  const renewal = certificateLine(
    { ...certificate, days_left: 40, alert: 'due', due_for: 'renewal deadline', deadline_status: 'TO VERIFY' },
    false,
    day,
  );
  assert.match(renewal.text, /renew by 2027-01-11 · 40 days left · TO VERIFY/);
});

const EU = {
  standard: 'EU_2018_848',
  qualifies: true,
  earliest: '2027-03-03',
  reason: null,
  anchor: 'sowing' as const,
  clause: 'Regulation (EU) 2018/848 Annex II Part I 1.7.1',
  status: 'fetched',
};

test('each standard states its own conversion anchor and date', () => {
  assert.equal(conversionLine(EU, false, day).text, 'EU-organic sowing from 2027-03-03');
  assert.equal(
    conversionLine({ ...EU, standard: 'USDA_NOP', anchor: 'harvest' }, false, day).text,
    'NOP-organic harvest from 2027-03-03',
  );
  assert.match(
    conversionLine({ ...EU, standard: 'ASEAN_ORGANIC_ASOA', status: 'TO VERIFY' }, false, day).text,
    /TO VERIFY/,
  );
});

test('a plot before its date is red and an unknown date is never shown as organic', () => {
  assert.equal(conversionLine({ ...EU, qualifies: false }, false, day).tone, 'red');
  assert.equal(conversionLine({ ...EU, qualifies: null }, false, day).tone, 'amber');
  const none = conversionLine({ ...EU, qualifies: false, earliest: null }, false, day);
  assert.equal(none.text, 'No conversion start date recorded');
  assert.equal(conversionLine(null, false, day).text, 'No organic claim recorded for this plot');
});

const task = { numbers_checked: true, blocked_reason: null as string | null };

test('checked numbers get a tick and a mismatch names the number', () => {
  assert.deepEqual(numberCheck(task), { state: 'checked' });
  assert.deepEqual(
    numberCheck({
      numbers_checked: false,
      blocked_reason: 'UNTRACED_NUMBER:12, 7.5 in the text is not backed by the evidence',
    }),
    { state: 'held', numbers: ['12', '7.5'] },
  );
});

test('a mismatch hidden behind another block is still held, and no check is not a tick', () => {
  assert.deepEqual(numberCheck({ numbers_checked: false, blocked_reason: 'NO_CAPACITY:busy' }), {
    state: 'held',
    numbers: [],
  });
  assert.deepEqual(numberCheck({ blocked_reason: null }), { state: 'unchecked' });
});
