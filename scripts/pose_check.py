"""Synthetic corner noise, not a camera accuracy or item detection test."""
import json
import sys
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from calibration import register


def project(points, rotation, camera):
    return cv2.projectPoints(np.float64(points), rotation, np.float64([-20, -15, 55]),
                             camera, None)[0].reshape(-1, 2)


def simulate(sigma):
    k = np.float64([[720, 0, 480], [0, 720, 270], [0, 0, 1]])
    profile = dict(size=[960, 540], k=k.tolist(), d=[0] * 5)
    rng = np.random.default_rng(240773)
    errors = []
    count = 0
    # 5-cm marker centered on the known top face, 14 cm above the carton floor.
    for theta in (0.0, 0.10, 0.20):
        rotation = np.float64([theta, -theta, 0])
        rim = project([[0, 0, 0], [40, 0, 0], [40, 30, 0], [0, 30, 0]], rotation, k)
        for offset in (1, 2, 3):
            cx, cy = 12.5 + offset, 14.5
            tag = project([[cx + x, cy + y, 10] for x, y in
                           [(-2.5, -2.5), (2.5, -2.5), (2.5, 2.5), (-2.5, 2.5)]], rotation, k)
            for _ in range(50):
                count += 1
                out = register(rim + rng.normal(0, sigma, rim.shape),
                               tag + rng.normal(0, sigma, tag.shape),
                               [40, 30, 24], profile, (960, 540))
                if out and "observed" in out:
                    errors.append(np.abs(np.asarray(out["observed"]) - [cx, cy, 14]))
    if sigma == 0:
        assert len(errors) == count and np.max(errors) < 0.01
    return dict(pixel_sigma=sigma, cases=count, valid=len(errors), rejected=count - len(errors),
                p95_abs_xyz_cm=np.round(np.percentile(errors, 95, axis=0), 3).tolist()
                if errors else None)


if __name__ == "__main__":
    print(json.dumps({"seed": 240773, "opencv": cv2.__version__, "numpy": np.__version__,
                      "synthetic": [simulate(s) for s in (0, 0.5, 1, 2)]}, indent=2))
