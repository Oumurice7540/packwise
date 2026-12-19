import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from fastapi.testclient import TestClient
from server import app, LIMIT
from detector import cv2, np, ensure_model


class VisionTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(app, base_url="http://127.0.0.1:8765")
        cls.client.__enter__()
        cls.addClassCleanup(cls.client.__exit__, None, None, None)
        cls.photo = cv2.imread(str(Path(__file__).with_name("coffee.png")))

    def send(self, data, **headers):
        return self.client.post("/api/detect", content=data,
                                headers={"content-type": "image/jpeg", **headers})

    def detect(self, image):
        jpeg = cv2.imencode(".jpg", image)[1].tobytes()
        result = self.send(jpeg)
        self.assertEqual(result.status_code, 200)
        return result.json()["detections"]

    def test_reject_invalid_image_and_wrong_content_type(self):
        for data in [b"", b"bad", b"\xff\xd8broken"]:
            self.assertEqual(self.send(data).status_code, 400)
        self.assertEqual(self.send(b"a" * (LIMIT + 1)).status_code, 413)
        self.assertEqual(self.client.post("/api/detect", json={}).status_code, 415)

    def test_reject_other_sites(self):
        self.assertEqual(self.send(b"", origin="https://example.org").status_code, 403)
        self.assertEqual(self.send(b"", host="example.org").status_code, 400)

    def test_no_products(self):
        self.assertEqual(self.detect(np.zeros_like(self.photo)), [])

    def test_cup_and_box(self):
        cups = [hit for hit in self.detect(self.photo) if hit["name"] == "杯子"]
        self.assertEqual(len(cups), 1)
        x, y, w, h = cups[0]["box"]
        self.assertGreater(cups[0]["score"], 0.6)
        self.assertTrue(0 <= x < 300 < x + w <= 600)
        self.assertTrue(0 <= y < 120 < y + h <= 400)

    def test_two_cups_in_portrait_image(self):
        hits = self.detect(np.vstack((self.photo, self.photo)))
        cups = [hit for hit in hits if hit["category"] == 41]
        self.assertEqual(len(cups), 2)
        self.assertEqual(sorted(hit["box"][1] // 400 for hit in cups), [0, 1])

    def test_model_integrity(self):
        with TemporaryDirectory() as root:
            path = Path(root) / "damaged.onnx"
            path.write_bytes(b"corrupt")
            with patch("detector.MODEL", path), self.assertRaises(RuntimeError):
                ensure_model()
