// Independent of camera and trial records. One off-target placement per
// synthetic order. Performance here is geometry, not a human packing rate.
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { plan } from "../packing.js";
import { adjustment } from "../adjustment.js";
import { samples } from "../samples.js";

function sequence(seed) {
  return (n) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed * n) / 4294967296);
  };
}
function order(kind, int) {
  return Array.from({ length: 5 + int(4) }, () => {
    const weight = 100 + int(901);
    if (kind === "flat") return {
      size: [12 + int(11), 7 + int(9), 2 + int(4)],
      pad: 0, rotation: 2, stack: true, fragile: false, weight, qty: 1,
    };
    if (kind === "upright") return {
      size: [5 + int(6), 4 + int(6), 9 + int(9)],
      pad: 1, rotation: 2, stack: false, fragile: true, weight, qty: 1,
    };
    return {
      size: [6 + int(15), 4 + int(11), 3 + int(11)],
      pad: int(2), rotation: [1, 2, 6][int(3)], stack: !!int(5),
      fragile: !int(5), weight, qty: 1,
    };
  });
}
function complete(rows, first, initial) {
  const locks = [first];
  let out = plan(rows, initial.index, locks, initial.placed.slice(1));
  while (out && locks.length < rows.length) {
    locks.push(out.placed[locks.length]);
    out = plan(rows, initial.index, locks, out.placed.slice(locks.length));
  }
  if (out) {
    assert.deepEqual(out.placed[0].p, first.p);
    assert.equal(out.placed.length, rows.length);
    assert.ok(plan(rows, initial.index, out.placed));
  }
  return out;
}

const details = [];
async function run(kind, seed) {
  const r = { kind, seed, generated: 300, noInitialPlan: 0, noOffset: 0,
    tested: 0, static: 0, fixed: 0, afterAdjustment: 0, returnedToStart: 0 };
  const int = sequence(seed);
  for (let n = 0; n < r.generated; n++) {
    const rows = order(kind, int);
    const initial = plan(rows, 2);
    if (!initial) { r.noInitialPlan++; continue; }
    const [a, ...tail] = initial.placed;
    const moves = [];
    for (const axis of [0, 1]) {
      for (const delta of [-2, 2]) {
        const p = a.p.slice();
        p[axis] += delta;
        if (p[axis] >= 0 && p[axis] + a.s[axis] <= initial.box[axis]) moves.push(p);
      }
    }
    if (!moves.length) { r.noOffset++; continue; }
    const p = moves[int(moves.length)];
    const first = { ...a, p };
    r.tested++;
    const same = !!plan(rows, 2, [first, ...tail]);
    const fixed = !!complete(rows, first, initial);
    if (same) { r.static++; assert.ok(fixed); }
    let correction = null;
    if (fixed) r.fixed++;
    else {
      correction = await adjustment(rows, initial, [], first, () => false);
      if (correction) {
        assert.ok(complete(rows, { ...first, p: correction.p }, initial));
        r.afterAdjustment++;
        if (correction.p.every((v, i) => v === a.p[i])) r.returnedToStart++;
      }
    }
    details.push([kind, seed, n + 1, a.id, a.p.join(" "), p.join(" "),
      Number(same), Number(fixed), correction?.p.join(" ") || ""]);
  }
  assert.equal(r.noInitialPlan + r.noOffset + r.tested, r.generated);
  return r;
}

const scenarios = [];
for (const [kind, seed] of [["flat", 5101], ["upright", 5102], ["mixed", 5103]])
  scenarios.push(await run(kind, seed));
const initial = plan(samples, 2);
const item = { ...initial.placed[0], p: [2, 0, 0] };
const fix = await adjustment(samples, initial, [], item, () => false);
assert.deepEqual(fix.p, [1, 0, 0]);
const final = complete(samples, { ...item, p: fix.p }, initial);
const finalRoute = final.placed.map(({ name, id, p, s }) => ({ name, id, p, s }));
console.log(JSON.stringify({ scenarios, finalRoute }, null, 2));
if (process.argv[2]) {
  const columns = "kind,seed,case,first_item_id,start_cm,offset_cm,static,fixed,correction_cm";
  await writeFile(process.argv[2], [columns, ...details.map((r) => r.join(","))].join("\n") + "\n",
    { flag: "wx" });
}
