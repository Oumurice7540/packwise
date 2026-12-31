// Same inputs for the workbench, a previous planner and CI. No network or files written.
import { samples } from "../samples.js";
import { plan, volume } from "../packing.js";
import { strict as assert } from "node:assert";
import { pathToFileURL } from "node:url";
import { cpus } from "node:os";
import { performance } from "node:perf_hooks";

const baseline = process.argv[2]
  ? (await import(pathToFileURL(process.argv[2]))).plan
  : null;

if (process.argv[2]) assert.equal(typeof baseline, "function", "Baseline must export plan()");

function offsets(solve, stage) {
  const rows = samples;
  const shirt = { id: 3, s: [25, 20, 5], p: [0, 0, 0] };
  const previous = stage === "shirt" ? [] : [shirt];
  const start = solve(rows, 2, previous);
  const next = start.placed[previous.length];
  assert.equal(next.id, stage === "shirt" ? 3 : 1);
  const counts = { total: 0, static: 0, replanned: 0, completed: 0 };
  for (let x = next.p[0]; x <= 40 - next.s[0]; x++) {
    for (let y = 0; y <= 30 - next.s[1]; y++) {
      const item = { ...next, p: [x, y, 0] };
      const locks = [...previous, item];
      const tail = start.placed.slice(locks.length);
      counts.total++;
      if (solve(rows, 2, [...locks, ...tail])) counts.static++;
      let out = solve(rows, 2, locks);
      if (!out) continue;
      counts.replanned++;
      while (out && locks.length < 5) {
        locks.push(out.placed[locks.length]);
        out = solve(rows, 2, locks);
      }
      if (out) counts.completed++;
    }
  }
  return counts;
}

// Generate each order once. Use an explicit carton so a better initial selection
// cannot change the comparison. Coordinates are the same for both versions.
function mixed() {
  let seed = 240773;
  const int = (n) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed * n) / 4294967296);
  };
  const results = { total: 0, found: 0, baseline: 0, gained: 0, lost: 0 };
  // A separate, unlocked run compares carton choice before any item is placed.
  const cartons = { both: 0, smaller: 0, same: 0, larger: 0, onlyNew: 0, onlyOld: 0,
    neither: 0, oldCm3: 0, newCm3: 0, changes: {} };
  for (let n = 0; n < 1000; n++) {
    const rows = Array.from({ length: 5 + int(6) }, () => ({
      size: [6 + int(15), 4 + int(11), 3 + int(11)],
      qty: 1, pad: int(2), weight: 100 + int(901),
      fragile: int(5) === 0, stack: int(5) !== 0, rotation: [1, 2, 6][int(3)],
    }));
    const s = rows[0].size.map((v) => v + 2 * rows[0].pad);
    const p = [int(41 - s[0]), int(31 - s[1]), 0];
    const locks = [{ id: 0, s, p }];
    const out = plan(rows, 2, locks);
    results.total++;
    if (out) {
      assert.deepEqual(out.placed[0].p, p);
      assert.equal(out.placed.length, rows.length);
      assert.ok(plan(rows, 2, out.placed));
      results.found++;
    }
    if (baseline) {
      const before = baseline(rows);
      const after = plan(rows);
      if (after) assert.ok(plan(rows, after.index, after.placed));
      if (before && after) {
        cartons.both++;
        cartons.oldCm3 += volume(before.box);
        cartons.newCm3 += volume(after.box);
        const delta = after.index - before.index;
        cartons[delta < 0 ? "smaller" : delta > 0 ? "larger" : "same"]++;
        const key = ["S", "M", "L", "XL"][before.index] + " -> " +
          ["S", "M", "L", "XL"][after.index];
        cartons.changes[key] = (cartons.changes[key] || 0) + 1;
      } else {
        cartons[before ? "onlyOld" : after ? "onlyNew" : "neither"]++;
      }
      const old = baseline(rows, 2, locks);
      if (old) results.baseline++;
      if (old && !out) results.lost++;
      if (!old && out) results.gained++;
    }
  }
  if (!baseline) return { total: results.total, found: results.found };
  return { ...results, unlockedSelection: cartons };
}

function timing() {
  const groups = [0, 5, 15].map((qty) => {
    const rows = [...samples];
    if (qty) rows.push({
      qty, size: [5, 6, 4], weight: 100, pad: 0,
      stack: true, rotation: 6, fragile: false,
    });
    const locks = [{ id: 3, p: [14, 10, 0], s: [25, 20, 5] }];
    return { rows, qty, locks, times: [] };
  });
  for (let i = -100; i < 1000; i++) {
    for (const { rows, qty, locks, times } of groups) {
      const t = performance.now();
      const out = plan(rows, 2, locks);
      const ms = performance.now() - t;
      if (i >= 0) times.push(ms);
      assert.equal(out.placed.length, 5 + qty);
      assert.deepEqual(out.placed[0].p, locks[0].p);
      assert.ok(plan(rows, 2, out.placed));
    }
  }
  return groups.map(({ times, qty }) => {
    times.sort((a, b) => a - b);
    return { n: 5 + qty, count: times.length, med: (times[499] + times[500]) / 2, p95: times[949] };
  });
}

const grid = (fn) => ({ shirt: offsets(fn, "shirt"), perfume: offsets(fn, "perfume") });
console.log(JSON.stringify({
  node: process.version, cpu: cpus()[0].model.trim(),
  baseline: baseline && grid(baseline),
  current: grid(plan), syntheticMixed: mixed(), timingMs: timing(),
}, null, 2));
