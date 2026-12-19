import test from "node:test";
import assert from "node:assert/strict";
import { plan } from "./packing.js";
import { estimate, tracker, locate } from "./fulfillment.js";
const row = {
  size: [10, 10, 10],
  qty: 2,
  rotation: 1,
  pad: 0,
  weight: 100,
  stack: true,
};
const fixed = { id: 0, p: [12, 0, 0], s: row.size };
test("replan retains actual location and does not double-count identical units", () => {
  const r = plan([row], 0, [fixed]);
  assert.deepEqual(
    r.placed.map((a) => a.p),
    [fixed.p, [0, 0, 0]],
  );
  assert.equal(r.used, 2000);
  assert.equal(r.placed[0].locked, true);
});
test("reject impossible locks", () => {
  for (const locks of [
    [fixed, fixed],
    [{ ...fixed, p: [17, 0, 0] }],
    [{ ...fixed, p: [0, 0, 1] }],
    [{ ...fixed, s: [9, 10, 10] }],
    [{ ...fixed, id: 1 }],
    [{ ...fixed, p: [NaN, 0, 0] }],
  ])
    assert.equal(plan([row], 0, locks), null);
  assert.equal(
    plan([{ ...row, qty: 1 }], 0, [fixed, { ...fixed, p: [0, 0, 0] }]),
    null,
  );
});
test("prevents placing above locked fragile goods", () => {
  const r = { ...row, fragile: true };
  assert.equal(plan([r], 2, [fixed, { ...fixed, p: [12, 0, 10] }]), null);
});
test("same category tracks retain IDs after frame reordering", () => {
  const track = tracker();
  const hit = (x) => ({ category: 41, box: [x, 1, 10, 10] });
  assert.deepEqual(
    track([hit(1), hit(20)]).map((r) => r.track),
    [1, 2],
  );
  assert.deepEqual(
    track([hit(22), hit(2)]).map((r) => r.track),
    [2, 1],
  );
});
test("freight uses higher of gross and volumetric weight", () => {
  const r = plan([row], 0);
  assert.deepEqual(estimate(r, [15, 5, 200, 6000, 40, 10]), {
    billed: 2,
    material: 15,
    shipping: 60,
  });
  assert.equal(estimate(r, [15, 5, 2000, 6000, 40, 10]).billed, 3);
});
test("AR only suggests a unique footprint", () => {
  const a = [0.5, 0.5, 0.25, 0.25];
  assert.deepEqual(locate([a], [40, 40], fixed), [20, 20]);
  assert.equal(locate([a, a], [40, 40], fixed), null);
});
