import { test } from "node:test";
import assert from "node:assert/strict";
import { project, compare } from "./overlay.js";
const box = [40, 30, 24],
  item = { p: [4, 3, 0], s: [20, 15, 5] };
const exact = [0.1, 0.1, 0.5, 0.5];
test("AR projections use homogeneous coordinates", () => {
  assert.deepEqual(
    project(
      [
        [1, 0, 100],
        [0, 1, 50],
        [0.002, 0, 1],
      ],
      1,
      0.5,
    ),
    [300, 150],
  );
});
test("AR offset signs and center tolerance", () => {
  assert.match(compare([exact], box, item), /接近/);
  assert.match(compare([[0.2, 0, 0.5, 0.5]], box, item), /左4.0 cm、下3.0 cm/);
});
test("AR does not confirm ambiguous or mismatched footprints", () => {
  for (const objects of [[], [exact, exact], [[0, 0, 0.1, 0.2]]])
    assert.match(compare(objects, box, item), /人工確認/);
});
