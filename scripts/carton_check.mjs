// Synthetic geometry audit, independent of the solver's overlap / support tests.
// The fixture has integer cm, one of each SKU. No claims about load capacity.
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { available, defaults, planWith, validLibrary } from "../cartons.js";
import { samples } from "../samples.js";
import { mixedOrders } from "./orders.mjs";

function audit(rows, result) {
  const [W, D, H] = result.box;
  assert.deepEqual(result.carton.size, result.box);
  const seen = new Set();
  const grid = new Uint8Array(W * D * H);
  for (const { id, p, s } of result.placed) {
    const row = rows[id];
    assert.ok(row && row.qty === 1 && !seen.has(id));
    seen.add(id);
    const padded = row.size.map((v) => v + row.pad * 2);
    assert.deepEqual(s.slice().sort((a,b) => a-b), padded.slice().sort((a,b) => a-b));
    if (row.rotation === 1) assert.deepEqual(s, padded);
    if (row.rotation === 2) assert.equal(s[2], padded[2]);
    for (let i = 0; i < 3; i++) {
      assert.ok(Number.isInteger(p[i]) && p[i] >= 0 && p[i]+s[i] <= result.box[i]);
    }
    const [x0, y0, z0] = p;
    for (let y = y0; y < y0+s[1]; y++) {
      for (let x = x0; x < x0+s[0]; x++) {
        let index = (z0 * D + y) * W + x;
        if (z0 > 0) assert.equal(grid[index-W*D], 1, "unsupported or fragile base");
        for (let z = 0; z < s[2]; z++, index += W*D) {
          assert.equal(grid[index], 0, "occupied cell");
          grid[index] = row.stack && !row.fragile ? 1 : 2;
        }
      }
    }
  }
  assert.equal(seen.size, rows.length);
  return W * D * H;
}

// Only the dimensions and availability matter. Non-geometric fields are
// dummy validation inputs, not observations, inventory or financial data.
const carton = { name: "C22", size: [40, 30, 22], price: 0, grams: 1, stock: 1 };
assert.ok(validLibrary({ custom: [carton], include: true }));
const extended = available({ custom: [carton], include: true });
const outOfStock = available({ custom: [{ ...carton, stock: 0 }], include: true });
const totals = { seed: 240773, orders: 0, auditedPlans: 0, defaultsCm3: 0, extendedCm3: 0,
  selectedCustom: 0, from: {}, stockoutMatches: 0, sample: [] };
for (const list of [defaults, extended, outOfStock]) {
  const out = planWith(list, samples);
  totals.sample.push({ carton: out.carton.name, size: out.box, cm3: audit(samples, out) });
}
assert.deepEqual(totals.sample.map((v) => v.carton), ["L","C22","L"]);

const lines = ["case,default_box,extended_box,out_of_stock_box,default_cm3,extended_cm3"];
for (const { rows } of mixedOrders()) {
  const [a, b, c] = [defaults, extended, outOfStock].map((list) => planWith(list, rows));
  const v = audit(rows, a), w = audit(rows, b);
  audit(rows, c);
  totals.auditedPlans += 3;
  assert.equal(a.carton.name, c.carton.name);
  totals.stockoutMatches++;
  totals.defaultsCm3 += v;
  totals.extendedCm3 += w;
  if (b.carton.name === carton.name) {
    totals.selectedCustom++;
    const key = a.carton.name;
    totals.from[key] = (totals.from[key] || 0) + 1;
  } else assert.equal(b.carton.name, a.carton.name);
  lines.push([++totals.orders, a.carton.name, b.carton.name, c.carton.name, v, w].join(","));
}
if (process.argv[2]) await writeFile(process.argv[2], lines.join("\n") + "\n", { flag: "wx" });
console.log(JSON.stringify(totals, null, 2));
