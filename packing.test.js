import test from "node:test";
import assert from "node:assert/strict";
import { plan } from "./packing.js";
const base = {
  size: [26, 20, 6],
  pad: 0,
  weight: 100,
  rotation: 1,
  stack: true,
  qty: 2,
};
test("exact fit and full support", () => {
  const p = plan([base]);
  assert.equal(p.index, 0);
  assert.deepEqual(p.placed[1].p, [0, 0, 6]);
});
test("fragile or non-stackable items cannot support others", () => {
  for (const props of [{ fragile: true }, { stack: false }])
    assert.equal(plan([{ ...base, ...props }], 0), null);
});
test("padding changes selection", () =>
  assert.equal(plan([{ ...base, pad: 1 }]).index, 1));
test("upright constraint", () => {
  const item = { ...base, size: [10, 11, 25], qty: 1, rotation: 2 };
  assert.equal(plan([item], 0), null);
  assert.ok(plan([{ ...item, rotation: 6 }], 0));
});
test("partial support is rejected", () => {
  assert.equal(
    plan(
      [
        { ...base, size: [25, 20, 6], qty: 1 },
        { ...base, qty: 1, fragile: true },
      ],
      0,
    ),
    null,
  );
});
test("mixed orders stay in bounds, disjoint, supported and complete", () => {
  for (let i = 1; i <= 20; i++) {
    const p = plan([{ ...base, size: [5, 6, 4], qty: i, rotation: 6 }]);
    assert.equal(p.placed.length, i);
    for (const [j, a] of p.placed.entries()) {
      const end = a.p.map((v, d) => v + a.s[d]);
      assert.ok(end.every((n, d) => n <= p.box[d]));
      let supported = 0;
      for (const b of p.placed.slice(0, j)) {
        const overlap = end.map((v, d) =>
          Math.max(0, Math.min(v, b.p[d] + b.s[d]) - Math.max(a.p[d], b.p[d])),
        );
        assert.ok(overlap.includes(0));
        if (b.p[2] + b.s[2] === a.p[2]) supported += overlap[0] * overlap[1];
      }
      if (a.p[2]) assert.equal(supported, a.s[0] * a.s[1]);
    }
  }
});
