import test from 'node:test';
import assert from 'node:assert/strict';
import { entryId, readTicket, signTicket } from '../worker/ticket.js';
import { canSubmit, revealed, sortKey } from '../worker/rules.js';
const T = Date.UTC(2026, 11, 31, 16);
test('a ticket survives the trip, and any change breaks it', async () => {
  const t = await signTicket('k', { target: T, name: '阿梅 ✌', id: 'x' });
  assert.deepEqual(await readTicket('k', t), { target: T, name: '阿梅 ✌', id: 'x' });
  assert.equal(await readTicket('other', t), null); assert.equal(await readTicket('k', `A${t}`), null); assert.equal(await readTicket('k', 'junk'), null); assert.equal(await readTicket('k', undefined), null);
});
test('one device always gets the same public id', async () => { const a = await entryId('k', 'device-1'); assert.match(a, /^[0-9a-f]{20}$/); assert.equal(a, await entryId('k', 'device-1')); assert.notEqual(a, await entryId('k', 'device-2')); });
test('posting closes before the king is shown', () => { assert.ok(canSubmit(T + 170000, T)); assert.ok(!canSubmit(T + 178000, T)); assert.ok(!revealed(T + 179000, T)); assert.ok(revealed(T + 180000, T)); });
test('more swaps win, then the earlier finish', () => { assert.ok(sortKey(143, [66000]) > sortKey(142, [1000])); assert.ok(sortKey(142, [60000]) > sortKey(142, [66000])); });
