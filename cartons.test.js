import test from "node:test";
import assert from "node:assert/strict";
import { samples } from "./samples.js";
import { plan } from "./packing.js";
import { adjustment } from "./adjustment.js";
import { estimate } from "./fulfillment.js";
import { available, validLibrary, validCarton, planWith, effectiveRates, defaults } from "./cartons.js";

const custom = { name: "示範紙箱", size: [40, 30, 22], grams: 275, price: 19.5, stock: 2 };
const library = (list, include = true) => ({ include, custom: list });
const change = (props) => ({ ...custom, ...props });

test("reject invalid dimensions, stock, blank labels, price and tare", () => {
  assert.ok(validCarton(custom));
  for (const field of [{ size: [0, 2, 3] }, { size: [201, 30, 12] }, { size: [22, 24] }, { size: [20, 20.1, 30] },
    { grams: -2 }, { name: " " }, { stock: -1 }, { stock: 1.5 }, { price: 0.001 },
    { price: Infinity }, { price: null }, { builtin: true }]) {
    assert.equal(validCarton(change(field)), false);
  }
});

test("reserve built-in names and reject duplicate labels", () => {
  assert.equal(validLibrary(library([change({ name: "ｘｌ" })])), false);
  assert.equal(validLibrary(library([custom, custom])), false);
  assert.ok(validLibrary(library([custom])));
});

test("smaller feasible in-stock carton wins, never a shorter but impossible carton", () => {
  const tiny = change({ name: "太矮", size: [40, 30, 18] });
  const choices = available(library([custom, tiny]));
  assert.equal(planWith(choices, samples).carton.name, custom.name);
  assert.equal(planWith(choices, samples, choices.indexOf(tiny)), null);
  assert.equal(planWith(choices, samples, choices.indexOf(defaults[3])).index, 5);
  assert.equal(planWith(available(library([change({ stock: 0 })])), samples).carton.name, "L");
  assert.equal(planWith(available(library([change({ stock: 0 })], false)), samples), null);
});

test("merchant priority on equal volume and explicit custom-only mode", () => {
  const tie = change({ size: [40, 30, 24] });
  assert.equal(planWith(available(library([tie])), samples).carton, tie);
  const large = change({ size: [50, 40, 33] });
  assert.equal(planWith(available(library([large], false)), samples).carton, large);
});

test("empty carton and additional supplies are counted once and defaults are unchanged", () => {
  const rates = [80, 5, 800, 100000, 35, 9];
  const test = planWith([custom], samples);
  const priced = effectiveRates(custom, rates, 20);
  assert.deepEqual(priced, [19.5, 5, 295, 100000, 35, 9]);
  assert.deepEqual(estimate(test, priced), { billed: 3, material: 34.5, shipping: 62 });
  assert.deepEqual(effectiveRates(defaults[2], rates, 20), [80, 5, 800, 100000, 35, 9]);
});

test("adjustment, undo/replay and lock validation respect the custom carton", async () => {
  const solve = (...args) => planWith([custom], ...args);
  const out = solve(samples);
  const a = { ...out.placed[0], p: [2, 0, 0] };
  assert.equal(solve(samples, 0, [a]), null);
  const fix = await adjustment(samples, out, [], a, () => false, solve);
  assert.deepEqual(fix.p, [1, 0, 0]);
  const locks = [{ ...a, p: fix.p }];
  let next = solve(samples, 0, locks);
  while (locks.length < 5) {
    locks.push(next.placed[locks.length]);
    next = solve(samples, 0, locks, next.placed.slice(locks.length));
    assert.deepEqual(next.box, custom.size);
  }
  assert.equal(solve(samples, 0, locks.slice(0, 4), locks.slice(4)).placed.length, 5);
  assert.equal(solve(samples, 0, [{ ...a, p: [16, 0, 0] }]), null);
});

test("V5.7 without custom cartons preserves the four legacy plans", () => {
  for (const choice of [-1, 0, 1, 2, 3]) {
    const out = planWith(defaults, samples, choice);
    assert.deepEqual(out?.placed, plan(samples, choice)?.placed);
  }
});

test("full confirmation places the headphones on the floor, then the book on the shirt", () => {
  const locks = [{ id: 3, s: [25, 20, 5], p: [1, 0, 0] }];
  let next = planWith(defaults, samples, 2, locks);
  while (locks.length < 5) {
    locks.push(next.placed[locks.length]);
    next = planWith(defaults, samples, 2, locks, next.placed.slice(locks.length));
  }
  assert.deepEqual(next.placed.map((a) => [a.id, a.p]), [
    [3, [1,0,0]], [1, [26,0,0]], [4, [26,10,0]], [2, [0,20,0]], [0, [1,0,5]],
  ]);
});
