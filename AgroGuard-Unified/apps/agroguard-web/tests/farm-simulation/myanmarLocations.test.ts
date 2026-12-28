import assert from 'node:assert/strict';
import test from 'node:test';
import {
  allTownships,
  findTownships,
  googleMapsEmbedUrl,
  googleMapsUrl,
  MYANMAR_DIVISIONS,
  nearestTownship,
} from '../../src/features/farm-simulation/lib/myanmarLocations.ts';

test('includes all 15 Myanmar regions, states, and union territory with valid coordinates', () => {
  assert.equal(MYANMAR_DIVISIONS.length, 15);
  const all = allTownships();
  assert(all.length >= 100);
  for (const { township } of all) {
    assert(township.lat >= 9 && township.lat <= 29, `Lat out of Myanmar bounds for ${township.name}`);
    assert(township.lon >= 92 && township.lon <= 102, `Lon out of Myanmar bounds for ${township.name}`);
  }
});

test('finds Myanmar townships by English and Burmese queries', () => {
  const en = findTownships('Pathein');
  assert.equal(en[0]?.township.name, 'Pathein');
  assert.equal(en[0]?.division.id, 'ayeyarwady');

  const my = findTownships('မှော်ဘီ');
  assert.equal(my[0]?.township.name, 'Hmawbi');
  assert.equal(my[0]?.division.id, 'yangon');

  const shan = findTownships('Aungban');
  assert.equal(shan[0]?.division.id, 'shan');
});

test('snaps GPS coordinates to the nearest Myanmar township and formats Google Maps links', () => {
  const near = nearestTownship(16.78, 94.73);
  assert.equal(near.township.name, 'Pathein');
  assert.equal(googleMapsUrl(16.78, 94.73), 'https://www.google.com/maps?q=16.78000,94.73000');
  assert.equal(googleMapsEmbedUrl(16.78, 94.73), 'https://maps.google.com/maps?q=16.78000,94.73000&z=13&output=embed');
});
