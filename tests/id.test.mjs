import test from 'node:test';
import assert from 'node:assert/strict';
import { entryId, network } from '../worker/id.js';
import { canSubmit, revealed, sortKey } from '../worker/rules.js';
const T = Date.UTC(2026, 11, 31, 16);
test('an IPv6 home is one address however it is written', () => {
  assert.equal(network('2001:db8:0:1::5'), network('2001:0db8:0:1:aa:bb:cc:dd'));
  assert.notEqual(network('2001:db8:0:1::5'), network('2001:db8:0:2::5'));
  assert.equal(network('2001:db8::1'), '2001:db8:0:0');
  assert.equal(network('1.2.3.4'), '1.2.3.4');
});
test('one device always gets the same public id', async () => {
  const a = await entryId('k', 'device-1');
  assert.match(a, /^[0-9a-f]{20}$/);
  assert.equal(a, await entryId('k', 'device-1'));
  assert.notEqual(a, await entryId('k', 'device-2'));
});
test('posting closes before the king is shown', () => {
  assert.ok(canSubmit(T + 170000, T));
  assert.ok(!canSubmit(T + 178000, T));
  assert.ok(!revealed(T + 179000, T));
  assert.ok(revealed(T + 180000, T));
});
test('more swaps win, then the earlier finish', () => {
  assert.ok(sortKey(143, [66000]) > sortKey(142, [1000]));
  assert.ok(sortKey(142, [60000]) > sortKey(142, [66000]));
});
