import test from 'node:test';
import assert from 'node:assert/strict';
import { canStart, canSubmit, checkScore, validTarget } from '../worker/rules.js';
import { cleanName, isBadName } from '../worker/names.js';
const taipei = Date.UTC(2026, 11, 31, 16);
const human = (n, gap = 400) => { let t = 500; return Array.from({ length: n }, (_, i) => (t += gap + ((i * 37) % 90))); };
const ok = (over) => checkScore({ count: 100, times: human(100), startedAt: taipei - 600000, target: taipei, ...over });
test('only a real local New Year midnight is a target', () => { assert.ok(validTarget(taipei)); assert.ok(validTarget(Date.UTC(2027, 0, 1) - 345 * 60000)); assert.ok(!validTarget(taipei + 1000)); assert.ok(!validTarget(Date.UTC(2026, 5, 1))); assert.ok(!validTarget('x')); });
test('doors', () => { assert.ok(canStart(taipei - 60000, taipei)); assert.ok(!canStart(taipei + 1, taipei)); assert.ok(!canStart(taipei - 3600000, taipei)); assert.ok(canSubmit(taipei + 60000, taipei)); assert.ok(!canSubmit(taipei - 60000, taipei)); });
test('honest round passes', () => assert.equal(ok(), null));
test('cheats fail', () => {
  assert.equal(ok({ count: 5000, times: human(5000, 5) }), 'too_fast'); assert.equal(ok({ count: 101 }), 'times');
  assert.equal(ok({ times: Array.from({ length: 100 }, (_, i) => 500 + i * 300) }), 'robotic'); assert.equal(ok({ count: -1, times: [] }), 'count');
  assert.equal(checkScore({ count: 100, times: human(100, 100), startedAt: taipei - 5000, target: taipei }), 'too_fast');
});
test('names', () => {
  for (const n of ['阿梅', 'Grape', 'Dickens', 'Cassie', 'Hancock', '67王', '小幹部', 'Essex', '操場之王', 'Sussex']) assert.ok(!isBadName(n), n);
  for (const n of ['fuck', 'F.u.c.k', 'sh1t', 'fuuuck', '幹你', '幹 你 娘', '智障', 'ass', 'n1gger']) assert.ok(isBadName(n), n);
  assert.equal(cleanName('  a\u200b<b>  c 1234567890123'), 'ab c 1234567'); assert.equal(cleanName(null), '');
});
