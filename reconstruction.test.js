import test from "node:test";
import assert from "node:assert/strict";
import { backProject } from "./reconstruction.js";
test("points preserve source colors and relative depth order", () => {
  const { positions: p, colors } = backProject(
    2,
    1,
    [0, 255],
    [42, 33, 22, 255, 45, 66, 89, 0],
    2,
  );
  assert.deepEqual([...colors], [42, 33, 22, 45, 66, 89]);
  assert.ok(p[0] < 0 && p[3] > 0 && p[2] < p[5]);
});
test("calibrated pinhole ray projects back to source", () => {
  const k = [
    [400, 0, 320],
    [0, 400, 240],
    [0, 0, 1],
  ];
  const { positions: p } = backProject(
    2,
    2,
    [12, 66, 17, 88],
    new Uint8Array(16),
    4 / 3,
    { size: [640, 480], k, d: [0, 0] },
  );
  assert.ok(Math.abs((p[0] * 400) / (1 - p[2]) + 320 - 160) < 1e-4);
});
