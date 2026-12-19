import test from "node:test";
import assert from "node:assert/strict";
import { separate, synthetic } from "./dynamic.js";
import { tangentField, splats } from "./splats.js";
import { PerspectiveCamera } from "three";

test("fixed camera: static layer is immutable and the old parcel does not persist", () => {
  const bg = synthetic(),
    frame = synthetic(0),
    next = synthetic(1.57);
  const first = separate(bg, frame);
  assert.ok(first.moving > 1600);
  assert.ok(first.positions.length > bg.positions.length);
  assert.deepEqual(separate(bg, frame, "static").positions, bg.positions);
  const shifted = separate(bg, next);
  const i = 3 * (60 * 180 + 90);
  assert.ok(first.positions[i + 2] > 0.14);
  assert.equal(shifted.positions[i + 2], bg.positions[i + 2]);
  assert.deepEqual(separate(bg, bg).colors, bg.colors);
});
test("3D splats have finite axes and view-dependent depth sorting", () => {
  const data = synthetic(0);
  const [a, b] = tangentField(data);
  assert.ok(a.every(Number.isFinite) && b.every(Number.isFinite));
  assert.ok(a.some((v, i) => i % 3 === 0 && Math.abs(v) > 0.001));
  const cloud = splats(data),
    cam = new PerspectiveCamera();
  cam.position.z = 2;
  cloud.sortView(cam, { getDrawingBufferSize: () => {} });
  const indices = cloud.geometry.index.array;
  for (let i = 1; i < indices.length; i++)
    assert.ok(
      data.positions[3 * indices[i] + 2] >=
        data.positions[3 * indices[i - 1] + 2],
    );
  cam.position.set(0, 0, -2);
  cam.lookAt(0, 0, 0);
  cloud.sortView(cam, { getDrawingBufferSize: () => {} });
  assert.ok(
    data.positions[3 * indices[0] + 2] > data.positions[3 * indices.at(-1) + 2],
  );
});
