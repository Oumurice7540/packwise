import unittest
import cv2
import numpy as np

from geometry import analyze, example, DICT


class LBracketGeometryTests(unittest.TestCase):
    def test_l_bracket_example_locks_rim_and_finds_parcel(self):
        buf = np.frombuffer(example("l_bracket"), dtype=np.uint8)
        img = cv2.imdecode(buf, cv2.IMREAD_COLOR)
        res = analyze(img, "l_bracket", {"box": [40, 30, 24]})
        self.assertNotIn("error", res)
        self.assertEqual(res.get("fixture"), "l_bracket")
        self.assertTrue(res.get("aligned"))
        self.assertGreaterEqual(res.get("rim_edge_score", 0), 0.18)
        self.assertEqual(len(res.get("objects", [])), 1)

    def test_l_bracket_blocks_when_carton_not_pushed_against_rails(self):
        # Fixture markers 10-13 present, but empty white table (no carton rim!)
        image = np.full((540, 900, 3), 245, np.uint8)
        for idx, (x, y) in zip((10, 11, 12, 13), [(40, 20), (796, 20), (796, 456), (40, 456)]):
            m = cv2.aruco.generateImageMarker(DICT, idx, 64)
            image[y : y + 64, x : x + 64] = cv2.cvtColor(m, cv2.COLOR_GRAY2BGR)
        res = analyze(image, "l_bracket", {"box": [40, 30, 24]})
        self.assertIn("error", res)
        self.assertFalse(res.get("aligned", True))


if __name__ == "__main__":
    unittest.main()
