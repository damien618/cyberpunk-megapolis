import assert from 'node:assert/strict';
import { renderQuality } from '../src/rendering/Quality.js';

globalThis.devicePixelRatio = 2;
const stored = new Map();
globalThis.localStorage = {
  getItem: key => stored.get(key),
  setItem: (key, value) => stored.set(key, value),
};

let updates = 0;
const q = renderQuality(new URLSearchParams(), () => updates++);
const simulate = (target, seconds, fps) => {
  for (let frame = 0; frame < seconds * fps; frame++) target.sample(1 / fps);
};
assert.equal(q.name, 'auto');
assert.equal(q.ratio, 1.25);
simulate(q, 1, 25);
assert.equal(updates, 0);
simulate(q, 10, 30);
assert.equal(q.ratio, .75);
assert.ok(q.low && q.constrained);
q.setDetailView(true);
assert.equal(q.ratio, 1.25);
q.setDetailView(false);
assert.equal(q.ratio, .75);
simulate(q, 8, 60);
assert.equal(q.ratio, .75);
simulate(q, 120, 60);
assert.equal(q.ratio, 1.5);
assert.ok(!q.low && !q.constrained);

for (const [profile, expected] of [['balanced', 1.25], ['eco', .85], ['ultra', 1.75]]) {
  q.select(profile);
  q.setDetailView(true);
  simulate(q, 10, 25);
  assert.equal(q.ratio, expected);
  assert.equal(renderQuality(new URLSearchParams()).name, profile);
}
q.select('auto');
const fixed = renderQuality(new URLSearchParams('pr=1.6'));
fixed.setDetailView(true);
simulate(fixed, 15, 20);
assert.equal(fixed.ratio, 1.6);
globalThis.devicePixelRatio = 1;
assert.equal(fixed.ratio, 1);
console.log('Quality profiles, recovery, storage and diagnostic override OK');
