import test from "node:test";
import assert from "node:assert/strict";
import { groupFrame, suggestion } from "./catalog.js";
import { plan } from "./packing.js";

test("count within each frame without accumulation", () => {
  const cup = { category: 41, name: "杯子", score: 0.9 };
  const book = { category: 73, name: "書籍", score: 0.8 };
  assert.deepEqual(groupFrame([cup, book, { ...cup, score: 0.65 }]), [
    { ...cup, score: 0.65, qty: 2 },
    { ...book, qty: 1 },
  ]);
  assert.deepEqual(groupFrame([cup]), [{ ...cup, qty: 1 }]);
  assert.deepEqual(groupFrame([]), []);
});
test("cup suggestion adds cushioning, keeps upright and prevents stacking", () => {
  const item = { ...suggestion(41), size: [12, 10, 12], weight: 400, qty: 1 };
  const result = plan([item]);
  assert.equal(result.index, 1);
  assert.equal(result.placed[0].s[2], 16);
  assert.equal(result.used, 16 * 14 * 16);
  assert.equal(item.fragile, true);
  assert.equal(item.stack, false);
  assert.equal(item.rotation, 2);
});
