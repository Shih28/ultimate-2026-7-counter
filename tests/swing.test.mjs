import test from 'node:test';
import assert from 'node:assert/strict';
import { SwingCounter } from '../src/swing.js';
// hands at height a*sin; returns swaps counted over `sec` seconds
function run({ hz, amp = 0.35, fps = 30, sec = 10, noise = 0, right = -1, drift = 0, lag = 0 }) {
  const c = new SwingCounter();
  let seed = 1;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 2;
  for (let i = 0; i <= sec * fps; i++) {
    const t = i / fps,
      s = Math.sin(2 * Math.PI * hz * t) * amp;
    const s2 = Math.sin(2 * Math.PI * hz * t - lag) * amp;
    c.push(s + rnd() * noise + drift * t, s2 * right + rnd() * noise + drift * t, t * 1000);
  }
  return c;
}
test('one swap per half cycle, slow to very fast', () => {
  for (const hz of [0.5, 1, 2, 3, 4]) {
    const n = run({ hz }).count;
    assert.ok(Math.abs(n - hz * 20) <= 1, `${hz} Hz gave ${n}`);
  }
});
test('still right on a slow phone at 12 fps', () => {
  const n = run({ hz: 2, fps: 12 }).count;
  assert.ok(Math.abs(n - 40) <= 2, `${n}`);
});
test('tracking jitter does not count', () => assert.equal(run({ hz: 1, amp: 0, noise: 0.06 }).count, 0));
test('jitter does not add swaps to real swings', () => {
  const n = run({ hz: 1.5, noise: 0.05 }).count;
  assert.ok(Math.abs(n - 30) <= 1, `${n}`);
});
test('waving one hand does not count', () => assert.equal(run({ hz: 1.5, amp: 0.8, right: 0 }).count, 0));
test('both hands moving together does not count', () => assert.equal(run({ hz: 1.5, amp: 0.8, right: 1 }).count, 0));
test('player drifting closer does not break it', () => {
  const n = run({ hz: 1.5, drift: 0.05 }).count;
  assert.ok(Math.abs(n - 30) <= 1, `${n}`);
});
test('a trailing hand still counts, at any frame rate', () => {
  for (const fps of [10, 15, 30])
    for (const hz of [1, 1.5, 2, 3]) {
      if (hz * 4 > fps) continue;
      const n = run({ hz, fps, lag: Math.PI / 3 }).count;
      assert.ok(Math.abs(n - hz * 20) <= 3, `${hz} Hz at ${fps} fps gave ${n}`);
    }
});
test('times match the count', () => {
  const c = run({ hz: 2 });
  assert.equal(c.times.length, c.count);
});
