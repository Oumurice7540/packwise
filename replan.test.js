import test from "node:test";
import assert from "node:assert/strict";
import { plan, placementIssue } from "./packing.js";
import { samples } from "./samples.js";
import { adjustment, diagnose } from "./adjustment.js";
import { orderKey, compareTrials, trialCSV, retention } from "./trials.js";

const shirt = (x, y = 0) => ({ id: 3, s: [25, 20, 5], p: [x, y, 0] });

test("offset support can begin inside both horizontal axes", () => {
  const result = plan(samples, 2, [shirt(1, 3)]);
  assert.deepEqual(result.placed.find((a) => a.id === 0).p, [1, 3, 5]);
  assert.deepEqual(result.placed[0].p, [1, 3, 0]);
  assert.equal(plan(samples, 2, [shirt(2)]), null);
});

// Independent voxel check for every intermediate plan in the two grids.
function inspect({ placed, box }) {
  const [w, d, h] = box;
  const cells = new Uint8Array(w * d * h);
  assert.deepEqual(placed.map((a) => a.id).sort(), [0, 1, 2, 3, 4]);
  for (const { id, s, p } of placed) {
    const item = samples[id];
    const dims = item.size.map((n) => n + 2 * item.pad);
    assert.deepEqual([...s].sort(), [...dims].sort());
    if (item.rotation <= 2) assert.equal(s[2], dims[2]);
    if (item.rotation === 1) assert.deepEqual(s, dims);
    assert.ok(p.every((v, i) => Number.isInteger(v) && v >= 0 && v + s[i] <= box[i]));
    for (let x = p[0]; x < p[0] + s[0]; x++)
      for (let y = p[1]; y < p[1] + s[1]; y++)
        for (let z = p[2]; z < p[2] + s[2]; z++) {
          const i = z * w * d + y * w + x;
          if (z === p[2] && z) assert.equal(cells[i - w * d], 1);
          assert.equal(cells[i], 0);
          cells[i] = item.stack && !item.fragile ? 1 : 2;
        }
  }
}
for (const [stage, expected] of [[0, 44], [1, 20]]) {
  test("confirmed grid " + stage + " keeps progress through the fifth item", () => {
    const fixed = stage ? [shirt(0)] : [];
    const item = plan(samples, 2, fixed).placed[stage];
    let solved = 0;
    for (let x = item.p[0]; x <= 40 - item.s[0]; x++)
      for (let y = 0; y <= 30 - item.s[1]; y++) {
        const locks = [...fixed, { ...item, p: [x, y, 0] }];
        let out = plan(samples, 2, locks);
        if (!out) continue;
        solved++;
        inspect(out);
        while (locks.length < samples.length) {
          locks.push(out.placed[locks.length]);
          out = plan(samples, 2, locks, out.placed.slice(locks.length));
          inspect(out);
          assert.ok(out.placed.slice(0, locks.length).every((a, i) => a.p === locks[i].p));
        }
      }
    assert.equal(solved, expected);
  });
}

test("replay revalidates a full alternative and never fixes the tail", () => {
  const rows = [
    [[20, 10, 13], 132, false], [[21, 10, 12], 242, false],
    [[22, 14, 6], 217, true], [[17, 11, 10], 101, false],
    [[19, 13, 6], 204, true], [[16, 13, 12], 217, false],
  ].map(([size, weight, stack]) =>
    ({ size, weight, stack, fragile: false, rotation: 1, pad: 0, qty: 1 }));
  const [first, ...tail] = [
    [0, [0, 0, 0]], [4, [20, 0, 0]], [2, [0, 13, 0]],
    [3, [22, 13, 0]], [1, [0, 13, 6]], [5, [20, 0, 6]],
  ].map(([id, p]) => ({ id, p, s: rows[id].size }));
  assert.equal(plan(rows, 2, [first]), null);
  const result = plan(rows, 2, [first], tail);
  assert.equal(result.placed.filter((a) => a.locked).length, 1);
  tail[0].p = [19, 0, 0];
  assert.equal(plan(rows, 2, [first], tail), null);
});

test("diagnostics preserve boundaries, orientation, support and fragile rules", () => {
  const { placed, box } = plan(samples);
  const a = placed[0];
  const issue = (p, below) => placementIssue({ ...a, p }, box, [below || a]);
  assert.equal(issue([1.5, 0, 0]), "coordinate");
  assert.equal(issue([-1, 0, 0]), "bounds");
  assert.equal(issue([0, 0, 0]), "overlap");
  assert.equal(issue([1, 0, 5]), "support");
  assert.equal(issue([0, 0, 5], { ...a, fragile: true }), "fragile");
  assert.equal(placementIssue({ ...a, s: [20, 25, 5] }, box, []), "orientation");
});

test("a one-centimetre adjustment is verified, optional and cancellable", async () => {
  const result = plan(samples);
  const at = { ...result.placed[0], ...shirt(2) };
  assert.match(diagnose(at, result, 0), /其餘商品/);
  const run = (cancel) => adjustment(samples, result, [], at, () => cancel);
  assert.deepEqual((await run(false)).p, [1, 0, 0]);
  assert.equal(await run(true), null);
  assert.deepEqual(at.p, [2, 0, 0]);
});

test("matched trials count negative results, exclude failed controls and unmatched orders", () => {
  const a = { pair: "01", order: "X", skill: "新手", group: "A", grams: 100, seconds: 60, status: "通過" };
  const c = { ...a, group: "C", grams: 110, seconds: 58 };
  assert.deepEqual(compareTrials([a, c]), { pairs: 1, a: 100, c: 110, reduction: -10, seconds: -2 });
  for (const change of [{ status: "防護未過" }, { skill: "熟手" }, { order: "Y" }, { pair: "02" }, { group: "B" }]) {
    assert.equal(compareTrials([a, { ...c, ...change }]).pairs, 0);
  }
  assert.equal(compareTrials([]).reduction, null);
});

test("anonymous trial keys and exports omit product identifiers", () => {
  const item = { ...samples[0], name: "personal", sku: "ABC001" };
  assert.equal(orderKey([item]), orderKey([samples[0]]));
  assert.notEqual(orderKey([item]), orderKey([{ ...item, qty: 2 }]));
  assert.notEqual(orderKey([item]), orderKey([{ ...item, pad: 1 }]));
  const csv = trialCSV([{ ...item, pair: "=formula", status: "未完成" }]);
  assert.match(csv, /'=formula/);
  assert.match(csv, /未完成/);
  assert.doesNotMatch(csv, /personal|ABC001/);
});

test("static vs guided retention includes failed and unfinished attempts", () => {
  const b = { pair: "P", order: "X", skill: "新手", group: "B", kept: "是", status: "通過" };
  const c = { ...b, group: "C" };
  const records = [b, { ...c, status: "防護未過" },
    { ...b, pair: "Q", status: "未完成", kept: "未完成" }, { ...c, pair: "Q" },
    { ...b, pair: "R", kept: "否" }, { ...c, pair: "R" }];
  assert.deepEqual(retention(records), { pairs: 3, static: 1, guided: 2 });
});
