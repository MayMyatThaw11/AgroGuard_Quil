import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createMission } from '../../src/features/farm-simulation/lib/fieldMissions.ts';
import { checkInput } from '../../src/features/farm-simulation/lib/rulesEngine.ts';
import { PROHIBITED_INPUTS } from '../../src/features/farm-simulation/lib/safety.ts';

const SERVER_LIST = new URL('../../../../backend/agriquill/agriquill/data/prohibited_inputs.csv', import.meta.url);

const serverRows = readFileSync(SERVER_LIST, 'utf8')
  .trim()
  .split(/\r?\n/)
  .slice(1)
  .map((line) => line.split(','))
  .filter(([, , rule]) => rule === 'prohibited' || rule === 'not_authorised');

test('every input the server bans is blocked here with the same clause', () => {
  assert.ok(serverRows.length > 30);
  for (const [standard, item, , clause] of serverRows) {
    assert.deepEqual(checkInput(item, standard), { state: 'blocked', item, clause, standard }, `${standard} ${item}`);
  }
  assert.equal(serverRows.length, Object.values(PROHIBITED_INPUTS).flat().length);
});

test('a banned input is caught the way people write it', () => {
  assert.equal(checkInput('Urea 46%', 'ASOA_ORGANIC').state, 'blocked');
  assert.equal(checkInput('Synthetic pyrethroids', 'EU_2018_848').state, 'blocked');
  assert.equal(checkInput('bio pesticide', 'USDA_NOP').state, 'not_listed');
  assert.equal(checkInput('neem oil', 'ASEAN_ORGANIC_ASOA').state, 'not_listed');
});

test('no input, no standard and an unknown standard are never reported as allowed', () => {
  assert.equal(checkInput('  ', 'EU_2018_848').state, 'empty');
  assert.equal(checkInput('urea', '').state, 'no_standard');
  assert.equal(checkInput('urea', 'GB_T_19630').state, 'unchecked');
});

const command = (text: string, standard = 'EU_2018_848') =>
  createMission({
    seq: 1,
    kind: 'command',
    machine: 'T-01',
    action: 'Deliver inputs',
    text,
    target: { x: 0, z: 0 },
    paddyId: 'PD-01',
    now: 1,
    windMs: 1,
    standard,
  });

test('a command naming a banned input is blocked with its clause and cannot be approved', () => {
  const mission = command('Deliver inputs. Input: urea');
  assert.equal(mission.phase, 'blocked');
  assert.match(mission.blockedReason ?? '', /2018\/848 Art 24\(1\)\(b\)/);
});

test('a command naming an unlisted input is still only proposed', () => {
  assert.equal(command('Deliver inputs. Input: compost').phase, 'proposed');
});

test('the composer checks the picked input and cannot submit a blocked one', () => {
  const modal = readFileSync(
    new URL('../../src/features/farm-simulation/components/ops/FieldComposerModal.tsx', import.meta.url),
    'utf8',
  );
  assert.match(modal, /checkInput\(/);
  assert.match(modal, /disabled=\{kind === 'command' && \(windExceeded \|\| inputBlocked\)\}/);
});
